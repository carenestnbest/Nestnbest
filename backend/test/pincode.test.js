// Integration tests for the PIN code lookup. Uses TEST_DATABASE_URL.
import { test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'

process.env.NODE_ENV = 'test'
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/nestnbest_test'
process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-123'

const { default: app } = await import('../src/app.js')
const { default: pool } = await import('../src/db/pool.js')
const { migrate } = await import('../src/db/migrate.js')
const { testOutbox } = await import('../src/services/notifier.js')
const { setPincodeFetcher } = await import('../src/services/pincode.js')

let server
let base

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
  await pool.query('TRUNCATE users, otp_codes, password_resets, properties, property_images, admin_actions, leads, property_reports CASCADE')
  await pool.query(`DELETE FROM cities WHERE lower(name) NOT IN ('noida', 'greater noida', 'ghaziabad', 'delhi', 'gurgaon', 'faridabad')`)
  await pool.query(`UPDATE cities SET active = true`)
  await pool.query(`DELETE FROM localities WHERE name LIKE 'Test %'`)
  testOutbox.length = 0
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
// Staff roles cannot be chosen at sign-up, so staff are created as buyers and promoted in the database
const signUp = async (role) => {
  counter += 1
  const staff = ['admin', 'moderator', 'support'].includes(role)
  const api = makeClient()
  const res = await api('POST', '/auth/register', {
    firstName: 'Test', lastName: role, email: `${role}${counter}@example.com`,
    countryCode: '+91', phone: `97${String(10000000 + counter)}`, password: 'correct-horse-9',
    role: staff ? 'buyer' : role,
  })
  assert.equal(res.status, 201)
  if (staff) await pool.query('UPDATE users SET role = $1 WHERE id = $2', [role, res.body.user.id])
  return { api, user: res.body.user }
}

const listing = {
  listingFor: 'sale', category: 'residential', subType: 'Villas', pincode: '122001',
  city: 'Gurgaon', locality: 'Sector 65', bedrooms: '4', price: '2.5', priceUnit: 'Crore', superArea: '3200',
}
const post = async (owner, changes = {}) => (await owner.api('POST', '/properties', { ...listing, ...changes })).body.property

// Stands in for India Post: answers from this list and counts how often it was asked
let asked = 0
const INDIA_POST = {
  201001: [{ Name: 'Ghaziabad H.O', District: 'Ghaziabad', State: 'Uttar Pradesh' }, { Name: 'Kavi Nagar S.O', District: 'Ghaziabad', State: 'Uttar Pradesh' }],
  110001: [{ Name: 'Connaught Place S.O', District: 'Central Delhi', State: 'Delhi' }],
  201312: [{ Name: 'Dankaur B.O', District: 'Gautam Buddha Nagar', State: 'Uttar Pradesh' }],
}
const fakeIndiaPost = async (url) => {
  asked += 1
  const offices = INDIA_POST[url.split('/').pop()]
  return { ok: true, json: async () => [offices ? { Status: 'Success', PostOffice: offices } : { Status: 'Error', PostOffice: null }] }
}

test('launch-area PIN codes are answered from our own list, without asking India Post', async () => {
  setPincodeFetcher(async () => { throw new Error('should not be called') })
  const api = makeClient()
  const noida = await api('GET', '/meta/pincode/201301')
  assert.equal(noida.status, 200)
  assert.deepEqual([noida.body.city, noida.body.district, noida.body.state], ['Noida', 'Gautam Buddha Nagar', 'Uttar Pradesh'])
  assert.equal((await api('GET', '/meta/pincode/201310')).body.city, 'Greater Noida')
})

test('another PIN code is asked from India Post once, then remembered', async () => {
  await pool.query(`DELETE FROM pincodes WHERE source <> 'seed'`)
  asked = 0
  setPincodeFetcher(fakeIndiaPost)
  const api = makeClient()

  const first = await api('GET', '/meta/pincode/201001')
  assert.equal(first.status, 200)
  assert.deepEqual([first.body.city, first.body.district, first.body.state], ['Ghaziabad', 'Ghaziabad', 'Uttar Pradesh'])
  assert.deepEqual(first.body.localities, ['Ghaziabad', 'Kavi Nagar']) // post office endings removed
  assert.equal((await api('GET', '/meta/pincode/201001')).body.city, 'Ghaziabad')
  assert.equal(asked, 1)

  // Delhi's districts are all the city Delhi; a district that is not a city leaves the city for the owner to type
  assert.equal((await api('GET', '/meta/pincode/110001')).body.city, 'Delhi')
  const unknownCity = await api('GET', '/meta/pincode/201312')
  assert.deepEqual([unknownCity.body.city, unknownCity.body.district], ['', 'Gautam Buddha Nagar'])
})

test('wrong and unknown PIN codes get clear answers, and a failed lookup is not remembered', async () => {
  await pool.query(`DELETE FROM pincodes WHERE source <> 'seed'`)
  setPincodeFetcher(fakeIndiaPost)
  const api = makeClient()
  for (const bad of ['12345', '0123456', 'abcdef', '2013011']) {
    assert.equal((await api('GET', `/meta/pincode/${bad}`)).status, 400, bad)
  }
  const unknown = await api('GET', '/meta/pincode/999999')
  assert.equal(unknown.status, 404)
  assert.equal(unknown.body.error.code, 'pincode_not_found')

  // India Post is down: the form is told to carry on by hand, and it works again later
  setPincodeFetcher(async () => { throw new Error('network down') })
  const down = await api('GET', '/meta/pincode/201001')
  assert.equal(down.status, 503)
  assert.equal(down.body.error.code, 'lookup_unavailable')
  setPincodeFetcher(fakeIndiaPost)
  assert.equal((await api('GET', '/meta/pincode/201001')).status, 200)
})
