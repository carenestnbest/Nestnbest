// Integration tests for saved searches and their email alerts. Uses TEST_DATABASE_URL.
import { test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'

process.env.NODE_ENV = 'test'
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/nestnbest_test'
process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-123'
process.env.CONTACTS_PER_DAY = '3'

const { default: app } = await import('../src/app.js')
const { default: pool } = await import('../src/db/pool.js')
const { migrate } = await import('../src/db/migrate.js')
const { testOutbox } = await import('../src/services/notifier.js')
const { sendSearchAlerts } = await import('../src/services/savedSearches.js')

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
const signUp = async (role, firstName = 'Test') => {
  counter += 1
  const api = client()
  const res = await api('POST', '/auth/register', {
    firstName, lastName: 'Kumar', email: `${role}${counter}@example.com`, countryCode: '+91',
    phone: `96${String(10000000 + counter)}`, password: 'correct-horse-9', role,
  })
  assert.equal(res.status, 201)
  return { api, user: res.body.user }
}
const post = async (owner, changes = {}) => {
  const res = await owner.api('POST', '/properties', {
    listingFor: 'sale', category: 'residential', subType: 'Villas', pincode: '201301', city: 'Noida',
    title: 'Park view villa', price: '2', priceUnit: 'Crore', superArea: '3000', ...changes,
  })
  assert.equal(res.status, 201, JSON.stringify(res.body))
  await pool.query(`UPDATE properties SET status = 'live' WHERE id = $1`, [res.body.property.id])
  return res.body.property.id
}
const leads = async () => (await pool.query('SELECT * FROM leads ORDER BY created_at')).rows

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
  await pool.query('TRUNCATE users, properties, property_images, admin_actions, leads, property_reports, contact_messages, newsletter_subscribers, shortlists, recent_views CASCADE')
  testOutbox.length = 0
})

test('a buyer saves, renames and deletes searches', async () => {
  const buyer = await signUp('buyer')
  const other = await signUp('buyer')
  assert.equal((await client()('GET', '/me/searches')).status, 401)

  const made = await buyer.api('POST', '/me/searches', { name: 'Buy · Noida', query: '?type=buy&city=Noida&page=3&sort=price_asc' })
  assert.equal(made.status, 201)
  assert.equal(made.body.search.query, 'city=Noida&type=buy') // page and sort are not part of a search
  assert.equal(made.body.search.alerts, true)
  // The same search again is not saved twice, whatever the order of its parts
  assert.equal((await buyer.api('POST', '/me/searches', { name: 'Homes in Noida', query: 'city=Noida&type=buy' })).status, 200)
  assert.equal((await buyer.api('GET', '/me/searches')).body.searches.length, 1)
  assert.equal((await buyer.api('GET', '/me/searches')).body.searches[0].name, 'Homes in Noida')

  assert.equal((await buyer.api('POST', '/me/searches', { name: 'Nothing', query: 'page=2' })).body.error.code, 'empty_search')
  assert.equal((await buyer.api('POST', '/me/searches', { name: '', query: 'type=buy' })).status, 400)

  const id = made.body.search.id
  assert.equal((await other.api('PATCH', `/me/searches/${id}`, { alerts: false })).status, 404) // not theirs
  assert.equal((await other.api('DELETE', `/me/searches/${id}`)).status, 404)
  const changed = await buyer.api('PATCH', `/me/searches/${id}`, { alerts: false, name: 'Noida homes' })
  assert.deepEqual([changed.body.search.alerts, changed.body.search.name], [false, 'Noida homes'])
  assert.equal((await buyer.api('DELETE', `/me/searches/${id}`)).status, 200)
  assert.deepEqual((await buyer.api('GET', '/me/searches')).body.searches, [])
})

test('at most 20 searches are kept', async () => {
  const buyer = await signUp('buyer')
  for (let i = 0; i < 20; i += 1) assert.equal((await buyer.api('POST', '/me/searches', { name: `Search ${i}`, query: `type=buy&q=word${i}` })).status, 201)
  assert.equal((await buyer.api('POST', '/me/searches', { name: 'One more', query: 'type=rent' })).body.error.code, 'search_limit')
})

test('a saved search counts the listings added since it was last opened', async () => {
  const owner = await signUp('owner')
  const buyer = await signUp('buyer')
  await post(owner, { title: 'Before saving' })
  await pool.query(`UPDATE properties SET published_at = now() - interval '1 day'`)
  const id = (await buyer.api('POST', '/me/searches', { name: 'Villas in Noida', query: 'type=buy&city=Noida' })).body.search.id
  assert.equal((await buyer.api('GET', '/me/searches')).body.searches[0].newCount, 0)

  // Two new matches, one listing in another city, one not live yet
  const publish = (pid) => pool.query(`UPDATE properties SET published_at = now() WHERE id = $1`, [pid])
  await publish(await post(owner, { title: 'New villa one' }))
  await publish(await post(owner, { title: 'New villa two' }))
  await publish(await post(owner, { title: 'Far away', city: 'Pune', pincode: '411045' }))
  const waiting = await post(owner, { title: 'Still in review' })
  await pool.query(`UPDATE properties SET status = 'in_review', published_at = now() WHERE id = $1`, [waiting])
  assert.equal((await buyer.api('GET', '/me/searches')).body.searches[0].newCount, 2)

  assert.equal((await buyer.api('POST', `/me/searches/${id}/seen`)).status, 200)
  assert.equal((await buyer.api('GET', '/me/searches')).body.searches[0].newCount, 0)
})

test('new matches are emailed once a day, only for searches with alerts on', async () => {
  const owner = await signUp('owner')
  const buyer = await signUp('buyer', 'Meena')
  const quiet = await signUp('buyer')
  const id = (await buyer.api('POST', '/me/searches', { name: 'Villas in Noida', query: 'type=buy&city=Noida' })).body.search.id
  const off = (await quiet.api('POST', '/me/searches', { name: 'No emails please', query: 'type=buy&city=Noida' })).body.search.id
  await quiet.api('PATCH', `/me/searches/${off}`, { alerts: false })
  await pool.query(`UPDATE properties SET published_at = now() WHERE id = $1`, [await post(owner, { title: 'Lake villa' })])
  testOutbox.length = 0

  // Nothing is sent until a day has passed since the search was saved or last emailed
  assert.equal(await sendSearchAlerts(), 0)
  await pool.query(`UPDATE saved_searches SET last_alert_at = now() - interval '25 hours'`)
  assert.equal(await sendSearchAlerts(), 1)
  const mail = testOutbox.find((m) => m.to === buyer.user.email)
  assert.match(mail.subject, /1 new property for your search "Villas in Noida"/)
  assert.match(mail.text, /Lake villa/)
  assert.match(mail.text, /filter\?city=Noida&type=buy/)
  assert.equal(testOutbox.some((m) => m.to === quiet.user.email), false)

  // The same listing is not emailed again, and a day with nothing new sends nothing
  await pool.query(`UPDATE saved_searches SET last_alert_at = last_alert_at - interval '25 hours' WHERE id = $1`, [id])
  await pool.query(`UPDATE properties SET published_at = now() - interval '3 days'`)
  assert.equal(await sendSearchAlerts(), 0)
})

test('a saved search emails as new matches come, once a day or once a week, as its owner chose', async () => {
  const owner = await signUp('owner')
  const buyer = await signUp('buyer', 'Meena')
  const make = async (name, frequency) => {
    const made = await buyer.api('POST', '/me/searches', { name, query: `type=buy&city=Noida&bedrooms=${name.length % 5 + 1}` })
    assert.equal(made.body.search.frequency, 'daily') // the usual choice
    if (frequency !== 'daily') assert.equal((await buyer.api('PATCH', `/me/searches/${made.body.search.id}`, { frequency })).body.search.frequency, frequency)
    return made.body.search.id
  }
  const instant = await make('Soon', 'instant')
  const daily = await make('Daily ones', 'daily')
  const weekly = await make('Weekly list', 'weekly')
  assert.equal((await buyer.api('PATCH', `/me/searches/${daily}`, { frequency: 'monthly' })).status, 400)
  // Every search gets its own matching listing, published "now" whenever asked
  const ids = []
  for (const bedrooms of ['Soon', 'Daily ones', 'Weekly list'].map((n) => String(n.length % 5 + 1))) ids.push(await post(owner, { title: `Home ${bedrooms}`, bedrooms }))
  const publish = () => pool.query(`UPDATE properties SET published_at = now() WHERE id = ANY($1)`, [ids])
  const age = (interval) => pool.query(`UPDATE saved_searches SET last_alert_at = now() - interval '${interval}'`)
  const sentFor = () => testOutbox.map((m) => /search "([^"]+)"/.exec(m.subject)[1]).sort()

  await publish(); testOutbox.length = 0
  await age('10 minutes')
  assert.equal(await sendSearchAlerts(), 0)
  await publish(); await age('1 hour')
  assert.equal(await sendSearchAlerts(), 1)
  assert.deepEqual(sentFor(), ['Soon'])

  await publish(); testOutbox.length = 0; await age('25 hours')
  assert.equal(await sendSearchAlerts(), 2)
  assert.deepEqual(sentFor(), ['Daily ones', 'Soon'])

  await publish(); testOutbox.length = 0; await age('8 days')
  assert.equal(await sendSearchAlerts(), 3)
  assert.deepEqual(sentFor(), ['Daily ones', 'Soon', 'Weekly list'])
  assert.deepEqual([instant, weekly].length, 2)
  // The buyer's own data file says how often
  const mine = (await buyer.api('GET', '/me/searches')).body.searches
  assert.deepEqual(mine.map((s) => s.frequency).sort(), ['daily', 'instant', 'weekly'])
})
