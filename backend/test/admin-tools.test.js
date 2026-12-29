// Integration tests for admin tools: take down, delete, reports, cities, expiry. Uses TEST_DATABASE_URL.
import { test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'

process.env.NODE_ENV = 'test'
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/nestnbest_test'
process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-123'

const { default: app } = await import('../src/app.js')
const { default: pool } = await import('../src/db/pool.js')
const { migrate } = await import('../src/db/migrate.js')
const { testOutbox } = await import('../src/services/notifier.js')
const { expireListings } = await import('../src/services/expiry.js')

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

const live = async (owner, changes) => {
  const p = await post(owner, changes)
  await pool.query(`UPDATE properties SET status = 'live', published_at = now() WHERE id = $1`, [p.id])
  return p
}

test('a moderator takes a live listing down with a reason, and the owner can fix it', async () => {
  const owner = await signUp('owner')
  const mod = await signUp('moderator')
  const p = await live(owner, { title: 'Lake villa' })

  assert.equal((await mod.api('POST', `/admin/properties/${p.id}/take-down`, { reason: 'x' })).status, 400)
  const res = await mod.api('POST', `/admin/properties/${p.id}/take-down`, { reason: 'Photos are of another property' })
  assert.equal(res.status, 200)
  assert.equal(res.body.property.status, 'rejected')
  assert.equal((await makeClient()('GET', `/properties/${p.id}`)).status, 404) // gone from the public site
  assert.equal((await owner.api('GET', `/properties/${p.id}`)).body.property.rejectionReason, 'Photos are of another property')
  assert.ok(testOutbox.some((m) => m.to === owner.user.email && m.text.includes('Photos are of another property')))
  const history = (await mod.api('GET', `/admin/properties/${p.id}`)).body.history
  assert.equal(history[0].action, 'property.take_down')

  // Only a live listing can be taken down
  assert.equal((await mod.api('POST', `/admin/properties/${p.id}/take-down`, { reason: 'Again please' })).status, 409)
  // The owner edits and it goes back to review
  assert.equal((await owner.api('PUT', `/properties/${p.id}`, { ...listing, title: 'Lake villa' })).body.property.status, 'in_review')
})

test('only an admin deletes a listing for good', async () => {
  const owner = await signUp('owner')
  const mod = await signUp('moderator')
  const admin = await signUp('admin')
  const p = await live(owner, { title: 'Lake villa' })
  assert.equal((await mod.api('POST', `/admin/properties/${p.id}/delete`, { reason: 'Fake listing' })).status, 403)
  assert.equal((await admin.api('POST', `/admin/properties/${p.id}/delete`, {})).status, 400)
  assert.equal((await admin.api('POST', `/admin/properties/${p.id}/delete`, { reason: 'Fake listing' })).status, 200)
  assert.equal((await owner.api('GET', `/properties/${p.id}`)).status, 404)
  assert.ok(testOutbox.some((m) => m.to === owner.user.email && m.subject.includes('removed')))
  const log = await pool.query(`SELECT note FROM admin_actions WHERE action = 'property.delete'`)
  assert.equal(log.rows[0].note, 'Lake villa: Fake listing')
})

test('an admin corrects a live listing without sending it back to review', async () => {
  const owner = await signUp('owner')
  const admin = await signUp('admin')
  const mod = await signUp('moderator')
  const p = await live(owner, { title: 'Lake vila' })
  const res = await admin.api('PUT', `/properties/${p.id}`, { ...listing, title: 'Lake villa' })
  assert.equal(res.status, 200)
  assert.equal(res.body.property.title, 'Lake villa')
  assert.equal(res.body.property.status, 'live')
  assert.equal((await makeClient()('GET', `/properties/${p.id}`)).body.property.title, 'Lake villa')
  assert.equal((await admin.api('GET', `/admin/properties/${p.id}`)).body.history[0].action, 'property.edit')
  // Moderators review but do not edit; the owner's own edit still goes to review
  assert.equal((await mod.api('PUT', `/properties/${p.id}`, { ...listing, title: 'Hacked' })).status, 404)
  assert.equal((await owner.api('PUT', `/properties/${p.id}`, { ...listing, title: 'Lake villa 2' })).body.property.status, 'in_review')
})

test('reports are queued, dismissed, or end with the listing taken down', async () => {
  const owner = await signUp('owner')
  const mod = await signUp('moderator')
  const first = await live(owner, { title: 'Lake villa' })
  const second = await live(owner, { title: 'Park villa' })
  const a = await signUp('buyer')
  const b = await signUp('buyer')
  await a.api('POST', `/properties/${first.id}/report`, { reason: 'fake', details: 'The photos are from another site' })
  await b.api('POST', `/properties/${first.id}/report`, { reason: 'sold_or_rented' })
  await a.api('POST', `/properties/${second.id}/report`, { reason: 'wrong_info' })

  assert.equal((await a.api('GET', '/admin/reports')).status, 403)
  assert.equal((await mod.api('GET', '/admin/stats')).body.reports.open, 3)
  let open = (await mod.api('GET', '/admin/reports')).body
  assert.equal(open.total, 3)
  assert.equal(open.reports[0].reason, 'fake') // oldest first
  assert.equal(open.reports[0].details, 'The photos are from another site')
  assert.equal(open.reports[0].property.title, 'Lake villa')
  assert.equal(open.reports[0].reporter.email, a.user.email)
  assert.equal(open.reports[0].reportsOnListing, 2)

  // Dismiss the one about the second listing: the listing stays live
  const parkReport = open.reports.find((r) => r.property.title === 'Park villa')
  assert.equal((await mod.api('POST', `/admin/reports/${parkReport.id}/resolve`, { action: 'dismiss' })).status, 200)
  assert.equal((await mod.api('POST', `/admin/reports/${parkReport.id}/resolve`, { action: 'dismiss' })).status, 409)
  assert.equal((await makeClient()('GET', `/properties/${second.id}`)).status, 200)

  // Taking the first listing down needs a reason and closes both of its reports
  assert.equal((await mod.api('POST', `/admin/reports/${open.reports[0].id}/resolve`, { action: 'take_down' })).status, 400)
  assert.equal((await mod.api('POST', `/admin/reports/${open.reports[0].id}/resolve`, { action: 'take_down', reason: 'Photos copied from another site' })).status, 200)
  assert.equal((await makeClient()('GET', `/properties/${first.id}`)).status, 404)
  assert.equal((await mod.api('GET', '/admin/reports')).body.total, 0)
  const done = (await mod.api('GET', '/admin/reports?status=resolved')).body
  assert.equal(done.total, 3)
  assert.deepEqual(done.reports.map((r) => r.resolution).sort(), ['dismissed', 'taken_down', 'taken_down'])
  assert.equal((await mod.api('GET', '/admin/stats')).body.reports.open, 0)
})

test('the public gets active cities with their localities, launch cities first', async () => {
  const res = await makeClient()('GET', '/meta/locations')
  assert.equal(res.status, 200)
  assert.deepEqual(res.body.cities.slice(0, 2).map((c) => c.name), ['Noida', 'Greater Noida'])
  const noida = res.body.cities[0]
  assert.equal(noida.launch, true)
  assert.ok(noida.localities.indexOf('Sector 18') < noida.localities.indexOf('Sector 100')) // numbers sort as numbers
  assert.ok(res.body.cities.find((c) => c.name === 'Greater Noida').localities.includes('Pari Chowk'))
})

test('an admin manages cities and localities', async () => {
  const admin = await signUp('admin')
  const mod = await signUp('moderator')
  assert.equal((await mod.api('GET', '/admin/locations')).status, 403)
  assert.equal((await mod.api('POST', '/admin/cities', { name: 'Lucknow' })).status, 403)

  const made = await admin.api('POST', '/admin/cities', { name: ' Lucknow ', state: 'Uttar Pradesh' })
  assert.equal(made.status, 201)
  const id = made.body.city.id
  assert.equal(made.body.city.name, 'Lucknow')
  assert.equal((await admin.api('POST', '/admin/cities', { name: 'lucknow' })).status, 409) // same city in another case
  assert.equal((await admin.api('POST', '/admin/cities', { name: 'L' })).status, 400)

  const added = await admin.api('POST', `/admin/cities/${id}/localities`, { names: ['Test Gomti Nagar', 'test gomti nagar', 'Test Hazratganj'] })
  assert.equal(added.status, 201)
  assert.equal(added.body.added.length, 2)
  assert.equal((await admin.api('POST', `/admin/cities/${id}/localities`, { names: ['Test Hazratganj'] })).body.added.length, 0)

  let pub = (await makeClient()('GET', '/meta/locations')).body.cities.find((c) => c.name === 'Lucknow')
  assert.deepEqual(pub.localities, ['Test Gomti Nagar', 'Test Hazratganj'])
  assert.equal(pub.launch, false)

  // Make it a launch city, rename it, then switch it off
  assert.equal((await admin.api('PATCH', `/admin/cities/${id}`, { launch: true, name: 'Lucknow City' })).body.city.launch, true)
  assert.equal((await admin.api('PATCH', `/admin/cities/${id}`, { name: 'Noida' })).status, 409)
  assert.equal((await admin.api('PATCH', `/admin/cities/${id}`, { active: false })).body.city.active, false)
  assert.equal((await makeClient()('GET', '/meta/locations')).body.cities.some((c) => c.name === 'Lucknow City'), false)
  const all = (await admin.api('GET', '/admin/locations')).body.cities
  const mine = all.find((c) => c.name === 'Lucknow City')
  assert.equal(mine.active, false)
  assert.equal(mine.localities.length, 2)

  assert.equal((await admin.api('DELETE', `/admin/localities/${mine.localities[0].id}`)).status, 200)
  assert.equal((await admin.api('DELETE', `/admin/localities/${mine.localities[0].id}`)).status, 404)
  assert.equal((await admin.api('DELETE', `/admin/cities/${id}`)).status, 200)
  assert.equal((await admin.api('GET', '/admin/locations')).body.cities.some((c) => c.id === id), false)
})

test('a listing expires after 60 days and the owner renews it', async () => {
  const owner = await signUp('owner')
  const old = await live(owner, { title: 'Old villa' })
  const fresh = await live(owner, { title: 'Fresh villa' })
  await pool.query(`UPDATE properties SET published_at = now() - interval '61 days' WHERE id = $1`, [old.id])

  const before = (await owner.api('GET', `/properties/${fresh.id}`)).body.property
  const daysLeft = (new Date(before.expiresAt) - Date.now()) / 86_400_000
  assert.ok(daysLeft > 59 && daysLeft <= 60)

  assert.equal(await expireListings(), 1)
  assert.equal(await expireListings(), 0)
  assert.equal((await owner.api('GET', `/properties/${old.id}`)).body.property.status, 'expired')
  assert.equal((await makeClient()('GET', `/properties/${old.id}`)).status, 404)
  assert.equal((await makeClient()('GET', `/properties/${fresh.id}`)).status, 200)
  assert.ok(testOutbox.some((m) => m.to === owner.user.email && m.subject.includes('expired')))

  // Only the owner renews, only an expired listing, and it is live again at once
  assert.equal((await (await signUp('owner')).api('POST', `/properties/${old.id}/status`, { action: 'renew' })).status, 404)
  assert.equal((await owner.api('POST', `/properties/${fresh.id}/status`, { action: 'renew' })).status, 409)
  const renewed = await owner.api('POST', `/properties/${old.id}/status`, { action: 'renew' })
  assert.equal(renewed.status, 200)
  assert.equal(renewed.body.property.status, 'live')
  assert.equal((await makeClient()('GET', `/properties/${old.id}`)).status, 200)
  assert.equal(await expireListings(), 0)
})

test('an admin changes a user\'s role and deletes a user; not themselves, not another admin', async () => {
  const admin = await signUp('admin')
  const otherAdmin = await signUp('admin')
  const mod = await signUp('moderator')
  const owner = await signUp('owner')
  const listing = await live(owner, { title: 'Lake villa' })

  // Only admins manage users
  assert.equal((await mod.api('POST', `/admin/users/${owner.user.id}/role`, { role: 'builder' })).status, 403)
  assert.equal((await mod.api('POST', `/admin/users/${owner.user.id}/delete`, { reason: 'Spam account' })).status, 403)

  // Promote a buyer to moderator: it works on their very next request
  const person = await signUp('buyer')
  assert.equal((await person.api('GET', '/admin/stats')).status, 403)
  const changed = await admin.api('POST', `/admin/users/${person.user.id}/role`, { role: 'moderator' })
  assert.equal(changed.body.user.role, 'moderator')
  assert.equal((await person.api('GET', '/admin/stats')).status, 200)
  assert.equal((await admin.api('POST', `/admin/users/${person.user.id}/role`, { role: 'king' })).status, 400)
  const log = await pool.query(`SELECT note FROM admin_actions WHERE action = 'user.role'`)
  assert.equal(log.rows[0].note, 'buyer -> moderator')

  for (const path of ['role', 'delete']) {
    const body = path === 'role' ? { role: 'buyer' } : { reason: 'Testing the guard' }
    assert.equal((await admin.api('POST', `/admin/users/${admin.user.id}/${path}`, body)).status, 400, `own account: ${path}`)
    assert.equal((await admin.api('POST', `/admin/users/${otherAdmin.user.id}/${path}`, body)).status, 403, `another admin: ${path}`)
  }

  // Deleting needs a reason and takes the listings with it
  assert.equal((await admin.api('POST', `/admin/users/${owner.user.id}/delete`, {})).status, 400)
  assert.equal((await admin.api('POST', `/admin/users/${owner.user.id}/delete`, { reason: 'Fake listings, asked to stop twice' })).status, 200)
  assert.equal((await owner.api('GET', '/auth/me')).status, 401)
  assert.equal((await makeClient()('GET', `/properties/${listing.id}`)).status, 404)
  assert.equal((await admin.api('POST', `/admin/users/${owner.user.id}/delete`, { reason: 'Already gone' })).status, 404)
  const deleted = await pool.query(`SELECT note FROM admin_actions WHERE action = 'user.delete'`)
  assert.equal(deleted.rows[0].note, `${owner.user.email}: Fake listings, asked to stop twice`)
})
