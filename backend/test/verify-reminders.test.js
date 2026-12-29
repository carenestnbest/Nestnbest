// Integration tests for verifying after sign-up, the REQUIRE_VERIFIED switch and reminder emails. Uses TEST_DATABASE_URL.
import { test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'

process.env.NODE_ENV = 'test'
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/nestnbest_test'
process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-123'
process.env.CONTACTS_PER_DAY = '3'
process.env.REQUIRE_VERIFIED = 'true'
process.env.OTP_DEV_MODE = 'true'

const { default: app } = await import('../src/app.js')
const { default: pool } = await import('../src/db/pool.js')
const { migrate } = await import('../src/db/migrate.js')
const { testOutbox } = await import('../src/services/notifier.js')
const { sendExpiryReminders, sendVisitReminders } = await import('../src/services/reminders.js')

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
  await pool.query('TRUNCATE users, properties, property_images, admin_actions, leads, property_reports, contact_messages, newsletter_subscribers, shortlists, recent_views, visits CASCADE')
  testOutbox.length = 0
})

const day = (ahead) => new Date(Date.now() + ahead * 86_400_000 + 5.5 * 3_600_000).toISOString().slice(0, 10)
const listingBody = { listingFor: 'sale', category: 'residential', subType: 'Villas', pincode: '201301', city: 'Noida', title: 'Lake villa', price: '2', priceUnit: 'Crore', superArea: '3000' }
// Marks an account as verified without going through the code, to set up other tests
const verified = async (role, first) => {
  const person = await signUp(role, first)
  await pool.query('UPDATE users SET email_verified = true WHERE id = $1', [person.user.id])
  return person
}

test('with the switch on, an unverified account cannot post, enquire or book a visit', async () => {
  const seller = await verified('owner')
  const id = await post(seller)
  const newOwner = await signUp('owner')
  const buyer = await signUp('buyer')

  const blocked = [
    await newOwner.api('POST', '/properties', listingBody),
    await buyer.api('POST', `/properties/${id}/enquiries`, { message: 'Is it still available?' }),
    await buyer.api('POST', `/properties/${id}/contact`, { via: 'phone' }),
    await buyer.api('POST', `/properties/${id}/visits`, { date: day(3), time: '16:30' }),
  ]
  for (const res of blocked) {
    assert.equal(res.status, 403)
    assert.equal(res.body.error.code, 'verification_required')
  }
  // Looking around is never blocked
  assert.equal((await buyer.api('GET', '/properties')).status, 200)
  assert.equal((await buyer.api('PUT', `/me/shortlist/${id}`)).status, 200)
})

test('a signed-in user verifies their email with a code, and is then allowed', async () => {
  const seller = await verified('owner')
  const id = await post(seller)
  const buyer = await signUp('buyer')
  assert.equal((await client()('POST', '/me/verify/send', { channel: 'email' })).status, 401)

  const sent = await buyer.api('POST', '/me/verify/send', { channel: 'email' })
  assert.equal(sent.status, 200)
  assert.match(sent.body.devCode, /^\d{6}$/)
  assert.ok(testOutbox.some((m) => m.to === buyer.user.email))
  assert.equal((await buyer.api('POST', '/me/verify', { channel: 'email', code: '000000' })).status, 400)
  assert.equal((await buyer.api('POST', '/me/verify', { channel: 'email', code: 'abc' })).status, 400)
  const done = await buyer.api('POST', '/me/verify', { channel: 'email', code: sent.body.devCode })
  assert.equal(done.status, 200)
  assert.deepEqual([done.body.user.emailVerified, done.body.user.phoneVerified], [true, false])

  assert.equal((await buyer.api('POST', `/properties/${id}/enquiries`, { message: 'Is it still available?' })).status, 201)
  assert.equal((await buyer.api('POST', '/me/verify/send', { channel: 'email' })).body.error.code, 'already_verified')

  // The phone is verified the same way, on its own
  const phone = await buyer.api('POST', '/me/verify/send', { channel: 'phone' })
  assert.equal((await buyer.api('POST', '/me/verify', { channel: 'phone', code: phone.body.devCode })).body.user.phoneVerified, true)
  // A code sent to one person does not verify another
  const other = await signUp('buyer')
  const theirs = await other.api('POST', '/me/verify/send', { channel: 'email' })
  const third = await signUp('buyer')
  assert.equal((await third.api('POST', '/me/verify', { channel: 'email', code: theirs.body.devCode })).status, 400)
})

test('the lister is reminded once, three days before a listing expires', async () => {
  const owner = await verified('owner', 'Ravi')
  const soon = await post(owner, { title: 'Expiring villa' })
  const fresh = await post(owner, { title: 'Fresh villa' })
  await pool.query(`UPDATE properties SET published_at = now() - interval '58 days' WHERE id = $1`, [soon])
  testOutbox.length = 0

  assert.equal(await sendExpiryReminders(), 1)
  const mail = testOutbox.find((m) => m.to === owner.user.email)
  assert.match(mail.subject, /"Expiring villa" expires soon/)
  assert.equal(testOutbox.some((m) => m.subject.includes('Fresh villa')), false)
  assert.equal(await sendExpiryReminders(), 0) // not twice

  // Renewed later, it has a new publish date and is reminded again near the end of that period
  await pool.query(`UPDATE properties SET published_at = now() - interval '57 days 12 hours' WHERE id = $1`, [soon])
  assert.equal(await sendExpiryReminders(), 1)
  assert.equal((await pool.query('SELECT status FROM properties WHERE id = $1', [fresh])).rows[0].status, 'live')
})

test('buyer and lister are reminded once within a day of a confirmed visit', async () => {
  const owner = await verified('owner', 'Ravi')
  const buyer = await verified('buyer', 'Meena')
  const id = await post(owner, { title: 'Lake villa' })
  const visit = (await buyer.api('POST', `/properties/${id}/visits`, { date: day(3), time: '16:30' })).body.visit
  testOutbox.length = 0

  await pool.query(`UPDATE visits SET visit_at = now() + interval '5 hours' WHERE id = $1`, [visit.id])
  assert.equal(await sendVisitReminders(), 0) // not confirmed yet
  await owner.api('PATCH', `/visits/${visit.id}`, { action: 'confirm' })
  testOutbox.length = 0
  assert.equal(await sendVisitReminders(), 1)
  assert.ok(testOutbox.some((m) => m.to === buyer.user.email && m.subject.includes('Reminder')))
  assert.ok(testOutbox.some((m) => m.to === owner.user.email && m.text.includes('Meena Kumar')))
  assert.equal(await sendVisitReminders(), 0) // not twice

  // Moved to another time and accepted: the reminder is due again, but only inside the last day
  await owner.api('PATCH', `/visits/${visit.id}`, { action: 'propose', date: day(5), time: '11:00' })
  await buyer.api('PATCH', `/visits/${visit.id}`, { action: 'accept' })
  assert.equal(await sendVisitReminders(), 0)
  await pool.query(`UPDATE visits SET visit_at = now() + interval '3 hours' WHERE id = $1`, [visit.id])
  assert.equal(await sendVisitReminders(), 1)
})
