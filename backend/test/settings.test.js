// Integration tests for Admin → Settings. Uses TEST_DATABASE_URL.
import { test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'

process.env.NODE_ENV = 'test'
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/nestnbest_test'
process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-123'

const { default: app } = await import('../src/app.js')
const { default: pool } = await import('../src/db/pool.js')
const { default: config } = await import('../src/config.js')
const { migrate } = await import('../src/db/migrate.js')
const { applySettings } = await import('../src/services/settings.js')
const { expireListings } = await import('../src/services/expiry.js')

let server
let base

before(async () => {
  await migrate({ log: () => {} })
  server = app.listen(0)
  base = `http://localhost:${server.address().port}/api`
})

// Other test files share this database: leave the settings as they were found
after(async () => {
  await pool.query('TRUNCATE site_settings')
  await applySettings()
  server.close()
  await pool.end()
})

beforeEach(async () => {
  await pool.query('TRUNCATE users, properties, property_images, admin_actions, leads, site_settings CASCADE')
  await applySettings()
})

const makeClient = () => {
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

let counter = 0
const signUp = async (role) => {
  counter += 1
  const staff = ['admin', 'moderator', 'support'].includes(role)
  const api = makeClient()
  const res = await api('POST', '/auth/register', {
    firstName: 'Test', lastName: role, email: `set${role}${counter}@example.com`,
    countryCode: '+91', phone: `96${String(10000000 + counter)}`, password: 'correct-horse-9',
    role: staff ? 'buyer' : role,
  })
  assert.equal(res.status, 201)
  if (staff) await pool.query('UPDATE users SET role = $1 WHERE id = $2', [role, res.body.user.id])
  return { api, user: res.body.user }
}

const listing = {
  listingFor: 'sale', category: 'residential', subType: 'Villas', pincode: '201301',
  city: 'Noida', locality: 'Sector 62', bedrooms: '4', price: '2.5', priceUnit: 'Crore', superArea: '3200',
}

test('an admin changes the site settings and they are used at once', async () => {
  const admin = await signUp('admin')
  const owner = await signUp('owner')

  const first = (await admin.api('GET', '/admin/settings')).body
  assert.deepEqual(first.settings, { listingDays: 60, listingsPerDay: 20, contactsPerDay: 15, maxImagesPerProperty: 20, watermarkPhotos: true, emailsPerDay: 30, quietHours: false, quietStart: 22, quietEnd: 7 })
  assert.equal(first.updatedAt, null)
  assert.deepEqual(first.limits.listingDays, { min: 7, max: 365 })

  // Only an admin; and only sensible numbers
  assert.equal((await owner.api('GET', '/admin/settings')).status, 403)
  assert.equal((await (await signUp('moderator')).api('PUT', '/admin/settings', first.settings)).status, 403)
  const bad = await admin.api('PUT', '/admin/settings', { ...first.settings, listingDays: 2, listingsPerDay: 1.5 })
  assert.equal(bad.status, 400)
  assert.deepEqual(bad.body.error.fields.map((f) => f.field).sort(), ['listingDays', 'listingsPerDay'])
  assert.equal(config.listingDays, 60)

  const saved = await admin.api('PUT', '/admin/settings', { ...first.settings, listingDays: 30, listingsPerDay: 1, watermarkPhotos: false })
  assert.equal(saved.status, 200)
  assert.equal(saved.body.settings.listingDays, 30)
  assert.equal(saved.body.defaults.listingDays, 60)
  assert.equal(saved.body.updatedBy, 'Test admin')
  assert.equal(config.watermarkPhotos, false)

  // The posting limit is now one a day
  assert.equal((await owner.api('POST', '/properties', listing)).status, 201)
  const second = await owner.api('POST', '/properties', listing)
  assert.equal(second.status, 429)
  assert.match(second.body.error.message, /up to 1 listings/)

  // A listing live for 40 days has now run out (30 days), where before it had 20 days left
  await pool.query(`UPDATE properties SET status = 'live', published_at = now() - interval '40 days'`)
  assert.equal(await expireListings(), 1)

  // Written in the activity list, with what changed
  const { rows } = await pool.query(`SELECT note FROM admin_actions WHERE action = 'settings.update'`)
  assert.equal(rows.length, 1)
  assert.match(rows[0].note, /listingDays: 60 to 30/)
  assert.match(rows[0].note, /watermarkPhotos: true to false/)

  // Saving the same again changes nothing and writes nothing
  assert.equal((await admin.api('PUT', '/admin/settings', saved.body.settings)).body.message, 'Nothing was changed.')
  assert.equal((await pool.query(`SELECT count(*)::int AS n FROM admin_actions WHERE action = 'settings.update'`)).rows[0].n, 1)

  // Still there after the server starts again
  config.listingDays = 60
  assert.equal((await applySettings()).listingDays, 30)
})
