// Integration tests for city and locality pages. Uses TEST_DATABASE_URL.
import { test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'

process.env.NODE_ENV = 'test'
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/nestnbest_test'
process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-123'

const { default: app } = await import('../src/app.js')
const { default: pool } = await import('../src/db/pool.js')
const { migrate } = await import('../src/db/migrate.js')
const { areaMeta, listingMeta, articleMeta, listerMeta } = await import('../src/routes/site.js')

let server
let base
let root
let counter = 0

const client = () => {
  let cookie = ''
  return async (method, path, body) => {
    const res = await fetch(base + path, {
      method,
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    })
    const setCookie = res.headers.get('set-cookie')
    if (setCookie) cookie = setCookie.split(';')[0]
    return { status: res.status, body: await res.json() }
  }
}
const owner = async () => {
  counter += 1
  const api = client()
  const res = await api('POST', '/auth/register', {
    firstName: 'Test', lastName: 'Kumar', email: `area${counter}@example.com`, countryCode: '+91',
    phone: `91${String(10000000 + counter)}`, password: 'correct-horse-9', role: 'owner',
  })
  assert.equal(res.status, 201)
  return api
}
const live = async (api, extra = {}) => {
  const res = await api('POST', '/properties', {
    listingFor: 'sale', category: 'residential', subType: 'Villas', title: 'Lake villa', pincode: '201301',
    city: 'Noida', locality: 'Sector 62', price: '2', priceUnit: 'Crore', superArea: '3000', bedrooms: '3', ...extra,
  })
  assert.equal(res.status, 201, JSON.stringify(res.body))
  await pool.query("UPDATE properties SET status = 'live', published_at = now() WHERE id = $1", [res.body.property.id])
  return res.body.property.id
}
const place = async (city, locality) => {
  await pool.query('INSERT INTO localities (city_id, name) SELECT id, $2 FROM cities WHERE name = $1 ON CONFLICT DO NOTHING', [city, locality])
}

before(async () => {
  await migrate()
  server = app.listen(0)
  root = `http://127.0.0.1:${server.address().port}`
  base = `${root}/api`
  await place('Noida', 'Sector 62')
  await place('Noida', 'Sector 6')
  await place('Noida', 'Sector 137')
})
after(async () => {
  server.close()
  await pool.end()
})
beforeEach(async () => {
  await pool.query('TRUNCATE users, properties, property_images, leads, shortlists, recent_views, visits CASCADE')
})

test('a locality page counts and lists only its own live listings', async () => {
  const api = await owner()
  const sale = await live(api)
  await live(api, { listingFor: 'rent', price: '40', priceUnit: 'Thousand', title: 'Flat to rent' })
  await live(api, { locality: 'Sector 137', title: 'Other place' })
  await api('POST', '/properties', { listingFor: 'sale', category: 'residential', subType: 'Villas', title: 'Not live', pincode: '201301', city: 'Noida', locality: 'Sector 62', price: '1', priceUnit: 'Crore', superArea: '900', bedrooms: '2' })

  const res = await client()('GET', '/areas/noida/sector-62')
  assert.equal(res.status, 200)
  const { area } = res.body
  assert.equal(area.name, 'Sector 62, Noida')
  assert.equal(area.total, 2)
  assert.deepEqual({ buy: area.counts.buy, rent: area.counts.rent, commercial: area.counts.commercial }, { buy: 1, rent: 1, commercial: 0 })
  assert.equal(area.properties.length, 2)
  assert.equal(area.properties.some((p) => p.id === sale), true)
  assert.equal(area.search, 'city=Noida&locality=Sector+62')
  assert.deepEqual(area.localities.map((l) => [l.name, l.count, l.path]), [['Sector 137', 1, '/property-in/noida/sector-137']])

  // "Sector 6" is a different place from "Sector 62"
  const six = await client()('GET', '/areas/noida/sector-6')
  assert.equal(six.body.area.total, 0)
  // ...and the search page agrees
  assert.equal((await client()('GET', '/properties?city=Noida&locality=Sector+6')).body.total, 0)
  assert.equal((await client()('GET', '/properties?city=Noida&locality=Sector+62')).body.total, 2)
})

test('a city page lists its localities; unknown places are not found', async () => {
  const api = await owner()
  await live(api)
  await live(api, { locality: 'Sector 137' })

  const city = await client()('GET', '/areas/noida')
  assert.equal(city.status, 200)
  assert.equal(city.body.area.locality, null)
  assert.equal(city.body.area.total, 2)
  const withListings = city.body.area.localities.filter((l) => l.count > 0).map((l) => l.name)
  assert.deepEqual(withListings, ['Sector 62', 'Sector 137'])

  assert.equal((await client()('GET', '/areas/atlantis')).status, 404)
  assert.equal((await client()('GET', '/areas/noida/sector-9999')).status, 404)

  const home = await client()('GET', '/areas')
  const noida = home.body.cities.find((c) => c.name === 'Noida')
  assert.deepEqual(noida.localities.map((l) => l.name).sort(), ['Sector 137', 'Sector 62'])
})

test('Google gets a title for each place, and only places with listings are in the sitemap', async () => {
  const api = await owner()
  await live(api)

  const meta = await areaMeta('noida', 'sector-62')
  assert.match(meta.title, /^Property in Sector 62, Noida/)
  assert.match(meta.description, /^1 property in Sector 62, Noida \(1 for sale\)/)
  assert.equal(meta.noindex, false)
  assert.equal((await areaMeta('noida', 'sector-137')).noindex, true)
  assert.equal(await areaMeta('atlantis', null), null)

  const sitemap = await (await fetch(`${root}/sitemap.xml`)).text()
  assert.equal(sitemap.includes('/property-in/noida</loc>'), true)
  assert.equal(sitemap.includes('/property-in/noida/sector-62</loc>'), true)
  assert.equal(sitemap.includes('/property-in/noida/sector-137'), false)
  assert.equal(sitemap.includes('/property-in/greater-noida'), false)
})

test('pages carry structured data for search engines: breadcrumbs, listing, article and lister', async () => {
  const api = await owner()
  const id = await live(api)

  const area = await areaMeta('noida', 'sector-62')
  assert.equal(area.jsonLd['@type'], 'BreadcrumbList')
  assert.deepEqual(area.jsonLd.itemListElement.map((step) => step.name), ['Home', 'Noida', 'Sector 62'])
  assert.match(area.jsonLd.itemListElement[2].item, /\/property-in\/noida\/sector-62$/)

  const listing = await listingMeta(id)
  assert.deepEqual(listing.jsonLd.map((part) => part['@type']), ['RealEstateListing', 'BreadcrumbList'])
  assert.deepEqual(listing.jsonLd[1].itemListElement.map((step) => step.name), ['Home', 'Noida', 'Sector 62', 'Lake villa'])

  await pool.query(
    `INSERT INTO blog_posts (slug, title, excerpt, body, category, author_name, status, published_at)
     VALUES ('how-to-buy', 'How to buy a flat', 'A short guide.', 'Text', 'Guides', 'Asha Verma', 'published', now())`,
  )
  const article = await articleMeta('how-to-buy')
  assert.equal(article.jsonLd[0]['@type'], 'BlogPosting')
  assert.equal(article.jsonLd[0].headline, 'How to buy a flat')
  assert.equal(article.jsonLd[0].author.name, 'Asha Verma')
  assert.ok(article.jsonLd[0].datePublished)
  assert.equal(await articleMeta('no-such-article'), null)

  // Owners have no profile page; a builder has one, named after the company when there is one
  const { rows } = await pool.query("SELECT id FROM users WHERE email LIKE 'area%' ORDER BY created_at DESC LIMIT 1")
  assert.equal(await listerMeta(rows[0].id), null)
  await pool.query("UPDATE users SET role = 'builder', company_name = 'Lake Homes' WHERE id = $1", [rows[0].id])
  const lister = await listerMeta(rows[0].id)
  assert.equal(lister.jsonLd['@type'], 'RealEstateAgent')
  assert.equal(lister.jsonLd.name, 'Lake Homes')
  assert.equal(lister.jsonLd.aggregateRating, undefined) // no reviews yet, so no stars are claimed
})

test('narrower area pages: "2 BHK for rent in Sector 62" has its own listings, title and sitemap line', async () => {
  const api = await owner()
  await live(api, { title: 'Sale 3 BHK', bedrooms: '3' })
  await live(api, { title: 'Rent 2 BHK', listingFor: 'rent', price: '25', priceUnit: 'Thousand', bedrooms: '2', subType: 'Flats / Apartments' })
  await live(api, { title: 'Rent 3 BHK', listingFor: 'rent', price: '35', priceUnit: 'Thousand', bedrooms: '3', subType: 'Flats / Apartments' })
  const get = async (path) => {
    const res = await fetch(base + path)
    return { status: res.status, body: await res.json() }
  }

  // The whole-area page lists which narrower pages have something
  const whole = (await get('/areas/noida/sector-62')).body.area
  assert.equal(whole.kind, null)
  assert.deepEqual(whole.kinds.map((k) => [k.slug, k.count]), [['homes-for-sale', 1], ['homes-for-rent', 2], ['3-bhk-for-sale', 1], ['2-bhk-for-rent', 1], ['3-bhk-for-rent', 1]])
  assert.equal(whole.kinds[3].path, '/property-in/noida/sector-62/for/2-bhk-for-rent')

  // The narrower page shows only its own listings
  const narrow = (await get('/areas/noida/sector-62?kind=2-bhk-for-rent')).body.area
  assert.equal(narrow.kind.label, '2 BHK for Rent')
  assert.equal(narrow.total, 1)
  assert.deepEqual(narrow.properties.map((p) => p.title), ['Rent 2 BHK'])
  assert.equal(new URLSearchParams(narrow.search).get('bedrooms'), '2')
  assert.equal((await get('/areas/noida?kind=homes-for-rent')).body.area.total, 2)
  assert.equal((await get('/areas/noida?kind=9-bhk-for-rent')).status, 404)

  // Title for Google; an empty one is kept out of Google
  const meta = await areaMeta('noida', 'sector-62', '2-bhk-for-rent')
  assert.equal(meta.title, '2 BHK for Rent in Sector 62, Noida | Nestnbest')
  assert.match(meta.description, /^1 2 BHK flats and houses for rent in Sector 62, Noida/)
  assert.equal(meta.noindex, false)
  assert.deepEqual(meta.jsonLd.itemListElement.map((step) => step.name), ['Home', 'Noida', 'Sector 62', '2 BHK for Rent'])
  assert.equal((await areaMeta('noida', 'sector-62', '1-bhk-for-sale')).noindex, true)
  assert.equal(await areaMeta('noida', 'sector-62', 'castles-for-sale'), null)

  const sitemap = await (await fetch(`${root}/sitemap.xml`)).text()
  assert.equal(sitemap.includes('/property-in/noida/for/homes-for-rent</loc>'), true)
  assert.equal(sitemap.includes('/property-in/noida/sector-62/for/2-bhk-for-rent</loc>'), true)
  assert.equal(sitemap.includes('/for/1-bhk-for-sale'), false)
  assert.equal(sitemap.includes('/for/plots-for-sale'), false)
})

test('the search report: searches are counted, with the path to a visit and the gaps', async () => {
  await pool.query('TRUNCATE search_log')
  const api = await owner()
  const id = await live(api, { title: 'Rent 2 BHK', listingFor: 'rent', price: '25', priceUnit: 'Thousand', bedrooms: '2', subType: 'Flats / Apartments' })
  const search = (address, headers = {}) => fetch(`${base}/properties?${address}`, { headers })
  const settled = () => new Promise((done) => setTimeout(done, 200))

  // Counted: a person's first page on the search page. Not counted: home page rows, page 2, robots.
  await search('type=rent&city=Noida&locality=Sector+62,Sector+6&bedrooms=3,2&from=search')
  await search('type=rent&city=noida&locality=sector+62&bedrooms=2,3&from=search')
  for (let i = 0; i < 3; i += 1) await search('type=buy&city=Noida&locality=Sector+137&q=Pent+House&from=search')
  await search('type=rent&city=Noida')
  await search('type=rent&city=Noida&from=search&page=2')
  await search('type=rent&city=Noida&from=search', { 'User-Agent': 'Googlebot/2.1' })
  await settled()

  // A view, a contact and a visit request
  const buyerApi = client()
  counter += 1
  await buyerApi('POST', '/auth/register', { firstName: 'Meena', lastName: 'Rao', email: `area${counter}@example.com`, countryCode: '+91', phone: `91${String(10000000 + counter)}`, password: 'correct-horse-9', role: 'buyer' })
  await buyerApi('GET', `/properties/${id}`)
  assert.equal((await buyerApi('POST', `/properties/${id}/enquiries`, { message: 'Is it still available?' })).status, 201)

  // Staff only
  assert.equal((await buyerApi('GET', '/admin/reports/search')).status, 403)
  await pool.query(`UPDATE users SET role = 'moderator' WHERE email = $1`, [`area${counter}@example.com`])
  const report = (await buyerApi('GET', '/admin/reports/search?days=7')).body
  assert.equal(report.days, 7)
  assert.equal(report.funnel.searches, 5)
  assert.equal(report.funnel.views >= 1, true)
  assert.equal(report.funnel.contacts, 1)
  assert.equal(report.funnel.visits, 0)
  assert.equal(typeof report.searchesCountedSince, 'string')
  assert.deepEqual(Object.keys(report.funnel), ['searches', 'views', 'contacts', 'visits'])

  // Two spellings of the same search are one line; it found the one listing both times
  assert.deepEqual(report.top.map((r) => [r.locality, r.type, r.bedrooms, r.searches, r.avgResults, r.noResults]),
    [['Sector 137', 'buy', null, 3, 0, 3], ['Sector 62', 'rent', '2,3', 2, 1, 0]])
  // Both were searched at least twice and found fewer than three listings
  assert.deepEqual(report.gaps.map((r) => r.locality), ['Sector 137', 'Sector 62'])
  assert.deepEqual(report.words, [{ words: 'pent house', searches: 3, avgResults: 0 }])
  assert.equal((await buyerApi('GET', '/admin/reports/search?days=500')).body.days, 30)
})

test('locality reviews: one per person, shown with a rating, and the team can hide one', async () => {
  await pool.query('TRUNCATE area_reviews')
  const person = async (firstName, role = 'buyer') => {
    counter += 1
    const api = client()
    const res = await api('POST', '/auth/register', { firstName, lastName: 'Rao', email: `area${counter}@example.com`, countryCode: '+91', phone: `91${String(10000000 + counter)}`, password: 'correct-horse-9', role })
    return { api, email: res.body.user.email }
  }
  const [meena, ravi] = [await person('Meena'), await person('Ravi', 'owner')]
  const visitor = client()
  const path = '/areas/noida/sector-62/reviews'

  // A visitor reads; writing needs an account, stars, how you know the place and a few words
  assert.equal((await visitor('GET', path)).body.canWrite, 'sign_in')
  assert.equal((await visitor('POST', path, { rating: 5, connection: 'live', good: 'Lovely parks and a metro nearby.' })).status, 401)
  assert.equal((await meena.api('POST', path, { rating: 5, connection: 'live', good: 'Nice' })).status, 400)
  assert.equal((await meena.api('POST', path, { rating: 0, connection: 'live', good: 'Lovely parks and a metro nearby.' })).status, 400)
  assert.equal((await meena.api('POST', '/areas/noida/no-such-place/reviews', { rating: 5, connection: 'live', good: 'Lovely parks and a metro nearby.' })).status, 404)

  assert.equal((await meena.api('POST', path, { rating: 5, connection: 'live', good: 'Lovely parks and a metro nearby.', bad: 'Traffic at office hours.' })).status, 201)
  assert.equal((await ravi.api('POST', path, { rating: 2, connection: 'work', bad: 'Water logging in the rains every year.' })).status, 201)
  // Writing again replaces the first one
  const again = await meena.api('POST', path, { rating: 4, connection: 'lived', good: 'Lovely parks and a metro nearby.' })
  assert.equal(again.status, 200)
  assert.deepEqual(again.body.rating, { count: 2, average: 3 })

  const list = (await visitor('GET', path)).body
  assert.deepEqual(list.reviews.map((r) => [r.author, r.rating, r.connection]), [['Ravi R.', 2, 'work'], ['Meena R.', 4, 'lived']])
  assert.equal(JSON.stringify(list).includes('@example.com'), false)
  assert.equal((await meena.api('GET', path)).body.mine.rating, 4)
  // The locality page carries the rating; the city page has none; other localities are untouched
  assert.deepEqual((await visitor('GET', '/areas/noida/sector-62')).body.area.rating, { count: 2, average: 3 })
  assert.equal((await visitor('GET', '/areas/noida')).body.area.rating, null)
  assert.equal((await visitor('GET', '/areas/noida/sector-6/reviews')).body.rating.count, 0)

  // The team hides one: it leaves the page and the average, and its writer cannot replace it
  await pool.query(`UPDATE users SET role = 'moderator' WHERE email = $1`, [ravi.email])
  assert.equal((await ravi.api('POST', path, { rating: 5, connection: 'live', good: 'Staff should not be able to write this.' })).status, 403)
  const queue = (await ravi.api('GET', '/admin/area-reviews')).body.reviews
  assert.equal(queue.length, 2)
  const bad = queue.find((r) => r.author.name === 'Meena Rao')
  assert.deepEqual([bad.area.name, bad.area.path], ['Sector 62, Noida', '/property-in/noida/sector-62'])
  assert.equal((await ravi.api('POST', `/admin/area-reviews/${bad.id}/status`, { status: 'hidden' })).status, 200)
  assert.deepEqual((await visitor('GET', path)).body.rating, { count: 1, average: 2 })
  assert.equal((await meena.api('GET', path)).body.canWrite, 'hidden')
  assert.equal((await meena.api('POST', path, { rating: 5, connection: 'live', good: 'Lovely parks and a metro nearby.' })).status, 403)
  assert.equal((await ravi.api('GET', '/admin/area-reviews?status=hidden')).body.reviews.length, 1)
})

test('prices in an area: shown only when enough listings stand behind a number', async () => {
  const api = await owner()
  const prices = async (path) => (await (await fetch(`${base}${path}`)).json()).area.prices
  const sale = (price, area, extra = {}) => live(api, { price: String(price), priceUnit: 'Lakh', superArea: String(area), ...extra })

  // Two homes for sale: not enough to say anything
  await sale(100, 1000)
  await sale(120, 1000)
  assert.equal(await prices('/areas/noida/sector-62'), null)

  // A third: the middle price per sq.ft, and no month chart from one month alone
  await sale(90, 1000)
  const first = await prices('/areas/noida/sector-62')
  assert.deepEqual(first.sale, { perSqft: 10000, sample: 3 })
  assert.deepEqual([first.months, first.change, first.rent], [[], null, []])
  // The narrower pages and other localities say nothing
  assert.equal((await (await fetch(`${base}/areas/noida/sector-62?kind=homes-for-sale`)).json()).area.prices, null)
  assert.equal(await prices('/areas/noida/sector-6'), null)

  // Three more that were listed two months ago at a lower price: now there is a change to show
  for (const lakh of [70, 80, 90]) {
    const id = await sale(lakh, 1000, { title: `Older ${lakh}` })
    await pool.query(`UPDATE properties SET published_at = date_trunc('month', now()) - interval '2 months' + interval '5 days' WHERE id = $1`, [id])
  }
  const later = await prices('/areas/noida/sector-62')
  assert.equal(later.sale.sample, 6)
  assert.deepEqual(later.months.map((m) => [m.perSqft, m.sample]), [[8000, 3], [10000, 3]])
  assert.equal(later.change.percent, 25)

  // Rents by bedrooms: only the group with three listings
  for (const rent of [20, 24, 30]) await live(api, { listingFor: 'rent', price: String(rent), priceUnit: 'Thousand', bedrooms: '2', subType: 'Flats / Apartments' })
  await live(api, { listingFor: 'rent', price: '40', priceUnit: 'Thousand', bedrooms: '3', subType: 'Flats / Apartments' })
  assert.deepEqual((await prices('/areas/noida')).rent, [{ bedrooms: 2, rent: 24000, sample: 3 }])
})
