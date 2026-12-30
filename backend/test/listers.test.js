// Integration tests for public lister profile pages. Uses TEST_DATABASE_URL.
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
  const call = async (method, path, body) => {
    const res = await fetch(base + path, {
      method,
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    })
    const setCookie = res.headers.get('set-cookie')
    if (setCookie) cookie = setCookie.split(';')[0]
    return { status: res.status, body: await res.json() }
  }
  call.cookie = () => cookie
  return call
}
const signUp = async (role, firstName) => {
  counter += 1
  const api = client()
  const res = await api('POST', '/auth/register', {
    firstName, lastName: 'Sharma', email: `lister${counter}@example.com`, countryCode: '+91',
    phone: `89${String(10000000 + counter)}`, password: 'correct-horse-9', role,
  })
  assert.equal(res.status, 201)
  return { api, id: res.body.user.id, cookie: api.cookie }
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
  await pool.query('TRUNCATE users, properties, property_images, projects, leads, shortlists, recent_views, visits CASCADE')
})

test('a consultant has a public page with only their live listings and no contact details', async () => {
  const agent = await signUp('consultant', 'Kavita')
  const other = await signUp('consultant', 'Someone')
  const mine = await live(agent.api)
  await live(agent.api, { title: 'Shop', category: 'commercial', subType: 'Shops', city: 'Greater Noida', pincode: '201310', locality: 'Alpha 1' })
  await agent.api('POST', '/properties', { listingFor: 'sale', category: 'residential', subType: 'Villas', title: 'Not live yet', pincode: '201301', city: 'Noida', locality: 'Sector 62', price: '1', priceUnit: 'Crore', superArea: '900', bedrooms: '2' })
  await live(other.api, { title: 'Not hers' })

  const res = await client()('GET', `/listers/${agent.id}`)
  assert.equal(res.status, 200)
  assert.deepEqual(
    { name: res.body.lister.name, role: res.body.lister.role, verified: res.body.lister.verified, cities: res.body.lister.cities.sort(), categories: res.body.lister.categories.sort() },
    { name: 'Kavita Sharma', role: 'consultant', verified: false, cities: ['Greater Noida', 'Noida'], categories: ['commercial', 'residential'] },
  )
  assert.equal(res.body.total, 2)
  assert.deepEqual(res.body.properties.map((p) => p.title).sort(), ['Lake villa', 'Shop'])
  const text = JSON.stringify(res.body)
  assert.equal(/example\.com|8910000/.test(text), false) // no email, no phone

  // The listing page links to the profile; the experts list on the home page too
  const page = await client()('GET', `/properties/${mine}`)
  assert.equal(page.body.property.lister.profileId, agent.id)
  const experts = await client()('GET', '/properties/experts')
  assert.equal(experts.body.experts.find((e) => e.name === 'Kavita Sharma').id, agent.id)
})

test('private owners, suspended accounts and unknown ids have no page', async () => {
  const owner = await signUp('owner', 'Ravi')
  const listing = await live(owner.api)
  const agent = await signUp('consultant', 'Kavita')
  await live(agent.api)

  assert.equal((await client()('GET', `/listers/${owner.id}`)).status, 404)
  assert.equal((await client()('GET', `/properties/${listing}`)).body.property.lister.profileId, null)
  assert.equal((await client()('GET', '/listers/not-an-id')).status, 404)

  await pool.query("UPDATE users SET status = 'suspended' WHERE id = $1", [agent.id])
  assert.equal((await client()('GET', `/listers/${agent.id}`)).status, 404)
})

test('a builder fills in a business profile and it shows on their page and listings', async () => {
  const { default: sharp } = await import('sharp')
  const builder = await signUp('builder', 'Anil')
  const owner = await signUp('owner', 'Ravi')
  const listing = await live(builder.api)

  assert.equal((await owner.api('GET', '/me/business')).status, 403)
  assert.equal((await owner.api('PUT', '/me/business', { companyName: 'X' })).status, 403)
  assert.equal((await builder.api('PUT', '/me/business', { reraNumber: '<script>' })).status, 400)

  const saved = await builder.api('PUT', '/me/business', { companyName: 'Green Homes Pvt Ltd', about: 'We build flats in Noida since 2010.', reraNumber: 'UPRERAPRM12345' })
  assert.equal(saved.status, 200)
  assert.deepEqual(saved.body.business, { companyName: 'Green Homes Pvt Ltd', about: 'We build flats in Noida since 2010.', reraNumber: 'UPRERAPRM12345', logo: null })

  // Logo: a real picture is accepted, a fake one is refused
  const upload = async (bytes) => {
    const form = new FormData()
    form.append('image', new Blob([bytes], { type: 'image/png' }), 'logo.png')
    const res = await fetch(`${base}/me/business/logo`, { method: 'POST', body: form, headers: { Cookie: builder.cookie() } })
    return { status: res.status, body: await res.json() }
  }
  assert.equal((await upload(Buffer.from('not a picture'))).body.error.code, 'bad_image')
  const png = await sharp({ create: { width: 300, height: 300, channels: 3, background: '#228833' } }).png().toBuffer()
  const logo = await upload(png)
  assert.equal(logo.status, 200)
  assert.match(logo.body.business.logo, /^\/uploads\/logos\/.+\.jpg$/)

  const page = await client()('GET', `/listers/${builder.id}`)
  assert.deepEqual(
    { company: page.body.lister.companyName, about: page.body.lister.about, rera: page.body.lister.reraNumber, logo: page.body.lister.logo },
    { company: 'Green Homes Pvt Ltd', about: 'We build flats in Noida since 2010.', rera: 'UPRERAPRM12345', logo: logo.body.business.logo },
  )
  const on = (await client()('GET', `/properties/${listing}`)).body.property.lister
  assert.deepEqual({ company: on.companyName, logo: on.logo }, { company: 'Green Homes Pvt Ltd', logo: logo.body.business.logo })
  assert.equal((await client()('GET', '/properties/experts')).body.experts[0].companyName, 'Green Homes Pvt Ltd')

  // Clearing: empty text removes a field, and the logo can be taken off
  assert.equal((await builder.api('PUT', '/me/business', { companyName: '', about: '', reraNumber: '' })).body.business.companyName, '')
  assert.equal((await builder.api('DELETE', '/me/business/logo')).body.business.logo, null)
  assert.equal((await client()('GET', `/listers/${builder.id}`)).body.lister.companyName, null)
})
