// Integration tests for listing statistics. Uses TEST_DATABASE_URL.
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
const signUp = async (role) => {
  counter += 1
  const api = client()
  const res = await api('POST', '/auth/register', {
    firstName: 'Test', lastName: 'Kumar', email: `${role}${counter}@example.com`, countryCode: '+91',
    phone: `95${String(10000000 + counter)}`, password: 'correct-horse-9', role,
  })
  assert.equal(res.status, 201)
  return { api, user: res.body.user }
}
const liveListing = async (api) => {
  const res = await api('POST', '/properties', {
    listingFor: 'sale', category: 'residential', subType: 'Villas', title: 'Lake villa', pincode: '201301',
    city: 'Noida', locality: 'Sector 50', price: '2', priceUnit: 'Crore', superArea: '3000', bedrooms: '3',
  })
  assert.equal(res.status, 201)
  await pool.query("UPDATE properties SET status = 'live', published_at = now() WHERE id = $1", [res.body.property.id])
  return res.body.property.id
}

before(async () => {
  await migrate()
  server = app.listen(0)
  base = `http://127.0.0.1:${server.address().port}/api`
})
after(async () => {
  server.close()
  await pool.end()
})
beforeEach(async () => {
  await pool.query('TRUNCATE users, properties, property_images, leads, shortlists, recent_views, visits, property_daily_views CASCADE')
})

test('a view and an enquiry show up on today in the statistics', async () => {
  const owner = await signUp('owner')
  const id = await liveListing(owner.api)
  const buyer = await signUp('buyer')

  assert.equal((await buyer.api('GET', `/properties/${id}`)).status, 200)
  await buyer.api('GET', `/properties/${id}`) // a refresh is not a second view
  assert.equal((await buyer.api('POST', `/properties/${id}/enquiries`, { message: 'Is it available?' })).status, 201)
  assert.equal((await buyer.api('PUT', `/me/shortlist/${id}`)).status < 300, true)

  const res = await owner.api('GET', `/properties/${id}/stats`)
  assert.equal(res.status, 200)
  const { days, totals, period, countedSince } = res.body.stats
  assert.equal(period, 30)
  assert.equal(days.length, 30)
  const today = days.at(-1)
  assert.deepEqual({ views: today.views, contacts: today.contacts }, { views: 1, contacts: 1 })
  assert.equal(days.slice(0, -1).every((d) => d.views === 0 && d.contacts === 0), true)
  assert.equal(countedSince, today.date)
  assert.deepEqual(
    { views: totals.views, contacts: totals.contacts, enquiries: totals.enquiries, phoneViews: totals.phoneViews, shortlisted: totals.shortlisted, allTimeViews: totals.allTimeViews },
    { views: 1, contacts: 1, enquiries: 1, phoneViews: 0, shortlisted: 1, allTimeViews: 1 },
  )
})

test('older days are counted inside 30 days and left out after that', async () => {
  const owner = await signUp('owner')
  const id = await liveListing(owner.api)
  await pool.query(
    `INSERT INTO property_daily_views (property_id, day, views) VALUES
       ($1, (now() AT TIME ZONE 'Asia/Kolkata')::date - 5, 7),
       ($1, (now() AT TIME ZONE 'Asia/Kolkata')::date - 29, 2),
       ($1, (now() AT TIME ZONE 'Asia/Kolkata')::date - 30, 100)`,
    [id],
  )
  const { stats } = (await owner.api('GET', `/properties/${id}/stats`)).body
  assert.equal(stats.totals.views, 9)
  assert.equal(stats.days[0].views, 2)
  assert.equal(stats.days.at(-6).views, 7)
})

test('only the owner and staff can see the statistics', async () => {
  const owner = await signUp('owner')
  const id = await liveListing(owner.api)
  const other = await signUp('owner')
  const buyer = await signUp('buyer')
  const admin = await signUp('owner')
  await pool.query("UPDATE users SET role = 'admin' WHERE id = $1", [admin.user.id])

  assert.equal((await client()('GET', `/properties/${id}/stats`)).status, 401)
  assert.equal((await other.api('GET', `/properties/${id}/stats`)).status, 404)
  assert.equal((await buyer.api('GET', `/properties/${id}/stats`)).status, 404)
  assert.equal((await admin.api('GET', `/properties/${id}/stats`)).status, 200)
  assert.equal((await owner.api('GET', '/properties/not-a-real-id/stats')).status, 404)
})
