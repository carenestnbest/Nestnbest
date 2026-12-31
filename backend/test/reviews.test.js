// Integration tests for reviews of builders and consultants. Uses TEST_DATABASE_URL.
import { test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'

process.env.NODE_ENV = 'test'
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/nestnbest_test'
process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-123'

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
  const staff = ['admin', 'moderator'].includes(role)
  const api = client()
  const res = await api('POST', '/auth/register', {
    firstName, lastName: 'Kumar', email: `rev${counter}@example.com`, countryCode: '+91',
    phone: `87${String(10000000 + counter)}`, password: 'correct-horse-9', role: staff ? 'owner' : role,
  })
  assert.equal(res.status, 201)
  if (staff) await pool.query('UPDATE users SET role = $1 WHERE id = $2', [role, res.body.user.id])
  return { api, id: res.body.user.id, email: res.body.user.email }
}
const live = async (api, title = 'Metro flat') => {
  const res = await api('POST', '/properties', {
    listingFor: 'sale', category: 'residential', subType: 'Villas', title, pincode: '201301',
    city: 'Noida', locality: 'Sector 62', price: '75', priceUnit: 'Lakh', superArea: '1100', bedrooms: '2',
  })
  assert.equal(res.status, 201, JSON.stringify(res.body))
  await pool.query("UPDATE properties SET status = 'live', published_at = now() WHERE id = $1", [res.body.property.id])
  return res.body.property.id
}
const good = { rating: 5, comment: 'Very helpful and honest. Showed us three flats in one day.' }
const settle = () => new Promise((resolve) => setTimeout(resolve, 120))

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
  await pool.query('TRUNCATE users, properties, leads, lister_reviews, notifications, admin_actions CASCADE')
  testOutbox.length = 0
})

test('only someone who contacted the lister can review, once, and the rating is the average', async () => {
  const agent = await signUp('consultant', 'Kavita')
  const flat = await live(agent.api)
  const meena = await signUp('buyer', 'Meena')
  const arun = await signUp('buyer', 'Arun')
  const stranger = await signUp('buyer', 'Nobody')
  const path = `/listers/${agent.id}/reviews`

  // Before any contact
  assert.deepEqual((await client()('GET', path)).body.whyNot, 'signed_out')
  assert.equal((await meena.api('GET', path)).body.whyNot, 'not_contacted')
  assert.equal((await meena.api('POST', path, good)).body.error.code, 'not_contacted')
  assert.equal((await client()('POST', path, good)).status, 401)
  assert.equal((await agent.api('POST', path, good)).body.error.code, 'own_profile')

  await meena.api('POST', `/properties/${flat}/enquiries`, { message: 'Is it still available?' })
  await arun.api('POST', `/properties/${flat}/enquiries`, { message: 'Can I visit on Sunday?' })
  assert.equal((await meena.api('GET', path)).body.canReview, true)
  assert.equal((await meena.api('POST', path, { rating: 6, comment: good.comment })).status, 400)
  assert.equal((await meena.api('POST', path, { rating: 5, comment: 'too short' })).status, 400)

  assert.equal((await meena.api('POST', path, good)).status, 201)
  await settle()
  const mail = testOutbox.find((m) => m.to === agent.email && /5-star review/.test(m.subject))
  assert.ok(mail)
  assert.equal((await agent.api('GET', '/me/notifications')).body.notifications[0].title, 'You have a new 5-star review')

  const second = await arun.api('POST', path, { rating: 2, comment: 'Did not call back after the first visit, sadly.' })
  assert.deepEqual(second.body.rating, { count: 2, average: 3.5 })
  // Writing again replaces the first review instead of adding another
  const again = await arun.api('POST', path, { rating: 4, comment: 'Called back later and was helpful in the end.' })
  assert.equal(again.status, 200)
  assert.deepEqual(again.body.rating, { count: 2, average: 4.5 })

  const list = await stranger.api('GET', path)
  assert.deepEqual(list.body.reviews.map((r) => [r.author, r.rating]).sort(), [['Arun K.', 4], ['Meena K.', 5]])
  assert.equal(/example\.com|Kumar/.test(JSON.stringify(list.body)), false) // no email, no full name
  assert.deepEqual((await client()('GET', `/listers/${agent.id}`)).body.lister.rating, { count: 2, average: 4.5 })
  assert.deepEqual((await client()('GET', `/properties/${flat}`)).body.property.lister.rating, { count: 2, average: 4.5 })
  assert.deepEqual((await client()('GET', '/properties/experts')).body.experts[0].rating, { count: 2, average: 4.5 })

  // Taking a review back
  assert.deepEqual((await arun.api('DELETE', path)).body.rating, { count: 1, average: 5 })
})

test('private owners cannot be reviewed; staff can hide a review and it stays hidden', async () => {
  const owner = await signUp('owner', 'Ravi')
  const ownerFlat = await live(owner.api, 'Owner flat')
  const agent = await signUp('consultant', 'Kavita')
  const flat = await live(agent.api)
  const meena = await signUp('buyer', 'Meena')
  const mod = await signUp('moderator')
  await meena.api('POST', `/properties/${ownerFlat}/enquiries`, { message: 'Is it still available?' })
  await meena.api('POST', `/properties/${flat}/enquiries`, { message: 'Is it still available?' })

  assert.equal((await meena.api('POST', `/listers/${owner.id}/reviews`, good)).status, 404)
  assert.equal((await mod.api('POST', `/listers/${agent.id}/reviews`, good)).status, 403)

  const path = `/listers/${agent.id}/reviews`
  await meena.api('POST', path, { rating: 1, comment: 'This text breaks the rules and should be taken off.' })
  assert.equal((await meena.api('GET', '/admin/reviews')).status, 403)
  const queue = await mod.api('GET', '/admin/reviews')
  assert.equal(queue.body.total, 1)
  assert.equal(queue.body.reviews[0].author.name, 'Meena Kumar') // staff see who wrote it
  const id = queue.body.reviews[0].id

  assert.equal((await mod.api('POST', `/admin/reviews/${id}/status`, { status: 'hidden' })).status, 200)
  assert.deepEqual((await client()('GET', path)).body.rating, { count: 0, average: null })
  assert.equal((await client()('GET', path)).body.reviews.length, 0)
  assert.equal((await mod.api('GET', '/admin/reviews?status=hidden')).body.total, 1)
  // The author cannot put it back by writing again or by deleting and rewriting
  assert.equal((await meena.api('POST', path, good)).body.error.code, 'review_hidden')
  await meena.api('DELETE', path)
  assert.equal((await meena.api('POST', path, good)).body.error.code, 'review_hidden')

  assert.equal((await mod.api('POST', `/admin/reviews/${id}/status`, { status: 'published' })).status, 200)
  assert.equal((await client()('GET', path)).body.rating.count, 1)
  const log = await pool.query("SELECT action FROM admin_actions WHERE action LIKE 'review.%' ORDER BY created_at")
  assert.deepEqual(log.rows.map((r) => r.action), ['review.hide', 'review.show'])
})

test('the person who was reviewed can reply once under a review; the reviewer is told', async () => {
  const agent = await signUp('consultant', 'Kavita')
  const flat = await live(agent.api)
  const meena = await signUp('buyer', 'Meena')
  const path = `/listers/${agent.id}/reviews`
  await meena.api('POST', `/properties/${flat}/enquiries`, { message: 'Is it still available?' })
  await meena.api('POST', path, good)
  await settle()
  testOutbox.length = 0

  const review = (await client()('GET', path)).body.reviews[0]
  assert.equal(review.reply, null)
  assert.equal((await client()('GET', path)).body.canReply, false)
  assert.equal((await meena.api('GET', path)).body.canReply, false)
  assert.equal((await agent.api('GET', path)).body.canReply, true)

  // Only the lister may reply, and not with nothing
  assert.equal((await client()('PUT', `${path}/${review.id}/reply`, { reply: 'Thanks' })).status, 401)
  assert.equal((await meena.api('PUT', `${path}/${review.id}/reply`, { reply: 'Thanks to myself' })).status, 403)
  assert.equal((await agent.api('PUT', `${path}/${review.id}/reply`, { reply: ' ' })).status, 400)
  assert.equal((await agent.api('PUT', `${path}/00000000-0000-4000-8000-000000000000/reply`, { reply: 'Thanks' })).status, 404)

  const sent = await agent.api('PUT', `${path}/${review.id}/reply`, { reply: 'Thank you Meena, it was a pleasure helping you.' })
  assert.equal(sent.status, 200)
  await settle()
  const shown = (await client()('GET', path)).body.reviews[0]
  assert.equal(shown.reply, 'Thank you Meena, it was a pleasure helping you.')
  assert.ok(shown.repliedAt)
  const mail = testOutbox.filter((m) => m.subject?.includes('replied to your review'))
  assert.equal(mail.length, 1)
  assert.equal(mail[0].to, meena.user?.email || mail[0].to)

  // Correcting the reply does not send a second email; taking it back removes it
  await agent.api('PUT', `${path}/${review.id}/reply`, { reply: 'Thank you Meena. Wishing you well in the new home.' })
  await settle()
  assert.equal(testOutbox.filter((m) => m.subject?.includes('replied to your review')).length, 1)
  assert.equal((await meena.api('DELETE', `${path}/${review.id}/reply`)).status, 403)
  assert.equal((await agent.api('DELETE', `${path}/${review.id}/reply`)).status, 200)
  assert.equal((await client()('GET', path)).body.reviews[0].reply, null)
})
