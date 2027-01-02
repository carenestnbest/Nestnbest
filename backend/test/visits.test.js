// Integration tests for visit booking. Uses TEST_DATABASE_URL.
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

// A date some days ahead, in India time
const day = (ahead) => new Date(Date.now() + ahead * 86_400_000 + 5.5 * 3_600_000).toISOString().slice(0, 10)
const mail = (to, part) => testOutbox.some((m) => m.to === to && m.subject.includes(part))

test('asking for a visit needs a login, a live listing and a sensible time', async () => {
  const owner = await signUp('owner')
  const id = await post(owner)
  const buyer = await signUp('buyer')
  const ask = (body, who = buyer) => who.api('POST', `/properties/${id}/visits`, body)

  assert.equal((await client()('POST', `/properties/${id}/visits`, { date: day(3), time: '16:30' })).status, 401)
  assert.equal((await ask({ date: day(3), time: '16:30' }, owner)).status, 400) // own listing
  assert.equal((await ask({ date: day(3) })).status, 400)
  assert.equal((await ask({ date: day(3), time: '06:00' })).body.error.code, 'invalid_time')
  assert.equal((await ask({ date: day(3), time: '20:30' })).body.error.code, 'invalid_time')
  assert.equal((await ask({ date: day(-1), time: '16:30' })).body.error.code, 'too_soon')
  assert.equal((await ask({ date: day(45), time: '16:30' })).body.error.code, 'too_far')
  assert.equal((await ask({ date: '2027-02-31', time: '16:30' })).status, 400)

  await pool.query(`UPDATE properties SET status = 'in_review' WHERE id = $1`, [id])
  assert.equal((await ask({ date: day(3), time: '16:30' })).status, 404)
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM visits')).rows[0].n, 0)
})

test('a visit is asked for, confirmed, and then shows the lister\'s number', async () => {
  const owner = await signUp('owner', 'Ravi')
  const id = await post(owner, { title: 'Lake villa', contactPhone: '98111 22233' })
  const buyer = await signUp('buyer', 'Meena')

  const asked = await buyer.api('POST', `/properties/${id}/visits`, { date: day(3), time: '16:30', note: 'Coming with family' })
  assert.equal(asked.status, 201)
  assert.equal(asked.body.visit.status, 'requested')
  assert.equal(asked.body.visit.contact, null) // no phone number before the lister confirms
  assert.equal(new Date(asked.body.visit.visitAt).toISOString(), new Date(`${day(3)}T16:30:00+05:30`).toISOString())
  assert.ok(mail(owner.user.email, 'Visit request'))
  // One open visit per listing, and the buyer shows up in the lister's leads
  assert.equal((await buyer.api('POST', `/properties/${id}/visits`, { date: day(4), time: '11:00' })).status, 409)
  assert.equal((await owner.api('GET', '/leads')).body.leads.length, 1)
  assert.equal((await buyer.api('GET', `/properties/${id}/visits/mine`)).body.visit.id, asked.body.visit.id)

  const received = await owner.api('GET', '/visits/received')
  assert.equal(received.body.waiting, 1)
  const visit = received.body.visits[0]
  assert.equal(visit.buyer.name, 'Meena Kumar')
  assert.equal(visit.buyer.email, buyer.user.email)
  assert.equal(visit.note, 'Coming with family')
  assert.equal(visit.property.title, 'Lake villa')

  // Only the lister confirms; strangers see nothing
  assert.equal((await buyer.api('PATCH', `/visits/${visit.id}`, { action: 'confirm' })).status, 403)
  assert.equal((await (await signUp('owner')).api('PATCH', `/visits/${visit.id}`, { action: 'confirm' })).status, 404)
  const confirmed = await owner.api('PATCH', `/visits/${visit.id}`, { action: 'confirm', note: 'Call me at the gate' })
  assert.equal(confirmed.status, 200)
  assert.equal(confirmed.body.visit.status, 'confirmed')
  assert.ok(mail(buyer.user.email, 'Visit confirmed'))

  const mine = (await buyer.api('GET', '/visits/mine')).body.visits[0]
  assert.equal(mine.status, 'confirmed')
  assert.equal(mine.ownerNote, 'Call me at the gate')
  assert.equal(mine.contact.phone, '98111 22233')
  assert.equal(mine.buyer, undefined)
  assert.equal((await owner.api('GET', '/leads')).body.leads[0].status, 'visit_planned')
  assert.equal((await owner.api('GET', '/visits/received')).body.waiting, 0)

  // Not done until its time has come
  assert.equal((await owner.api('PATCH', `/visits/${visit.id}`, { action: 'complete' })).status, 409)
  await pool.query(`UPDATE visits SET visit_at = now() - interval '2 hours' WHERE id = $1`, [visit.id])
  assert.equal((await owner.api('PATCH', `/visits/${visit.id}`, { action: 'complete' })).body.visit.status, 'completed')
  // A finished visit frees the buyer to ask again
  assert.equal((await buyer.api('POST', `/properties/${id}/visits`, { date: day(5), time: '10:00' })).status, 201)
})

test('the lister suggests another time and the buyer accepts or cancels', async () => {
  const owner = await signUp('owner')
  const id = await post(owner, { title: 'Park villa' })
  const buyer = await signUp('buyer')
  const visit = (await buyer.api('POST', `/properties/${id}/visits`, { date: day(3), time: '16:30' })).body.visit

  assert.equal((await owner.api('PATCH', `/visits/${visit.id}`, { action: 'propose' })).status, 400) // needs a time
  assert.equal((await owner.api('PATCH', `/visits/${visit.id}`, { action: 'propose', date: day(4), time: '23:00' })).status, 400)
  const proposed = await owner.api('PATCH', `/visits/${visit.id}`, { action: 'propose', date: day(4), time: '11:00', note: 'I am away on that day' })
  assert.equal(proposed.body.visit.status, 'proposed')
  assert.equal(new Date(proposed.body.visit.visitAt).toISOString(), new Date(`${day(4)}T11:00:00+05:30`).toISOString())
  assert.ok(mail(buyer.user.email, 'New time suggested'))

  // The lister cannot accept their own suggestion
  assert.equal((await owner.api('PATCH', `/visits/${visit.id}`, { action: 'accept' })).status, 403)
  const accepted = await buyer.api('PATCH', `/visits/${visit.id}`, { action: 'accept' })
  assert.equal(accepted.body.visit.status, 'confirmed')
  assert.ok(mail(owner.user.email, 'Visit confirmed'))

  const cancelled = await buyer.api('PATCH', `/visits/${visit.id}`, { action: 'cancel' })
  assert.equal(cancelled.body.visit.status, 'cancelled')
  assert.ok(mail(owner.user.email, 'Visit cancelled'))
  assert.equal((await buyer.api('PATCH', `/visits/${visit.id}`, { action: 'cancel' })).status, 409)
  assert.equal((await buyer.api('GET', `/properties/${id}/visits/mine`)).body.visit, null)
})

test('the lister declines with a note, and a deleted listing keeps the visit readable', async () => {
  const owner = await signUp('owner')
  const id = await post(owner, { title: 'Hill villa' })
  const buyer = await signUp('buyer')
  const visit = (await buyer.api('POST', `/properties/${id}/visits`, { date: day(2), time: '09:00' })).body.visit
  const declined = await owner.api('PATCH', `/visits/${visit.id}`, { action: 'decline', note: 'Already sold' })
  assert.equal(declined.body.visit.status, 'declined')
  assert.ok(mail(buyer.user.email, 'Visit not possible'))
  assert.equal((await buyer.api('GET', '/visits/mine')).body.visits[0].ownerNote, 'Already sold')

  await owner.api('DELETE', `/properties/${id}`)
  const kept = (await buyer.api('GET', '/visits/mine')).body.visits[0]
  assert.equal(kept.propertyTitle, 'Hill villa')
  assert.equal(kept.property, null)
})

test('after the visit the buyer says whether the property matched its listing, and the page counts it', async () => {
  const owner = await signUp('owner')
  const id = await post(owner)
  const buyer = await signUp('buyer', 'Meena')
  const other = await signUp('buyer', 'Arun')
  const visitId = (await buyer.api('POST', `/properties/${id}/visits`, { date: day(3), time: '16:30' })).body.visit.id
  await owner.api('PATCH', `/visits/${visitId}`, { action: 'confirm' })

  // Not before the visit
  let mine = (await buyer.api('GET', '/visits/mine')).body.visits[0]
  assert.equal(mine.canGiveFeedback, false)
  assert.equal((await buyer.api('POST', `/visits/${visitId}/feedback`, { match: 'yes' })).status, 409)

  // The visit time passes
  await pool.query(`UPDATE visits SET visit_at = now() - interval '2 hours' WHERE id = $1`, [visitId])
  mine = (await buyer.api('GET', '/visits/mine')).body.visits[0]
  assert.equal(mine.canGiveFeedback, true)
  assert.equal(mine.feedback, null)
  // Only the visitor answers, with one of the three answers
  assert.equal((await other.api('POST', `/visits/${visitId}/feedback`, { match: 'yes' })).status, 404)
  assert.equal((await owner.api('POST', `/visits/${visitId}/feedback`, { match: 'yes' })).status, 404)
  assert.equal((await buyer.api('POST', `/visits/${visitId}/feedback`, { match: 'maybe' })).status, 400)

  const sent = await buyer.api('POST', `/visits/${visitId}/feedback`, { match: 'partly', note: 'The kitchen is smaller than in the photos.' })
  assert.equal(sent.status, 200)
  assert.equal(sent.body.visit.feedback.match, 'partly')
  // The lister sees it with the visit, and may not answer for the buyer
  const received = (await owner.api('GET', '/visits/received')).body.visits[0]
  assert.equal(received.feedback.note, 'The kitchen is smaller than in the photos.')
  assert.equal(received.canGiveFeedback, false)

  // The listing page gets the count; a changed answer replaces the first one
  let shown = (await client()('GET', `/properties/${id}`)).body.property.visitFeedback
  assert.deepEqual(shown, { count: 1, yes: 0, partly: 1, no: 0 })
  await buyer.api('POST', `/visits/${visitId}/feedback`, { match: 'yes' })
  shown = (await client()('GET', `/properties/${id}`)).body.property.visitFeedback
  assert.deepEqual(shown, { count: 1, yes: 1, partly: 0, no: 0 })
})

test('the lister sets visiting days and hours, and a visit can be asked for only inside them', async () => {
  const owner = await signUp('owner')
  const id = await post(owner)
  const buyer = await signUp('buyer')
  const stranger = await signUp('owner')
  const open = async () => (await buyer.api('GET', `/properties/${id}`)).body.property.visitHours
  assert.equal(await open(), null)

  // Only the owner, and only sensible values
  const hours = { days: ['sat', 'mon', 'sun'], from: '10:00', to: '17:30' }
  assert.equal((await stranger.api('PUT', `/properties/${id}/visit-hours`, hours)).status, 404)
  assert.equal((await buyer.api('PUT', `/properties/${id}/visit-hours`, hours)).status, 404)
  for (const bad of [{ ...hours, days: [] }, { ...hours, days: ['funday'] }, { ...hours, from: '07:00' }, { ...hours, to: '20:30' }, { ...hours, from: '18:00', to: '10:00' }, { ...hours, from: '10:15' }, {}]) {
    assert.equal((await owner.api('PUT', `/properties/${id}/visit-hours`, bad)).status, 400, JSON.stringify(bad))
  }
  const saved = await owner.api('PUT', `/properties/${id}/visit-hours`, hours)
  assert.equal(saved.status, 200)
  assert.deepEqual(saved.body.visitHours, { days: ['mon', 'sat', 'sun'], from: '10:00', to: '17:30' }) // days in week order
  assert.deepEqual(await open(), saved.body.visitHours)
  // Setting hours is not an edit: the listing stays live
  assert.equal((await pool.query('SELECT status FROM properties WHERE id = $1', [id])).rows[0].status, 'live')

  // The next Saturday and the next Tuesday that are at least two days away
  const next = (weekday) => { for (let i = 2; i < 10; i += 1) if (new Date(`${day(i)}T12:00:00Z`).getUTCDay() === weekday) return day(i); return null }
  let res = await buyer.api('POST', `/properties/${id}/visits`, { date: next(2), time: '11:00' })
  assert.equal(res.status, 400)
  assert.equal(res.body.error.code, 'outside_visit_hours')
  assert.match(res.body.error.message, /cannot be visited on a Tuesday\. Visiting days: Monday, Saturday, Sunday\./)
  res = await buyer.api('POST', `/properties/${id}/visits`, { date: next(6), time: '09:00' })
  assert.equal(res.status, 400)
  assert.match(res.body.error.message, /between 10:00 am and 5:30 pm/)
  assert.equal((await buyer.api('POST', `/properties/${id}/visits`, { date: next(6), time: '18:00' })).status, 400)
  res = await buyer.api('POST', `/properties/${id}/visits`, { date: next(6), time: '17:30' })
  assert.equal(res.status, 201, JSON.stringify(res.body))

  // The lister may still suggest any time, for example a weekday evening they can manage
  const visitId = res.body.visit.id
  assert.equal((await owner.api('PATCH', `/visits/${visitId}`, { action: 'propose', date: next(2), time: '19:00' })).status, 200)

  // Back to "any day": every day for the whole day, or { any: true }
  assert.equal((await owner.api('PUT', `/properties/${id}/visit-hours`, { days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'], from: '08:00', to: '20:00' })).body.visitHours, null)
  await owner.api('PUT', `/properties/${id}/visit-hours`, hours)
  assert.equal((await owner.api('PUT', `/properties/${id}/visit-hours`, { any: true })).body.visitHours, null)
  assert.equal(await open(), null)
})
