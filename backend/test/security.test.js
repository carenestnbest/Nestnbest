// Integration tests for the security rules: request origin, sessions, login throttle, posting limit. Uses TEST_DATABASE_URL.
import { test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'

process.env.NODE_ENV = 'test'
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/nestnbest_test'
process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-123'
process.env.LISTINGS_PER_DAY = '3'
process.env.TEST_LOGIN_LIMIT = 'on'

const { default: app } = await import('../src/app.js')
const { default: pool } = await import('../src/db/pool.js')
const { migrate } = await import('../src/db/migrate.js')
const { testOutbox } = await import('../src/services/notifier.js')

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

const raw = (path, options) => fetch(base + path, options)
const json = { 'Content-Type': 'application/json' }

test('changes are refused when they come from another website', async () => {
  const owner = await signUp('owner')
  const id = await post(owner)
  const cookie = (await raw('/auth/login', { method: 'POST', headers: json, body: JSON.stringify({ email: owner.user.email, password: 'correct-horse-9' }) }))
    .headers.get('set-cookie').split(';')[0]

  // A page on another site makes the visitor's browser send a change with the visitor's login cookie
  const evil = await raw(`/properties/${id}/status`, {
    method: 'POST', headers: { ...json, Cookie: cookie, Origin: 'https://evil.example' }, body: JSON.stringify({ action: 'mark_sold' }),
  })
  assert.equal(evil.status, 403)
  assert.equal((await evil.json()).error.code, 'bad_origin')
  assert.equal((await pool.query('SELECT status FROM properties WHERE id = $1', [id])).rows[0].status, 'live')
  assert.equal((await raw('/auth/logout', { method: 'POST', headers: { Cookie: cookie, Origin: 'null' } })).status, 403)

  // The website's own address is accepted, and reading is never blocked
  const own = await raw(`/properties/${id}/status`, {
    method: 'POST', headers: { ...json, Cookie: cookie, Origin: 'http://localhost:5173' }, body: JSON.stringify({ action: 'mark_sold' }),
  })
  assert.equal(own.status, 200)
  assert.equal((await raw('/properties', { headers: { Origin: 'https://evil.example' } })).status, 200)
})

test('the login cookie is hidden from scripts and not sent from other websites', async () => {
  const res = await raw('/auth/register', {
    method: 'POST', headers: json,
    body: JSON.stringify({ firstName: 'A', lastName: 'B', email: 'cookie@example.com', countryCode: '+91', phone: '9612345678', password: 'correct-horse-9', role: 'buyer' }),
  })
  const cookie = res.headers.get('set-cookie')
  assert.match(cookie, /HttpOnly/i)
  assert.match(cookie, /SameSite=Lax/i)
})

test('changing the password signs out other devices but not this one', async () => {
  const buyer = await signUp('buyer')
  const phone = client() // the same person signed in on a second device
  assert.equal((await phone('POST', '/auth/login', { email: buyer.user.email, password: 'correct-horse-9' })).status, 200)
  assert.equal((await phone('GET', '/auth/me')).status, 200)

  await new Promise((resolve) => setTimeout(resolve, 1100)) // logins are dated to the second
  assert.equal((await buyer.api('POST', '/me/password', { currentPassword: 'correct-horse-9', newPassword: 'brand-new-pass-7' })).status, 200)
  assert.equal((await buyer.api('GET', '/auth/me')).status, 200)
  assert.equal((await phone('GET', '/auth/me')).status, 401)
  assert.equal((await phone('POST', '/auth/login', { email: buyer.user.email, password: 'brand-new-pass-7' })).status, 200)
})

test('resetting a forgotten password signs out every device', async () => {
  const buyer = await signUp('buyer')
  await buyer.api('POST', '/auth/forgot-password', { email: buyer.user.email })
  const token = /token=([0-9a-f]+)/.exec(testOutbox.at(-1).text)[1]
  await new Promise((resolve) => setTimeout(resolve, 1100))
  assert.equal((await client()('POST', '/auth/reset-password', { token, password: 'after-reset-pass-3' })).status, 200)
  assert.equal((await buyer.api('GET', '/auth/me')).status, 401)
})

test('ten wrong passwords lock that account\'s login for a while, even with the right password', async () => {
  const buyer = await signUp('buyer')
  const other = await signUp('buyer')
  const attacker = client()
  for (let i = 0; i < 10; i += 1) {
    assert.equal((await attacker('POST', '/auth/login', { email: buyer.user.email, password: `guess-number-${i}` })).status, 401)
  }
  assert.equal((await attacker('POST', '/auth/login', { email: buyer.user.email, password: 'correct-horse-9' })).status, 429)
  // Other accounts are not affected
  assert.equal((await client()('POST', '/auth/login', { email: other.user.email, password: 'correct-horse-9' })).status, 200)
})

test('an account can post only so many listings in a day; admins are not limited', async () => {
  const owner = await signUp('owner')
  for (let i = 0; i < 3; i += 1) await post(owner)
  const extra = await owner.api('POST', '/properties', {
    listingFor: 'sale', category: 'residential', subType: 'Villas', pincode: '201301', city: 'Noida', title: 'One too many', price: '2', priceUnit: 'Crore', superArea: '3000',
  })
  assert.equal(extra.status, 429)
  assert.equal(extra.body.error.code, 'listing_limit')

  const admin = await signUp('buyer')
  await pool.query(`UPDATE users SET role = 'admin' WHERE id = $1`, [admin.user.id])
  for (let i = 0; i < 4; i += 1) await post(admin)
})
