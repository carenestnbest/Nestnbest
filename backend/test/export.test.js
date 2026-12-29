// Integration tests for the Excel (CSV) downloads. Uses TEST_DATABASE_URL.
import { test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'

process.env.NODE_ENV = 'test'
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/nestnbest_test'
process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-123'

const { default: app } = await import('../src/app.js')
const { default: pool } = await import('../src/db/pool.js')
const { migrate } = await import('../src/db/migrate.js')
const { toCsv } = await import('../src/services/csv.js')

let server
let base
let counter = 0

const client = () => {
  let cookie = ''
  const call = async (method, path, body) => {
    const res = await fetch(base + path, {
      method,
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    })
    const setCookie = res.headers.get('set-cookie')
    if (setCookie) cookie = setCookie.split(';')[0]
    const text = await res.text()
    const isJson = (res.headers.get('content-type') || '').includes('json')
    return { status: res.status, headers: res.headers, text, body: isJson ? JSON.parse(text) : null }
  }
  return call
}
const signUp = async (role, firstName = 'Test') => {
  counter += 1
  const api = client()
  const res = await api('POST', '/auth/register', {
    firstName, lastName: 'Kumar', email: `${role}${counter}@example.com`, countryCode: '+91',
    phone: `94${String(10000000 + counter)}`, password: 'correct-horse-9', role,
  })
  assert.equal(res.status, 201)
  return { api, user: res.body.user }
}
const liveListing = async (api, title = 'Lake villa') => {
  const res = await api('POST', '/properties', {
    listingFor: 'sale', category: 'residential', subType: 'Villas', title, pincode: '201301',
    city: 'Noida', locality: 'Sector 50', price: '2', priceUnit: 'Crore', superArea: '3000', bedrooms: '3',
  })
  assert.equal(res.status, 201)
  await pool.query("UPDATE properties SET status = 'live', published_at = now() WHERE id = $1", [res.body.property.id])
  return res.body.property.id
}
const lines = (text) => text.replace(/^\uFEFF/, '').trim().split('\r\n')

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
  await pool.query('TRUNCATE users, properties, property_images, admin_actions, leads, shortlists, recent_views, visits CASCADE')
})

test('cells with commas, quotes and formulas are made safe', () => {
  const csv = toCsv(
    [{ title: 'Name', value: (r) => r.a }, { title: 'Note', value: (r) => r.b }],
    [{ a: 'Sharma, Ravi', b: 'said "yes"' }, { a: '=HYPERLINK("http://x")', b: '+911234' }, { a: null, b: 'line\nbreak' }],
  )
  assert.equal(csv.charCodeAt(0), 0xfeff)
  assert.deepEqual(lines(csv).slice(0, 3), ['Name,Note', '"Sharma, Ravi","said ""yes"""', '"\'=HYPERLINK(""http://x"")",\'+911234'])
  assert.equal(csv.includes(',"line\nbreak"'), true)
})

test('an owner downloads only their own leads', async () => {
  const owner = await signUp('owner')
  const id = await liveListing(owner.api)
  const other = await signUp('owner')
  const otherId = await liveListing(other.api, 'Other flat')
  const buyer = await signUp('buyer', 'Meena')
  await buyer.api('POST', `/properties/${id}/enquiries`, { message: 'Is it available, and at what price?' })
  await buyer.api('POST', `/properties/${otherId}/enquiries`, { message: 'Private to the other owner' })

  const res = await owner.api('GET', '/leads/export.csv')
  assert.equal(res.status, 200)
  assert.match(res.headers.get('content-type'), /text\/csv/)
  assert.match(res.headers.get('content-disposition'), /attachment; filename="nestnbest-leads-\d{4}-\d{2}-\d{2}\.csv"/)
  const rows = lines(res.text)
  assert.equal(rows.length, 2)
  assert.equal(rows[0].startsWith('Buyer name,Phone,Email,Listing,Status,Message'), true)
  assert.equal(rows[1].startsWith('Meena Kumar,91 94'), true)
  assert.equal(rows[1].includes('Lake villa,New,"Is it available, and at what price?"'), true)
  assert.equal(res.text.includes('Private to the other owner'), false)

  assert.equal(lines((await owner.api('GET', '/leads/export.csv?status=closed')).text).length, 1)
  assert.equal((await client()('GET', '/leads/export.csv')).status, 401)
})

test('only an admin downloads users and listings, and it is logged', async () => {
  const owner = await signUp('owner', 'Ravi')
  await liveListing(owner.api)
  const moderator = await signUp('owner')
  await pool.query("UPDATE users SET role = 'moderator' WHERE id = $1", [moderator.user.id])
  const admin = await signUp('owner', 'Asha')
  await pool.query("UPDATE users SET role = 'admin' WHERE id = $1", [admin.user.id])

  for (const path of ['/admin/users/export.csv', '/admin/properties/export.csv']) {
    assert.equal((await owner.api('GET', path)).status, 403)
    assert.equal((await moderator.api('GET', path)).status, 403)
  }

  const users = await admin.api('GET', '/admin/users/export.csv')
  assert.equal(users.status, 200)
  assert.equal(lines(users.text).length, 4)
  assert.equal(users.text.includes('password'), false)
  assert.equal(users.text.includes('$2'), false) // no password hashes

  const listings = await admin.api('GET', '/admin/properties/export.csv')
  assert.equal(listings.status, 200)
  const row = lines(listings.text)[1]
  assert.equal(row.startsWith('Lake villa,live,sale,residential,Villas,Noida,Sector 50,201301,20000000,'), true)
  assert.equal(row.includes('Ravi Kumar,owner'), true)

  const log = await pool.query("SELECT action FROM admin_actions WHERE action LIKE 'export.%' ORDER BY action")
  assert.deepEqual(log.rows.map((r) => r.action), ['export.properties', 'export.users'])
})
