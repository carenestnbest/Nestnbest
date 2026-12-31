// Integration tests for public search. Uses TEST_DATABASE_URL like the other tests.
import { test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'

process.env.NODE_ENV = 'test'
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/nestnbest_test'
process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-123'

const { default: app } = await import('../src/app.js')
const { default: pool } = await import('../src/db/pool.js')
const { migrate } = await import('../src/db/migrate.js')

let server
let base
let cookie
let ownerId

const post = async (changes) => {
  const res = await fetch(`${base}/properties`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({
      listingFor: 'sale', category: 'residential', subType: 'Flats / Apartments', pincode: '201301',
      city: 'Noida', price: '80', priceUnit: 'Lakh', superArea: '1200', ...changes,
    }),
  })
  const body = await res.json()
  assert.equal(res.status, 201, JSON.stringify(body))
  return body.property.id
}
const goLive = () => pool.query(`UPDATE properties SET status = 'live', published_at = now()`)

const search = async (params = {}) => {
  const res = await fetch(`${base}/properties?${new URLSearchParams(params)}`)
  assert.equal(res.status, 200)
  return res.json()
}
const titles = async (params) => (await search(params)).properties.map((p) => p.title).sort()

before(async () => {
  await migrate({ log: () => {} })
  server = app.listen(0)
  base = `http://localhost:${server.address().port}/api`
})
after(async () => {
  server.close()
  await pool.end()
})
beforeEach(async () => {
  await pool.query('TRUNCATE users, properties, property_images, admin_actions CASCADE')
  const res = await fetch(`${base}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ firstName: 'S', lastName: 'Owner', email: 's@example.com', countryCode: '+91', phone: '9811100000', password: 'correct-horse-9', role: 'owner' }),
  })
  cookie = res.headers.get('set-cookie').split(';')[0]
  ownerId = (await res.json()).user.id
})

test('search shows only live listings of active owners, and hides contact details', async () => {
  const id = await post({ title: 'Flat', contactPhone: '9812345678', contactEmail: 'owner@example.com' })
  assert.equal((await search()).total, 0)
  await goLive()
  const found = await search()
  assert.equal(found.total, 1)

  const detail = await (await fetch(`${base}/properties/${id}`)).json()
  for (const body of [found, detail]) {
    assert.ok(!/9812345678|owner@example\.com/.test(JSON.stringify(body)))
  }
  const own = await (await fetch(`${base}/properties/${id}`, { headers: { Cookie: cookie } })).json()
  assert.equal(own.property.contactPhone, '9812345678')

  await pool.query(`UPDATE users SET status = 'suspended' WHERE id = $1`, [ownerId])
  assert.equal((await search()).total, 0)
  assert.equal((await fetch(`${base}/properties/${id}`)).status, 404)
})

test('property type tabs', async () => {
  await post({ title: 'sale flat' })
  await post({ title: 'rent flat', listingFor: 'rent', price: 20, priceUnit: 'Thousand' })
  await post({ title: 'pg', listingFor: 'rent', category: 'pg', subType: 'Boys PG' })
  await post({ title: 'shop', category: 'commercial', subType: 'Commercial Shops' })
  await post({ title: 'shop rent', listingFor: 'rent', category: 'commercial', subType: 'Commercial Shops' })
  await post({ title: 'farm', category: 'land', subType: 'Agricultural Land' })
  await post({ title: 'house plot', subType: 'Residential Plots' })
  await post({ title: 'shed', category: 'industrial', subType: 'Industrial Sheds' })
  await goLive()
  assert.deepEqual(await titles({ type: 'buy' }), ['house plot', 'sale flat'])
  assert.deepEqual(await titles({ type: 'rent' }), ['rent flat'])
  assert.deepEqual(await titles({ type: 'pg' }), ['pg'])
  assert.deepEqual(await titles({ type: 'commercial' }), ['shop', 'shop rent'])
  assert.deepEqual(await titles({ type: 'commercial', for: 'rent' }), ['shop rent'])
  assert.deepEqual(await titles({ type: 'land' }), ['farm', 'house plot'])
  assert.deepEqual(await titles({ type: 'industrial' }), ['shed'])
  assert.equal((await search()).total, 8)
})

test('city and locality, with the different names for Noida Extension', async () => {
  await post({ title: 'n62', city: ' NOIDA ', locality: 'Sector 62' })
  await post({ title: 'n6', locality: 'Sector 6' })
  await post({ title: 'gn', city: 'greater  noida', locality: 'Pari Chowk' })
  await post({ title: 'ext', city: 'Greater Noida', locality: 'Noida Extension' })
  await post({ title: 'gnw', city: 'Greater Noida West', locality: 'Techzone 4' })
  await goLive()
  assert.deepEqual(await titles({ city: 'Noida' }), ['n6', 'n62'])
  assert.deepEqual(await titles({ city: 'greater noida' }), ['ext', 'gn', 'gnw'])
  assert.deepEqual(await titles({ q: 'sector 6' }), ['n6'])
  assert.deepEqual(await titles({ q: 'pari' }), ['gn'])
  assert.deepEqual(await titles({ q: 'Noida Extension' }), ['ext', 'gnw'])
  assert.deepEqual(await titles({ locality: 'Greater Noida West,Sector 62' }), ['ext', 'gnw', 'n62'])

  const cities = await (await fetch(`${base}/properties/cities`)).json()
  assert.deepEqual(cities.cities, [
    { name: 'Greater Noida', count: 2 }, { name: 'Noida', count: 2 }, { name: 'Greater Noida West', count: 1 },
  ])
})

test('price, area in mixed units, rooms and floors', async () => {
  await post({ title: 'a', price: 40, bedrooms: '2', bathrooms: '2', superArea: 900, floorNumber: 'Ground Floor', totalFloors: '4' })
  await post({ title: 'b', price: 1.5, priceUnit: 'Crore', bedrooms: '3', bathrooms: '3+', superArea: 200, areaUnit: 'sq.yard', floorNumber: '7th Floor' })
  await post({ title: 'c', price: 3, priceUnit: 'Crore', bedrooms: '10+', superArea: 1, areaUnit: 'acre', floorNumber: '2nd Floor' })
  await goLive()
  assert.deepEqual(await titles({ price: '0-5000000' }), ['a'])
  assert.deepEqual(await titles({ price: '0-5000000,20000000-' }), ['a', 'c'])
  assert.deepEqual(await titles({ area: '1500-2000' }), ['b'])
  assert.deepEqual(await titles({ bedrooms: '2,3' }), ['a', 'b'])
  assert.deepEqual(await titles({ bedrooms: '5+' }), ['c'])
  assert.deepEqual(await titles({ floor: '0' }), ['a'])
  assert.deepEqual(await titles({ floor: '2,6+' }), ['b', 'c'])
  const order = async (sort) => (await search({ sort })).properties.map((p) => p.title).join('')
  assert.equal(await order('price_asc'), 'abc')
  assert.equal(await order('price_desc'), 'cba')
  assert.equal(await order('area_asc'), 'abc')
})

test('amenities, parking, furnishing, RERA, photos and posted date', async () => {
  const a = await post({ title: 'a', amenities: ['Gym/Fitness Center', 'Swimming Pool'], furnishing: 'Fully Furnished', reraId: 'UPRERA123', details: { numberOfParking: '2', parkingType: ['Open Parking'], waterConnection: 'Private' } })
  await post({ title: 'b', amenities: ['Gym'], furnishing: 'Unfurnished', postedBy: 'Agent' })
  await goLive()
  await pool.query(`INSERT INTO property_images (property_id, url) VALUES ($1, '/uploads/x.jpg')`, [a])
  await pool.query(`UPDATE properties SET published_at = now() - interval '10 days' WHERE title = 'b'`)
  assert.deepEqual(await titles({ amenities: 'Gym' }), ['a', 'b'])
  assert.deepEqual(await titles({ amenities: 'Gym,Swimming Pool' }), ['a'])
  assert.deepEqual(await titles({ furnishing: 'Unfurnished' }), ['b'])
  assert.deepEqual(await titles({ postedBy: 'Agent' }), ['b'])
  assert.deepEqual(await titles({ parking: '2' }), ['a'])
  assert.deepEqual(await titles({ parkingType: 'Open Parking,No Parking' }), ['a'])
  assert.deepEqual(await titles({ water: 'Private' }), ['a'])
  assert.deepEqual(await titles({ rera: '1' }), ['a'])
  assert.deepEqual(await titles({ photos: '1' }), ['a'])
  assert.deepEqual(await titles({ since: '7' }), ['a'])
})

test('pages, and strange input is ignored safely', async () => {
  for (let i = 0; i < 14; i++) await post({ title: `p${i}` })
  await goLive()
  const one = await search()
  const two = await search({ page: 2 })
  assert.deepEqual([one.total, one.properties.length, two.properties.length], [14, 12, 2])
  assert.equal(new Set([...one.properties, ...two.properties].map((p) => p.id)).size, 14)

  for (const bad of [{ type: 'constructor' }, { sort: 'toString' }, { price: 'abc' }, { bedrooms: 'x' }, { page: '-1' }, { since: 'x' }]) {
    assert.equal((await search(bad)).total, 14, JSON.stringify(bad))
  }
  assert.equal((await search({ q: "'; DROP TABLE properties; --" })).total, 0)
  assert.equal((await search({ q: '%' })).total, 0)
  const twice = await fetch(`${base}/properties?q=a&q=b&city=Noida&city=Delhi`)
  assert.equal(twice.status, 200)
})

test('detail page: lister without contact details, one view per visitor, own views not counted', async () => {
  const id = await post({ title: 'Flat', contactName: 'Full Name', contactPhone: '9812345678' })
  await goLive()
  const get = async (headers) => (await (await fetch(`${base}/properties/${id}`, { headers })).json()).property
  const p = await get()
  assert.equal(p.lister.name, 'S') // first name only for a private owner
  assert.equal(p.lister.role, 'owner')
  assert.equal(p.contactName, undefined)
  await get()
  await get({ Cookie: cookie })
  const { rows } = await pool.query('SELECT views FROM properties')
  assert.equal(rows[0].views, 1)
})

test('similar listings: same kind, same city first, never the listing itself', async () => {
  const id = await post({ title: 'main', locality: 'Sector 62' })
  await post({ title: 'far', city: 'Greater Noida' })
  await post({ title: 'near', locality: 'Sector 62', price: 300 })
  await post({ title: 'same city', price: 81 })
  await post({ title: 'rent', listingFor: 'rent' })
  await post({ title: 'shop', category: 'commercial', subType: 'Showrooms' })
  await goLive()
  const { properties } = await (await fetch(`${base}/properties/${id}/similar`)).json()
  assert.deepEqual(properties.map((p) => p.title), ['near', 'same city', 'far'])
})

test('experts are builders and consultants with live listings only', async () => {
  await post({})
  await goLive()
  const get = async () => (await (await fetch(`${base}/properties/experts`)).json()).experts
  assert.deepEqual(await get(), [])
  await pool.query(`UPDATE users SET role = 'builder' WHERE id = $1`, [ownerId])
  const experts = await get()
  assert.equal(experts.length, 1)
  assert.equal(experts[0].listings, 1)
  assert.ok(!/98111|example\.com/.test(JSON.stringify(experts)))
})

test('popular localities: most live listings first, per kind of search', async () => {
  await post({ title: 'a', locality: 'Sector 62' })
  await post({ title: 'b', locality: 'sector 62 ' })
  await post({ title: 'c', locality: 'Sector 50' })
  await post({ title: 'r', listingFor: 'rent', price: '25', priceUnit: 'Thousand', locality: 'Sector 18' })
  await post({ title: 'no locality' })
  await goLive()
  await post({ title: 'not live', locality: 'Sector 99' })

  const get = async (type) => (await (await fetch(`${base}/properties/popular?type=${type}`)).json()).popular
  const all = await get('')
  assert.deepEqual(all.map((p) => [p.locality, p.count]), [['Sector 62', 2], ['Sector 18', 1], ['Sector 50', 1]])
  assert.equal(all[0].city, 'Noida')
  assert.deepEqual((await get('buy')).map((p) => p.locality), ['Sector 62', 'Sector 50'])
  assert.deepEqual((await get('rent')).map((p) => p.locality), ['Sector 18'])
})

test('video link: only YouTube addresses are kept, in one clean form; floor plans come after photos', async () => {
  const { youtubeId } = await import('../src/routes/properties.js')
  assert.equal(youtubeId('https://youtu.be/dQw4w9WgXcQ?t=10'), 'dQw4w9WgXcQ')
  assert.equal(youtubeId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&feature=share'), 'dQw4w9WgXcQ')
  assert.equal(youtubeId('https://m.youtube.com/shorts/dQw4w9WgXcQ'), 'dQw4w9WgXcQ')
  for (const bad of ['https://vimeo.com/123', 'javascript:alert(1)', 'https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ', 'https://youtu.be/short', '']) assert.equal(youtubeId(bad), null, bad)

  const id = await post({ title: 'with video', videoUrl: 'https://youtu.be/dQw4w9WgXcQ?si=abc' })
  await goLive()
  const shown = await (await fetch(`${base}/properties/${id}`)).json()
  assert.equal(shown.property.videoUrl, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ')
  assert.equal(shown.property.videoId, 'dQw4w9WgXcQ')

  const res = await fetch(`${base}/properties`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ listingFor: 'sale', category: 'residential', subType: 'Villas', pincode: '201301', city: 'Noida', price: '80', priceUnit: 'Lakh', superArea: '1200', videoUrl: 'https://example.com/video.mp4' }),
  })
  assert.equal(res.status, 400)
  assert.equal((await res.json()).error.fields[0].field, 'videoUrl')

  // A floor plan uploaded first still comes after the photos, so a photo is the cover
  await pool.query(`INSERT INTO property_images (property_id, category, url, sort_order) VALUES ($1, 'floorPlan', '/uploads/plan.webp', 1), ($1, 'bedroom', '/uploads/bed.webp', 2)`, [id])
  const again = await (await fetch(`${base}/properties/${id}`)).json()
  assert.deepEqual(again.property.images.map((i) => i.category), ['bedroom', 'floorPlan'])
})
