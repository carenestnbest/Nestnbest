// Integration tests for in-app notifications. Uses TEST_DATABASE_URL.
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
// Notifications are saved just after the reply goes out, so give them a moment
const bell = async (who) => {
  await new Promise((resolve) => setTimeout(resolve, 60))
  return (await who.api('GET', '/me/notifications')).body
}

test('enquiries and visit steps reach the right person\'s bell', async () => {
  const owner = await signUp('owner', 'Ravi')
  const buyer = await signUp('buyer', 'Meena')
  const id = await post(owner, { title: 'Lake villa' })
  assert.equal((await client()('GET', '/me/notifications')).status, 401)
  assert.deepEqual([(await bell(owner)).unread, (await bell(buyer)).unread], [0, 0])

  await buyer.api('POST', `/properties/${id}/enquiries`, { message: 'Is it still available?' })
  let mine = await bell(owner)
  assert.equal(mine.unread, 1)
  assert.equal(mine.notifications[0].title, 'New enquiry for "Lake villa"')
  assert.equal(mine.notifications[0].body, 'Meena Kumar: Is it still available?')
  assert.equal(mine.notifications[0].link, '/dashboard?tab=leads')
  assert.equal(mine.notifications[0].read, false)
  assert.equal((await bell(buyer)).total, 0) // the buyer is not told about their own enquiry

  const visit = (await buyer.api('POST', `/properties/${id}/visits`, { date: day(3), time: '16:30' })).body.visit
  mine = await bell(owner)
  assert.equal(mine.unread, 2)
  assert.equal(mine.notifications[0].link, '/dashboard?tab=visits')
  await owner.api('PATCH', `/visits/${visit.id}`, { action: 'confirm' })
  const theirs = await bell(buyer)
  assert.equal(theirs.unread, 1)
  assert.match(theirs.notifications[0].title, /Visit confirmed/)
  assert.equal(theirs.notifications[0].link, '/account?tab=visits')
})

test('notifications are marked read one by one or all at once, only by their owner', async () => {
  const owner = await signUp('owner')
  const id = await post(owner)
  for (const name of ['Asha', 'Bina', 'Chitra']) {
    await (await signUp('buyer', name)).api('POST', `/properties/${id}/enquiries`, { message: 'Is it still available?' })
  }
  const list = (await bell(owner)).notifications
  assert.equal(list.length, 3)

  const stranger = await signUp('buyer')
  assert.equal((await stranger.api('POST', '/me/notifications/read', { ids: [list[0].id] })).body.unread, 0)
  assert.equal((await bell(owner)).unread, 3) // someone else cannot mark mine

  assert.equal((await owner.api('POST', '/me/notifications/read', { ids: [list[0].id] })).body.unread, 2)
  assert.equal((await bell(owner)).notifications.find((n) => n.id === list[0].id).read, true)
  assert.equal((await owner.api('POST', '/me/notifications/read', { all: true })).body.unread, 0)
  assert.equal((await owner.api('POST', '/me/notifications/read', { ids: ['nope'] })).status, 400)
})

test('listing decisions notify the owner; codes and password resets do not', async () => {
  const owner = await signUp('owner')
  const admin = await signUp('buyer')
  await pool.query(`UPDATE users SET role = 'admin' WHERE id = $1`, [admin.user.id])
  const id = await post(owner, { title: 'Lake villa' })
  await pool.query(`UPDATE properties SET status = 'in_review' WHERE id = $1`, [id])

  await admin.api('POST', `/admin/properties/${id}/approve`)
  let mine = await bell(owner)
  assert.equal(mine.notifications[0].title, '"Lake villa" is approved and live')
  await admin.api('POST', `/admin/properties/${id}/take-down`, { reason: 'Photos are of another property' })
  mine = await bell(owner)
  assert.equal(mine.notifications[0].title, '"Lake villa" was taken down')
  assert.equal(mine.notifications[0].body, 'Reason: Photos are of another property')

  const before = mine.total
  await owner.api('POST', '/auth/forgot-password', { email: owner.user.email })
  assert.equal((await bell(owner)).total, before)
})

test('a person can switch off the email or the bell for one kind of alert', async () => {
  const owner = await signUp('owner', 'Ravi')
  const buyer = await signUp('buyer', 'Meena')
  const id = await post(owner, { title: 'Lake villa' })
  const settle = () => new Promise((resolve) => setTimeout(resolve, 120))

  assert.deepEqual((await owner.api('GET', '/me/notification-settings')).body.off, [])
  assert.equal((await owner.api('PUT', '/me/notification-settings', { off: ['leads.sms'] })).status, 400)

  // No email for enquiries, but still the bell
  assert.deepEqual((await owner.api('PUT', '/me/notification-settings', { off: ['leads.email', 'leads.email'] })).body.off, ['leads.email'])
  testOutbox.length = 0
  await buyer.api('POST', `/properties/${id}/enquiries`, { message: 'Is it still available?' })
  await settle()
  assert.equal(testOutbox.filter((m) => m.to === owner.user.email).length, 0)
  assert.equal((await owner.api('GET', '/me/notifications')).body.notifications.length, 1)

  // The other way round: email, no bell
  await owner.api('PUT', '/me/notification-settings', { off: ['visits.bell'] })
  const visit = await buyer.api('POST', `/properties/${id}/visits`, { date: day(3), time: '16:30' })
  assert.equal(visit.status, 201, JSON.stringify(visit.body))
  await settle()
  assert.equal(testOutbox.filter((m) => m.to === owner.user.email).length, 1)
  assert.equal((await owner.api('GET', '/me/notifications')).body.notifications.length, 1)

  // A refusal by the team always arrives, whatever is switched off
  await owner.api('PUT', '/me/notification-settings', { off: ['listings.email', 'listings.bell'] })
  const { sendListingDecision } = await import('../src/services/notifier.js')
  testOutbox.length = 0
  await sendListingDecision({ to: owner.user.email, name: 'Test', title: 'Lake villa', approved: true })
  assert.equal(testOutbox.length, 0)
  await sendListingDecision({ to: owner.user.email, name: 'Test', title: 'Lake villa', approved: false, reason: 'Photos are missing' })
  assert.equal(testOutbox.length, 1)
  const bell = await owner.api('GET', '/me/notifications')
  assert.equal(bell.body.notifications[0].title, '"Lake villa" was not approved')
})

test('an email that can be switched off carries a link that stops it without logging in', async () => {
  const owner = await signUp('owner', 'Ravi')
  const buyer = await signUp('buyer', 'Meena')
  const id = await post(owner, { title: 'Lake villa' })
  const settle = () => new Promise((resolve) => setTimeout(resolve, 120))
  const visitor = client() // nobody is signed in

  testOutbox.length = 0
  await buyer.api('POST', `/properties/${id}/enquiries`, { message: 'Is it still available?' })
  await settle()
  const mail = testOutbox.find((m) => m.to === owner.user.email)
  const link = /To stop emails like this one: (\S+)/.exec(mail.text)[1]
  assert.match(link, /\/unsubscribe\?token=/)
  assert.ok(mail.html.includes('Stop emails like this one'))
  assert.equal((mail.html.match(/unsubscribe\?token=/g) || []).length, 1) // in the footer only, not as a button
  const token = new URL(link).searchParams.get('token')

  // Opening the link only reads; pressing the button stops the emails
  assert.deepEqual((await visitor('GET', `/unsubscribe?token=${token}`)).body, { kind: 'leads', stopped: false })
  assert.deepEqual((await owner.api('GET', '/me/notification-settings')).body.off, [])
  assert.deepEqual((await visitor('POST', '/unsubscribe', { token })).body, { kind: 'leads', stopped: true })
  assert.deepEqual((await visitor('POST', '/unsubscribe', { token })).body, { kind: 'leads', stopped: true }) // twice is harmless
  assert.deepEqual((await owner.api('GET', '/me/notification-settings')).body.off, ['leads.email'])

  // The next enquiry is not emailed, but still shows in the bell
  testOutbox.length = 0
  const other = await signUp('buyer', 'Arun')
  await other.api('POST', `/properties/${id}/enquiries`, { message: 'Can I see it on Sunday?' })
  await settle()
  assert.equal(testOutbox.filter((m) => m.to === owner.user.email).length, 0)
  assert.equal((await owner.api('GET', '/me/notifications')).body.unread, 2)

  // Changing their mind, and the mail program's own "Unsubscribe" button (token in the address)
  assert.equal((await visitor('POST', '/unsubscribe', { token, stop: false })).body.stopped, false)
  assert.equal((await visitor('POST', `/unsubscribe?token=${token}`)).body.stopped, true)

  // A made-up or altered link does nothing
  assert.equal((await visitor('POST', '/unsubscribe', { token: `${token}x` })).status, 400)
  assert.equal((await visitor('GET', '/unsubscribe?token=abc')).body.error.code, 'bad_link')
  // A login pass is not an unsubscribe pass
  const jwt = (await import('jsonwebtoken')).default
  const fake = jwt.sign({ sub: owner.user.id, kind: 'leads' }, process.env.JWT_SECRET)
  assert.equal((await visitor('POST', '/unsubscribe', { token: fake })).status, 400)

  // Emails that cannot be switched off have no such link
  const { sendPasswordReset } = await import('../src/services/notifier.js')
  testOutbox.length = 0
  await sendPasswordReset({ to: owner.user.email, name: 'Ravi', link: 'https://example.test/reset-password?token=1' })
  assert.equal(/unsubscribe/.test(testOutbox[0].text + testOutbox[0].html), false)
})
