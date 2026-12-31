// Integration tests for price-drop alerts. Uses TEST_DATABASE_URL.
import { test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'

process.env.NODE_ENV = 'test'
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/nestnbest_test'
process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-123'

const { default: app } = await import('../src/app.js')
const { default: pool } = await import('../src/db/pool.js')
const { migrate } = await import('../src/db/migrate.js')
const { testOutbox } = await import('../src/services/notifier.js')
const { rupeesText } = await import('../src/services/priceDrops.js')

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
  const staff = role === 'admin'
  const api = client()
  const res = await api('POST', '/auth/register', {
    firstName, lastName: 'Kumar', email: `${role}${counter}@example.com`, countryCode: '+91',
    phone: `92${String(10000000 + counter)}`, password: 'correct-horse-9', role: staff ? 'owner' : role,
  })
  assert.equal(res.status, 201)
  if (staff) await pool.query("UPDATE users SET role = 'admin' WHERE id = $1", [res.body.user.id])
  return { api, user: res.body.user }
}
const details = (extra = {}) => ({
  listingFor: 'sale', category: 'residential', subType: 'Villas', title: 'Lake villa', pincode: '201301',
  city: 'Noida', locality: 'Sector 50', price: '2', priceUnit: 'Crore', superArea: '3000', bedrooms: '3', ...extra,
})
// Alerts go out just after the answer is sent
const settle = () => new Promise((resolve) => setTimeout(resolve, 120))
const alerts = () => testOutbox.filter((m) => m.subject?.startsWith('Price reduced'))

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
  await pool.query('TRUNCATE users, properties, property_images, admin_actions, leads, shortlists, recent_views, visits, notifications CASCADE')
  testOutbox.length = 0
})

test('amounts read naturally', () => {
  assert.deepEqual([8500000, 12500000, 20000000, 25000, 150000].map(rupeesText), ['₹85 Lakh', '₹1.25 Crore', '₹2 Crore', '₹25,000', '₹1.5 Lakh'])
})

test('buyers who saved a listing are told when it comes back cheaper', async () => {
  const owner = await signUp('owner')
  const admin = await signUp('admin')
  const saver = await signUp('buyer', 'Meena')
  const other = await signUp('buyer', 'Arun')

  const id = (await owner.api('POST', '/properties', details())).body.property.id
  await admin.api('POST', `/admin/properties/${id}/approve`)
  await settle()
  assert.equal(alerts().length, 0) // first time live: nothing to compare with
  await saver.api('PUT', `/me/shortlist/${id}`)

  // The owner lowers the price; the listing is reviewed again before it is live
  assert.equal((await owner.api('PUT', `/properties/${id}`, details({ price: '1.8' }))).status, 200)
  await settle()
  assert.equal(alerts().length, 0)
  assert.equal((await admin.api('POST', `/admin/properties/${id}/approve`)).status, 200)
  await settle()

  const sent = alerts()
  assert.equal(sent.length, 1)
  assert.equal(sent[0].to, saver.user.email)
  assert.match(sent[0].text, /Now: ₹1\.8 Crore\nWas: ₹2 Crore/)
  assert.match(sent[0].text, /about 10%/)

  const bell = await saver.api('GET', '/me/notifications')
  const note = bell.body.notifications.find((n) => n.title === 'Price reduced: Lake villa')
  assert.equal(note.body, 'Now ₹1.8 Crore, was ₹2 Crore.')
  assert.match(note.link, new RegExp(`^/property/lake-villa-${id}$`))
  assert.equal((await other.api('GET', '/me/notifications')).body.notifications.length, 0)

  // The listing now carries a "Price reduced" badge, on its page and on search cards
  const page = await other.api('GET', `/properties/${id}`)
  assert.deepEqual({ was: page.body.property.priceDrop.wasDisplay, percent: page.body.property.priceDrop.percent }, { was: '₹2 Crore', percent: 10 })
  const cards = await other.api('GET', '/properties?city=Noida')
  assert.equal(cards.body.properties[0].priceDrop.wasDisplay, '₹2 Crore')

  // After 30 days the badge is gone, and a later price rise removes it at once
  await pool.query("UPDATE properties SET price_dropped_at = now() - interval '31 days' WHERE id = $1", [id])
  assert.equal((await other.api('GET', `/properties/${id}`)).body.property.priceDrop, null)
  await pool.query('UPDATE properties SET price_dropped_at = now() WHERE id = $1', [id])
  await owner.api('PUT', `/properties/${id}`, details({ price: '1.9' }))
  await admin.api('POST', `/admin/properties/${id}/approve`)
  await settle()
  assert.equal((await other.api('GET', `/properties/${id}`)).body.property.priceDrop, null)
})

test('no alert for a higher price, a tiny cut, or a switch between sale and rent', async () => {
  const owner = await signUp('owner')
  const admin = await signUp('admin')
  const saver = await signUp('buyer')
  const id = (await owner.api('POST', '/properties', details())).body.property.id
  await admin.api('POST', `/admin/properties/${id}/approve`)
  await saver.api('PUT', `/me/shortlist/${id}`)
  const relist = async (extra) => {
    await owner.api('PUT', `/properties/${id}`, details(extra))
    await admin.api('POST', `/admin/properties/${id}/approve`)
    await settle()
  }

  await relist({ price: '2.2' }) // dearer
  await relist({ price: '2.19' }) // under 1% cheaper
  await relist({ listingFor: 'rent', price: '60', priceUnit: 'Thousand' }) // now a monthly rent
  assert.equal(alerts().length, 0)

  await relist({ listingFor: 'rent', price: '50', priceUnit: 'Thousand' }) // the rent itself falls
  assert.equal(alerts().length, 1)
  assert.match(alerts()[0].text, /Now: ₹50,000 \/month\nWas: ₹60,000 \/month/)
})

test('a correction by the team to a live listing announces the lower price at once', async () => {
  const owner = await signUp('owner')
  const admin = await signUp('admin')
  const saver = await signUp('buyer')
  const id = (await owner.api('POST', '/properties', details())).body.property.id
  await admin.api('POST', `/admin/properties/${id}/approve`)
  await saver.api('PUT', `/me/shortlist/${id}`)
  await owner.api('PUT', `/me/shortlist/${id}`) // the owner saving their own listing is not told

  assert.equal((await admin.api('PUT', `/properties/${id}`, details({ price: '1.5' }))).status, 200)
  await settle()
  assert.deepEqual(alerts().map((m) => m.to), [saver.user.email])
})

test('price history: every price the listing was live at, oldest first, shown once it has changed', async () => {
  const owner = await signUp('owner')
  const admin = await signUp('admin')
  const visitor = client()
  const history = async (id) => (await visitor('GET', `/properties/${id}`)).body.property.priceHistory
  const relist = async (id, changes) => {
    assert.equal((await owner.api('PUT', `/properties/${id}`, details(changes))).status, 200)
    assert.equal((await admin.api('POST', `/admin/properties/${id}/approve`)).status, 200)
    await settle()
  }

  const id = (await owner.api('POST', '/properties', details())).body.property.id
  await admin.api('POST', `/admin/properties/${id}/approve`)
  await settle()
  assert.deepEqual(await history(id), []) // one price only: nothing to show yet

  await relist(id, { price: '1.8' })
  await relist(id, { price: '1.8', title: 'Lake villa, park facing' }) // no price change: no new line
  await relist(id, { price: '1.9' })
  const lines = await history(id)
  assert.deepEqual(lines.map((l) => [l.display, l.changePercent]), [['₹2 Crore', null], ['₹1.8 Crore', -10], ['₹1.9 Crore', 5.6]])
  assert.ok(lines.every((l) => l.at))

  // Sale and rent cannot be compared, so the history starts again
  await relist(id, { listingFor: 'rent', price: '60', priceUnit: 'Thousand' })
  assert.deepEqual(await history(id), [])
  await relist(id, { listingFor: 'rent', price: '55', priceUnit: 'Thousand' })
  assert.deepEqual((await history(id)).map((l) => l.display), ['₹60,000 /month', '₹55,000 /month'])
})
