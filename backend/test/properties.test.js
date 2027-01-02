// Integration tests for posting and managing properties.
// Uses the same test database as auth.test.js (TEST_DATABASE_URL).
import { test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

process.env.NODE_ENV = 'test'
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/nestnbest_test'
process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-123'
process.env.UPLOAD_DIR = await fs.mkdtemp(path.join(os.tmpdir(), 'nnb-uploads-'))

const { default: app } = await import('../src/app.js')
const { default: pool } = await import('../src/db/pool.js')
const { migrate } = await import('../src/db/migrate.js')

let server
let base

before(async () => {
  await migrate({ log: () => {} })
  server = app.listen(0)
  base = `http://localhost:${server.address().port}`
})

after(async () => {
  server.close()
  await pool.end()
  await fs.rm(process.env.UPLOAD_DIR, { recursive: true, force: true })
})

beforeEach(async () => {
  await pool.query('TRUNCATE users, otp_codes, password_resets, properties, property_images CASCADE')
})

const makeClient = () => {
  let cookie = ''
  const call = async (method, urlPath, body, isForm = false) => {
    const res = await fetch(base + urlPath, {
      method,
      headers: { ...(body && !isForm ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) },
      body: isForm ? body : body ? JSON.stringify(body) : undefined,
    })
    const setCookie = res.headers.get('set-cookie')
    if (setCookie) cookie = setCookie.split(';')[0]
    const type = res.headers.get('content-type') || ''
    return { status: res.status, body: type.includes('json') ? await res.json() : await res.arrayBuffer(), headers: res.headers }
  }
  return call
}

let counter = 0
const signUp = async (role) => {
  counter += 1
  const api = makeClient()
  const res = await api('POST', '/api/auth/register', {
    firstName: 'Test', lastName: role, email: `${role}${counter}@example.com`,
    countryCode: '+91', phone: `98${String(10000000 + counter)}`, password: 'correct-horse-9', role,
  })
  assert.equal(res.status, 201)
  return { api, user: res.body.user }
}

const listing = {
  listingFor: 'sale', category: 'residential', subType: 'Flats / Apartments',
  pincode: '122001', city: 'Gurgaon', locality: 'Sector 65', state: 'Haryana',
  bedrooms: '3', bathrooms: '3', furnishing: 'Semi-Furnished', facing: 'East',
  floorNumber: '5th Floor', totalFloors: '20',
  price: '85', priceUnit: 'Lakh', superArea: '1450', builtUpArea: '1200', areaUnit: 'sq.ft',
  amenities: ['power_backup', 'gym'],
  details: { numberOfParking: '2', studyRoom: true },
  contactName: 'Test Owner', contactPhone: '9812345678',
}

// Smallest buffers that start like real image files
// Real (small) pictures, made here so no image files are needed in the project
const { default: sharp } = await import('sharp')
const picture = (width, height) => sharp({ create: { width, height, channels: 3, background: '#7a9e7e' } })
const JPEG = await picture(60, 40).jpeg().toBuffer()
const PNG = await picture(60, 40).png().toBuffer()

const imageForm = (files, category = 'bedroom') => {
  const form = new FormData()
  form.append('category', category)
  for (const [name, buffer] of files) form.append('images', new Blob([buffer]), name)
  return form
}

test('an owner posts a listing; it is saved "in review" with a generated title and rupee price', async () => {
  const { api, user } = await signUp('owner')
  const res = await api('POST', '/api/properties', listing)
  assert.equal(res.status, 201)
  const p = res.body.property
  assert.equal(p.status, 'in_review')
  assert.equal(p.ownerId, user.id)
  assert.equal(p.title, '3 BHK Flats / Apartments for Sale in Sector 65, Gurgaon')
  assert.equal(p.priceAmount, 8_500_000)
  assert.equal(p.priceDisplay, '₹85 Lakh')
  assert.equal(p.superArea, 1450)
  assert.deepEqual(p.amenities, ['power_backup', 'gym'])
  assert.equal(p.details.studyRoom, true)
  assert.equal(p.location, 'Sector 65, Gurgaon')
})

test('buyers and signed-out visitors cannot post', async () => {
  const visitor = await makeClient()('POST', '/api/properties', listing)
  assert.equal(visitor.status, 401)
  const { api } = await signUp('buyer')
  const buyer = await api('POST', '/api/properties', listing)
  assert.equal(buyer.status, 403)
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM properties')).rows[0].n, 0)
})

test('posting validates required fields, price and areas', async () => {
  const { api } = await signUp('builder')
  const post = (changes) => api('POST', '/api/properties', { ...listing, ...changes })
  assert.equal((await post({ listingFor: 'lease' })).status, 400)
  assert.equal((await post({ subType: '' })).status, 400)
  assert.equal((await post({ pincode: '' })).status, 400)
  assert.equal((await post({ price: '' })).status, 400)
  assert.equal((await post({ price: '-5' })).status, 400)
  assert.equal((await post({ price: 'abc' })).status, 400)
  assert.equal((await post({ superArea: '', builtUpArea: '' })).status, 400)
  const tooBig = await post({ superArea: '1000', builtUpArea: '1200' })
  assert.equal(tooBig.status, 400)
  assert.match(tooBig.body.error.message, /cannot be more than super area/)
  assert.equal((await post({ superArea: '', builtUpArea: '900' })).status, 201)
})

test('rent listing in thousands, and save as draft then submit', async () => {
  const { api } = await signUp('consultant')
  const res = await api('POST', '/api/properties', { ...listing, listingFor: 'rent', price: 45, priceUnit: 'Thousand', saveAsDraft: true })
  assert.equal(res.body.property.status, 'draft')
  assert.equal(res.body.property.priceAmount, 45_000)
  assert.equal(res.body.property.priceDisplay, '₹45 Thousand /month')
  const id = res.body.property.id
  assert.equal((await api('POST', `/api/properties/${id}/status`, { action: 'mark_sold' })).status, 409)
  const submitted = await api('POST', `/api/properties/${id}/status`, { action: 'submit' })
  assert.equal(submitted.body.property.status, 'in_review')
})

test('"mine" returns only my listings with stats', async () => {
  const a = await signUp('owner')
  const b = await signUp('owner')
  await a.api('POST', '/api/properties', listing)
  await a.api('POST', '/api/properties', { ...listing, saveAsDraft: true })
  await b.api('POST', '/api/properties', listing)
  const mine = await a.api('GET', '/api/properties/mine')
  assert.equal(mine.body.properties.length, 2)
  assert.ok(mine.body.properties.every((p) => p.ownerId === a.user.id))
  assert.deepEqual(
    { total: mine.body.stats.total, inReview: mine.body.stats.inReview, draft: mine.body.stats.draft, live: mine.body.stats.live },
    { total: 2, inReview: 1, draft: 1, live: 0 },
  )
  assert.equal((await makeClient()('GET', '/api/properties/mine')).status, 401)
})

test('a listing that is not live is hidden from everyone except its owner', async () => {
  const owner = await signUp('owner')
  const other = await signUp('owner')
  const id = (await owner.api('POST', '/api/properties', listing)).body.property.id

  assert.equal((await owner.api('GET', `/api/properties/${id}`)).status, 200)
  assert.equal((await other.api('GET', `/api/properties/${id}`)).status, 404)
  assert.equal((await makeClient()('GET', `/api/properties/${id}`)).status, 404)

  await pool.query(`UPDATE properties SET status = 'live' WHERE id = $1`, [id])
  assert.equal((await makeClient()('GET', `/api/properties/${id}`)).status, 200)
  assert.equal((await makeClient()('GET', '/api/properties/not-a-real-id')).status, 404)
})

test('only the owner can edit, change status or delete', async () => {
  const owner = await signUp('owner')
  const other = await signUp('builder')
  const id = (await owner.api('POST', '/api/properties', listing)).body.property.id

  assert.equal((await other.api('PUT', `/api/properties/${id}`, { ...listing, price: '1' })).status, 404)
  assert.equal((await other.api('POST', `/api/properties/${id}/status`, { action: 'submit' })).status, 404)
  assert.equal((await other.api('DELETE', `/api/properties/${id}`)).status, 404)
  assert.equal((await other.api('POST', `/api/properties/${id}/images`, imageForm([['a.jpg', JPEG]]), true)).status, 404)
  assert.equal(Number((await pool.query('SELECT price_value FROM properties')).rows[0].price_value), 85)
})

test('editing a live listing sends it back to review; sold listings are locked', async () => {
  const { api } = await signUp('owner')
  const id = (await api('POST', '/api/properties', listing)).body.property.id
  await pool.query(`UPDATE properties SET status = 'live' WHERE id = $1`, [id])

  const edited = await api('PUT', `/api/properties/${id}`, { ...listing, price: '90', title: 'Sunny corner flat' })
  assert.equal(edited.status, 200)
  assert.equal(edited.body.property.status, 'in_review')
  assert.equal(edited.body.property.priceAmount, 9_000_000)
  assert.equal(edited.body.property.title, 'Sunny corner flat')

  await pool.query(`UPDATE properties SET status = 'live' WHERE id = $1`, [id])
  assert.equal((await api('POST', `/api/properties/${id}/status`, { action: 'mark_sold' })).body.property.status, 'sold')
  assert.equal((await api('PUT', `/api/properties/${id}`, listing)).status, 409)
})

test('photos: upload, serve, limit types, delete', async () => {
  const { api } = await signUp('owner')
  const id = (await api('POST', '/api/properties', listing)).body.property.id

  const up = await api('POST', `/api/properties/${id}/images`, imageForm([['bed.jpg', JPEG], ['bed2.png', PNG]]), true)
  assert.equal(up.status, 201)
  assert.equal(up.body.images.length, 2)
  assert.match(up.body.images[0].url, new RegExp(`^/uploads/properties/${id}/[0-9a-f]{32}\\.jpg$`))
  assert.match(up.body.images[0].thumbUrl, /^\/uploads\/properties\/.+-s\.jpg$/)
  assert.match(up.body.images[1].url, /\.jpg$/) // every photo is saved as JPG
  assert.equal(up.body.images[0].category, 'bedroom')

  const served = await makeClient()('GET', up.body.images[0].url)
  assert.equal(served.status, 200)
  assert.equal(served.headers.get('content-type'), 'image/jpeg')
  assert.equal((await sharp(Buffer.from(served.body)).metadata()).format, 'jpeg')

  // A script renamed to .jpg is refused, and nothing from that request is kept
  const bad = await api('POST', `/api/properties/${id}/images`, imageForm([['ok.jpg', JPEG], ['evil.jpg', Buffer.from('<script>alert(1)</script> padding')]]), true)
  assert.equal(bad.status, 400)
  assert.equal(bad.body.error.code, 'invalid_image')
  // A damaged file that only starts like a JPG is refused too
  const broken = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32, 1)])
  assert.equal((await api('POST', `/api/properties/${id}/images`, imageForm([['broken.jpg', broken]]), true)).status, 400)
  const files = await fs.readdir(path.join(process.env.UPLOAD_DIR, 'properties', id))
  assert.equal(files.length, 4) // two photos, each in a large and a small size

  const detail = await api('GET', `/api/properties/${id}`)
  assert.equal(detail.body.property.images.length, 2)
  assert.equal(detail.body.property.coverImage, up.body.images[0].url)
  assert.equal(detail.body.property.images[0].thumbUrl, up.body.images[0].thumbUrl)

  const del = await api('DELETE', `/api/properties/${id}/images/${up.body.images[0].id}`)
  assert.equal(del.status, 200)
  assert.equal((await makeClient()('GET', up.body.images[0].url)).status, 404)
  assert.equal((await makeClient()('GET', up.body.images[0].thumbUrl)).status, 404)
})

test('photos: location data is removed, large photos are shrunk, sideways photos are turned', async () => {
  const { api } = await signUp('owner')
  const id = (await api('POST', '/api/properties', listing)).body.property.id

  // A 3000 x 2000 phone photo that carries its GPS position, the phone model, and "held sideways"
  const fromPhone = await picture(3000, 2000)
    .withMetadata({ orientation: 6 })
    .withExif({ IFD0: { Model: 'Test Phone' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '28/1 34/1 0/1', GPSLongitudeRef: 'E', GPSLongitude: '77/1 19/1 0/1' } })
    .jpeg()
    .toBuffer()
  const before = await sharp(fromPhone).metadata()
  assert.ok(before.exif, 'the test photo should start with hidden data')
  assert.ok(before.exif.includes('Test Phone'))
  assert.equal(before.orientation, 6)

  const up = await api('POST', `/api/properties/${id}/images`, imageForm([['phone.jpg', fromPhone]]), true)
  assert.equal(up.status, 201)
  const large = await sharp(Buffer.from((await makeClient()('GET', up.body.images[0].url)).body)).metadata()
  const small = await sharp(Buffer.from((await makeClient()('GET', up.body.images[0].thumbUrl)).body)).metadata()

  for (const saved of [large, small]) {
    assert.equal(saved.exif, undefined)
    assert.equal(saved.orientation, undefined)
    assert.ok(saved.height > saved.width, 'turned upright') // the camera was held sideways
  }
  assert.equal(large.height, 1920)
  assert.equal(small.height, 640)

  // Cards get the small copy
  await pool.query(`UPDATE properties SET status = 'live', published_at = now() WHERE id = $1`, [id])
  const card = (await makeClient()('GET', '/api/properties')).body.properties.find((p) => p.id === id)
  assert.equal(card.coverImage, up.body.images[0].thumbUrl)
})

test('photos: size limit and per-listing limit', async () => {
  const { api } = await signUp('owner')
  const id = (await api('POST', '/api/properties', listing)).body.property.id

  const huge = Buffer.concat([JPEG, Buffer.alloc(5 * 1024 * 1024 + 10)])
  const tooLarge = await api('POST', `/api/properties/${id}/images`, imageForm([['big.jpg', huge]]), true)
  assert.equal(tooLarge.status, 400)
  assert.equal(tooLarge.body.error.code, 'file_too_large')

  const ten = () => imageForm(Array.from({ length: 10 }, (_, i) => [`p${i}.jpg`, JPEG]), 'other')
  assert.equal((await api('POST', `/api/properties/${id}/images`, ten(), true)).status, 201)
  assert.equal((await api('POST', `/api/properties/${id}/images`, ten(), true)).status, 201)
  const over = await api('POST', `/api/properties/${id}/images`, imageForm([['one.jpg', JPEG]]), true)
  assert.equal(over.status, 400)
  assert.equal(over.body.error.code, 'too_many_images')
})

test('deleting a listing removes its rows and its photo files', async () => {
  const { api } = await signUp('owner')
  const id = (await api('POST', '/api/properties', listing)).body.property.id
  await api('POST', `/api/properties/${id}/images`, imageForm([['a.jpg', JPEG]]), true)

  assert.equal((await api('DELETE', `/api/properties/${id}`)).status, 200)
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM property_images')).rows[0].n, 0)
  await assert.rejects(fs.access(path.join(process.env.UPLOAD_DIR, 'properties', id)))
  assert.equal((await api('GET', `/api/properties/${id}`)).status, 404)
})

test('a sold listing can be put back on the market, but only through review', async () => {
  const { api } = await signUp('owner')
  const id = (await api('POST', '/api/properties', listing)).body.property.id
  assert.equal((await api('POST', `/api/properties/${id}/status`, { action: 'relist' })).status, 409)
  await pool.query(`UPDATE properties SET status = 'rented' WHERE id = $1`, [id])
  assert.equal((await api('POST', `/api/properties/${id}/status`, { action: 'relist' })).body.property.status, 'in_review')
})

test('changing photos on a live listing sends it back to review; sold listings are locked', async () => {
  const { api } = await signUp('owner')
  const id = (await api('POST', '/api/properties', listing)).body.property.id
  const status = async () => (await api('GET', `/api/properties/${id}`)).body.property.status
  const setStatus = (value) => pool.query('UPDATE properties SET status = $1 WHERE id = $2', [value, id])

  await setStatus('live')
  const up = await api('POST', `/api/properties/${id}/images`, imageForm([['a.jpg', JPEG]]), true)
  assert.equal(up.status, 201)
  assert.equal(await status(), 'in_review')

  await setStatus('live')
  assert.equal((await api('DELETE', `/api/properties/${id}/images/${up.body.images[0].id}`)).status, 200)
  assert.equal(await status(), 'in_review')

  await setStatus('sold')
  assert.equal((await api('POST', `/api/properties/${id}/images`, imageForm([['a.jpg', JPEG]]), true)).status, 409)
})

test('compare returns up to three live listings, in the order asked, without private details', async () => {
  const { api } = await signUp('owner')
  const ids = []
  for (const title of ['One', 'Two', 'Three', 'Four']) ids.push((await api('POST', '/api/properties', { ...listing, title, contactPhone: '98111 22233' })).body.property.id)
  await pool.query(`UPDATE properties SET status = 'live', published_at = now() WHERE id = ANY($1)`, [ids.slice(0, 3)])
  const visitor = makeClient()

  const res = await visitor('GET', `/api/properties/compare?ids=${ids[2]},${ids[0]},not-an-id,${ids[2]}`)
  assert.equal(res.status, 200)
  assert.deepEqual(res.body.properties.map((p) => p.title), ['Three', 'One'])
  const text = JSON.stringify(res.body)
  for (const hidden of ['98111', 'contactPhone', 'ownerId', 'views']) assert.equal(text.includes(hidden), false, hidden)
  assert.ok('amenities' in res.body.properties[0] && 'priceAmount' in res.body.properties[0])

  // Never more than three; a listing that is not live is left out
  assert.equal((await visitor('GET', `/api/properties/compare?ids=${ids.join(',')}`)).body.properties.length, 3)
  assert.deepEqual((await visitor('GET', `/api/properties/compare?ids=${ids[3]}`)).body.properties, [])
  assert.deepEqual((await visitor('GET', '/api/properties/compare')).body.properties, [])
})

test('bulk upload: a spreadsheet file is checked line by line and the ready lines become drafts', async () => {
  const { parseCsv, bulkTemplate } = await import('../src/services/bulkListings.js')
  // Quotes, commas and line breaks inside a cell; Excel's semicolons; empty lines dropped
  assert.deepEqual(parseCsv('\uFEFFa,b\r\n"x, ""y""","line 1\nline 2"\r\n,\r\n'), [['a', 'b'], ['x, "y"', 'line 1\nline 2']])
  assert.deepEqual(parseCsv('a;b;c\n1;2;3'), [['a', 'b', 'c'], ['1', '2', '3']])

  const consultant = await signUp('consultant')
  const owner = await signUp('owner')
  const bulk = (who, csv, create = false) => who.api('POST', '/api/properties/bulk', { csv, create })

  // Only builders and consultants; the file must have the template's columns and some listings
  assert.equal((await bulk(owner, bulkTemplate())).status, 403)
  assert.match((await bulk(consultant, 'name,price\nFlat,10')).body.error.message, /Missing: listing_for/)
  assert.match((await bulk(consultant, bulkTemplate().split('\r\n')[0])).body.error.message, /no listings/)

  // The template's own two examples are ready as they are
  const template = await bulk(consultant, bulkTemplate())
  assert.equal(template.status, 200)
  assert.deepEqual([template.body.ready, template.body.withProblems, template.body.created], [2, 0, 0])
  assert.equal(template.body.rows[0].title, '3 BHK Flats / Apartments for Sale in Sector 62, Noida')

  const file = [
    'listing_for,category,sub_type,pincode,city,locality,bedrooms,price,price_unit,super_area,furnishing',
    'SALE,Residential,villas,201301,noida,Sector 62,4,"2.5",crore,"3,200",fully furnished',
    'rent,residential,Castle,201301,Noida,Sector 62,2,25,Thousand,900,',
    'sale,residential,Villas,201301,Noida,,3,abc,Lakh,,',
    'sale,plot,Residential Plots,201310,Greater Noida,Pari Chowk,,60,Lakh,200,',
  ].join('\n')
  const checked = await bulk(consultant, file)
  assert.deepEqual([checked.body.ready, checked.body.withProblems], [2, 2])
  assert.deepEqual(checked.body.rows.map((r) => r.line), [2, 3, 4, 5])
  assert.match(checked.body.rows[1].problems[0], /sub_type "Castle" is not one of: Flats \/ Apartments/)
  assert.deepEqual(checked.body.rows[2].problems, ['locality is empty', 'super_area is empty', 'price: Price must be a number greater than 0'])
  // Checking alone adds nothing
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM properties')).rows[0].n, 0)

  // Adding: the two ready lines become drafts of this account, tidied up
  const added = await bulk(consultant, file, true)
  assert.equal(added.status, 201)
  assert.equal(added.body.created, 2)
  const { rows } = await pool.query('SELECT title, status, category, sub_type, city, furnishing, price_unit, area_sqft FROM properties ORDER BY price_amount DESC')
  assert.deepEqual(rows.map((r) => [r.status, r.category, r.sub_type, r.city]), [['draft', 'residential', 'Villas', 'Noida'], ['draft', 'land', 'Residential Plots', 'Greater Noida']])
  assert.deepEqual([rows[0].title, rows[0].furnishing, rows[0].price_unit, Number(rows[0].area_sqft)], ['4 BHK Villas for Sale in Sector 62, Noida', 'Fully Furnished', 'Crore', 3200])
  // Drafts are not on the website
  assert.equal((await (await fetch(`${base}/api/properties`)).json()).total, 0)

  // At most 50 listings in one file
  const big = ['listing_for,category,sub_type,pincode,city,locality,price,price_unit,super_area', ...Array.from({ length: 51 }, () => 'sale,land,Residential Plots,201310,Greater Noida,Pari Chowk,60,Lakh,200')].join('\n')
  assert.match((await bulk(consultant, big)).body.error.message, /at most 50/)

  assert.equal((await fetch(`${base}/api/properties/bulk/template.csv`)).status, 401)
  const download = await consultant.api('GET', '/api/properties/bulk/template.csv')
  assert.equal(download.status, 200)
  assert.match(download.headers.get('content-disposition'), /nestnbest-listings-template\.csv/)
})

test('a 360° tour link: only from Kuula or Matterport, saved in its clean form', async () => {
  const { tourLink } = await import('../src/routes/properties.js')
  assert.equal(tourLink('https://kuula.co/share/7l3Yq/collection/7PsTH?logo=0&fs=1'), 'https://kuula.co/share/7l3Yq/collection/7PsTH')
  assert.equal(tourLink('https://www.kuula.co/post/7l3Yq'), 'https://kuula.co/share/7l3Yq')
  assert.equal(tourLink('https://my.matterport.com/show/?m=NHcj2tbncSU&play=1'), 'https://my.matterport.com/show/?m=NHcj2tbncSU')
  for (const bad of ['http://kuula.co/share/7l3Yq', 'https://kuula.co.evil.example/share/7l3Yq', 'https://evil.example/?u=https://kuula.co/share/7l3Yq', 'https://my.matterport.com/show/?m=<script>', 'https://kuula.co/explore', 'javascript:alert(1)', '']) {
    assert.equal(tourLink(bad), null, bad)
  }

  const owner = await signUp('owner')
  const refused = await owner.api('POST', '/api/properties', { ...listing, tourUrl: 'https://example.com/my-tour' })
  assert.equal(refused.status, 400)
  assert.match(refused.body.error.fields[0].message, /Kuula .* or Matterport/)
  const made = await owner.api('POST', '/api/properties', { ...listing, tourUrl: 'https://kuula.co/post/7l3Yq/collection/7PsTH' })
  assert.equal(made.status, 201)
  assert.equal(made.body.property.tourUrl, 'https://kuula.co/share/7l3Yq/collection/7PsTH')
  // Taking the link off again
  const cleared = await owner.api('PUT', `/api/properties/${made.body.property.id}`, { ...listing, tourUrl: '' })
  assert.equal(cleared.body.property.tourUrl, null)
})

test('the owner can pause a live listing and resume it without a new review', async () => {
  const { api } = await signUp('owner')
  const stranger = (await signUp('buyer')).api
  const id = (await api('POST', '/api/properties', { ...listing, title: 'Pause me' })).body.property.id
  const act = (action, who = api) => who('POST', `/api/properties/${id}/status`, { action })
  const inSearch = async () => (await stranger('GET', '/api/properties?q=Pause')).body.total

  // Only a live listing can be paused
  assert.equal((await act('pause')).status, 409)
  await pool.query(`UPDATE properties SET status = 'live', published_at = now() - interval '5 days', views = 7 WHERE id = $1`, [id])
  assert.equal(await inSearch(), 1)
  assert.equal((await act('pause', stranger)).status, 404)
  assert.equal((await act('resume')).status, 409)

  let res = await act('pause')
  assert.equal(res.status, 200, JSON.stringify(res.body))
  assert.equal(res.body.property.status, 'paused')
  // Hidden from everyone but the owner, and nothing is lost
  assert.equal(await inSearch(), 0)
  assert.equal((await stranger('GET', `/api/properties/${id}`)).status, 404)
  assert.equal((await api('GET', `/api/properties/${id}`)).body.property.status, 'paused')
  const mine = (await api('GET', '/api/properties/mine')).body
  assert.equal(mine.stats.paused, 1)
  assert.equal(mine.properties.find((p) => p.id === id).views, 7)
  assert.equal((await act('mark_sold')).status, 409)

  // Back at once, with the same start date
  const before = (await pool.query('SELECT published_at FROM properties WHERE id = $1', [id])).rows[0].published_at
  res = await act('resume')
  assert.equal(res.body.property.status, 'live')
  assert.equal(await inSearch(), 1)
  assert.equal(String((await pool.query('SELECT published_at FROM properties WHERE id = $1', [id])).rows[0].published_at), String(before))

  // Its days ran out while paused: resuming starts a fresh period instead of expiring at once
  await act('pause')
  await pool.query(`UPDATE properties SET published_at = now() - interval '400 days' WHERE id = $1`, [id])
  const { expireListings } = await import('../src/services/expiry.js')
  await expireListings()
  assert.equal((await api('GET', `/api/properties/${id}`)).body.property.status, 'paused') // a paused listing does not expire
  await act('resume')
  const row = (await pool.query(`SELECT status, published_at > now() - interval '1 minute' AS fresh FROM properties WHERE id = $1`, [id])).rows[0]
  assert.deepEqual(row, { status: 'live', fresh: true })

  // Editing a paused listing sends it to review, like any other edit
  await act('pause')
  assert.equal((await api('PUT', `/api/properties/${id}`, { ...listing, title: 'Pause me, edited' })).body.property.status, 'in_review')
})
