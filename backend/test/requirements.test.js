// Integration tests for buyer requirements. Uses TEST_DATABASE_URL.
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
    firstName, lastName: 'Kumar', email: `req${counter}@example.com`, countryCode: '+91',
    phone: `88${String(10000000 + counter)}`, password: 'correct-horse-9', role: staff ? 'owner' : role,
  })
  assert.equal(res.status, 201)
  if (staff) await pool.query('UPDATE users SET role = $1 WHERE id = $2', [role, res.body.user.id])
  return { api, user: res.body.user }
}
const need = (extra = {}) => ({ listingFor: 'sale', category: 'residential', city: 'Noida', locality: 'Sector 62 or 63', bedrooms: 2, budget: 80, budgetUnit: 'Lakh', note: 'Near the metro please', ...extra })
const live = async (api, title = 'Metro flat') => {
  const res = await api('POST', '/properties', {
    listingFor: 'sale', category: 'residential', subType: 'Villas', title, pincode: '201301',
    city: 'Noida', locality: 'Sector 62', price: '75', priceUnit: 'Lakh', superArea: '1100', bedrooms: '2',
  })
  assert.equal(res.status, 201, JSON.stringify(res.body))
  await pool.query("UPDATE properties SET status = 'live', published_at = now() WHERE id = $1", [res.body.property.id])
  return res.body.property.id
}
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
  await pool.query('TRUNCATE users, properties, requirements, notifications, admin_actions CASCADE')
  testOutbox.length = 0
})

test('a buyer posts a requirement; listers see it without the buyer\'s contact details', async () => {
  const buyer = await signUp('buyer', 'Meena')
  const agent = await signUp('consultant', 'Kavita')
  const other = await signUp('buyer', 'Arun')

  const bad = await buyer.api('POST', '/requirements', need({ budget: 0 }))
  assert.equal(bad.status, 400)
  const posted = await buyer.api('POST', '/requirements', need())
  assert.equal(posted.status, 201, JSON.stringify(posted.body))
  assert.equal(posted.body.requirement.budgetDisplay, '₹80 Lakh')
  await buyer.api('POST', '/requirements', need({ listingFor: 'rent', category: 'land', city: 'Greater Noida', bedrooms: 3, budget: 25, budgetUnit: 'Thousand' }))

  assert.equal((await client()('GET', '/requirements')).status, 401)
  assert.equal((await other.api('GET', '/requirements')).status, 403) // buyers cannot browse other buyers' requests
  const list = await agent.api('GET', '/requirements')
  assert.equal(list.status, 200)
  assert.equal(list.body.total, 2)
  const first = list.body.requirements.find((r) => r.city === 'Noida')
  assert.deepEqual(
    { buyerName: first.buyerName, bedrooms: first.bedrooms, budget: first.budgetDisplay, answeredAt: first.answeredAt },
    { buyerName: 'Meena', bedrooms: 2, budget: '₹80 Lakh', answeredAt: null },
  )
  const rent = list.body.requirements.find((r) => r.city === 'Greater Noida')
  assert.deepEqual({ budget: rent.budgetDisplay, bedrooms: rent.bedrooms }, { budget: '₹25,000 /month', bedrooms: null }) // no bedrooms for land
  assert.equal(/example\.com|8810000|Kumar/.test(JSON.stringify(list.body)), false)

  assert.equal((await agent.api('GET', '/requirements?city=noida&for=sale')).body.total, 1)
  assert.equal((await agent.api('GET', '/requirements?category=land')).body.total, 1)
  // A lister does not see a request they posted themselves
  await agent.api('POST', '/requirements', need({ city: 'Noida' }))
  assert.equal((await agent.api('GET', '/requirements')).body.total, 2)
})

test('a lister answers once; the buyer gets the message, the phone and the listing', async () => {
  const buyer = await signUp('buyer', 'Meena')
  const agent = await signUp('consultant', 'Kavita')
  const owner = await signUp('owner', 'Ravi')
  const flat = await live(agent.api)
  const notMine = await live(owner.api, 'Someone else')
  const id = (await buyer.api('POST', '/requirements', need())).body.requirement.id

  assert.equal((await buyer.api('POST', `/requirements/${id}/respond`, { message: 'I have one for you' })).status, 403)
  assert.equal((await agent.api('POST', `/requirements/${id}/respond`, { message: 'short' })).status, 400)
  assert.equal((await agent.api('POST', `/requirements/${id}/respond`, { message: 'I have a flat that fits.', propertyId: notMine })).body.error.code, 'bad_property')

  const done = await agent.api('POST', `/requirements/${id}/respond`, { message: 'I have a 2 BHK near the metro for 75 Lakh.', propertyId: flat })
  assert.equal(done.status, 201, JSON.stringify(done.body))
  assert.equal((await agent.api('POST', `/requirements/${id}/respond`, { message: 'Second time, same request.' })).body.error.code, 'already_answered')
  assert.ok((await agent.api('GET', '/requirements')).body.requirements[0].answeredAt)
  await settle()

  const mail = testOutbox.find((m) => m.to === buyer.user.email)
  assert.match(mail.subject, /Kavita Kumar has a property for your requirement/)
  assert.match(mail.text, /Phone: \+91 88\d{8}/)
  assert.match(mail.text, new RegExp(`/property/metro-flat-${flat}`))
  const bell = await buyer.api('GET', '/me/notifications')
  assert.deepEqual({ title: bell.body.notifications[0].title, link: bell.body.notifications[0].link }, { title: 'Kavita Kumar answered your requirement', link: '/account?tab=requirements' })

  const mine = await buyer.api('GET', '/requirements/mine')
  const answer = mine.body.requirements[0].responses[0]
  assert.equal(answer.lister.name, 'Kavita Kumar')
  assert.match(answer.lister.phone, /^\+91 88\d{8}$/)
  assert.equal(answer.lister.profileId, agent.user.id)
  assert.equal(answer.property.path, `/property/metro-flat-${flat}`)

  // A second lister may answer too, without a listing
  assert.equal((await owner.api('POST', `/requirements/${id}/respond`, { message: 'My villa is a little above your budget.' })).status, 201)
  assert.equal((await buyer.api('GET', '/requirements/mine')).body.requirements[0].responses.length, 2)
})

test('closing, the 60-day limit, the 5-request limit and deleting', async () => {
  const buyer = await signUp('buyer', 'Meena')
  const agent = await signUp('consultant', 'Kavita')
  const mod = await signUp('moderator')
  const ids = []
  for (let i = 0; i < 5; i += 1) ids.push((await buyer.api('POST', '/requirements', need({ budget: 50 + i }))).body.requirement.id)
  assert.equal((await buyer.api('POST', '/requirements', need())).body.error.code, 'too_many')

  // Closed: listers no longer see it or answer it; the buyer may open it again
  assert.equal((await buyer.api('POST', `/requirements/${ids[0]}/status`, { status: 'closed' })).body.requirement.status, 'closed')
  assert.equal((await agent.api('GET', '/requirements')).body.total, 4)
  assert.equal((await agent.api('POST', `/requirements/${ids[0]}/respond`, { message: 'Is this still needed?' })).status, 404)
  assert.equal((await buyer.api('POST', '/requirements', need())).status, 201) // a closed one frees a place
  ids.push('x')

  // Older than 60 days: hidden from listers, marked for the buyer
  await pool.query("UPDATE requirements SET created_at = now() - interval '61 days' WHERE id = $1", [ids[1]])
  assert.equal((await agent.api('GET', '/requirements')).body.total, 4)
  assert.equal((await buyer.api('GET', '/requirements/mine')).body.requirements.find((r) => r.id === ids[1]).expired, true)
  assert.equal((await buyer.api('POST', `/requirements/${ids[1]}/status`, { status: 'open' })).body.requirement.expired, false)

  // Only the buyer or staff can remove one
  assert.equal((await agent.api('DELETE', `/requirements/${ids[2]}`)).status, 404)
  assert.equal((await buyer.api('DELETE', `/requirements/${ids[2]}`)).status, 200)
  assert.equal((await mod.api('DELETE', `/requirements/${ids[3]}`)).status, 200)
  assert.equal((await mod.api('GET', '/requirements')).status, 200)
  assert.equal((await mod.api('POST', '/requirements', need())).status, 403)
})

test('listers with a fitting live listing are told about a new request; staff see and remove requests', async () => {
  const fits = await signUp('consultant', 'Kavita')
  await live(fits.api) // 2 BHK, Noida, 75 Lakh, for sale
  const tooDear = await signUp('owner', 'Ravi')
  const dear = await tooDear.api('POST', '/properties', { listingFor: 'sale', category: 'residential', subType: 'Villas', title: 'Big villa', pincode: '201301', city: 'Noida', locality: 'Sector 50', price: '3', priceUnit: 'Crore', superArea: '4000', bedrooms: '4' })
  await pool.query("UPDATE properties SET status = 'live', published_at = now() WHERE id = $1", [dear.body.property.id])
  const noListing = await signUp('builder', 'Anil')
  const buyer = await signUp('buyer', 'Meena')
  const mod = await signUp('moderator')

  const id = (await buyer.api('POST', '/requirements', need())).body.requirement.id // 2+ BHK to buy in Noida, up to 80 Lakh
  await settle()
  const told = testOutbox.filter((m) => m.subject === 'A buyer is looking for a property like yours')
  assert.deepEqual(told.map((m) => m.to), [fits.user.email])
  assert.match(told[0].text, /2\+ BHK flat, house or villa to buy in Sector 62 or 63, Noida, with a budget up to ₹80 Lakh/)
  assert.match(told[0].text, /You have 1 live listing that may fit/)
  assert.equal(/example\.com/.test(told[0].text.replace(fits.user.email, '')), false) // nothing about who the buyer is
  assert.equal((await fits.api('GET', '/me/notifications')).body.notifications[0].link, '/dashboard?tab=requests')

  // The list tells each lister how many of their own listings fit
  assert.equal((await fits.api('GET', '/requirements')).body.requirements[0].myMatches, 1)
  assert.equal((await tooDear.api('GET', '/requirements')).body.requirements[0].myMatches, 0)
  assert.equal((await noListing.api('GET', '/requirements')).body.requirements[0].myMatches, 0)

  // Staff screen: who asked, and how many answers
  await fits.api('POST', `/requirements/${id}/respond`, { message: 'I have a 2 BHK near the metro for 75 Lakh.' })
  assert.equal((await buyer.api('GET', '/admin/requirements')).status, 403)
  const screen = await mod.api('GET', '/admin/requirements')
  assert.equal(screen.body.total, 1)
  assert.deepEqual(
    { state: screen.body.requirements[0].state, answers: screen.body.requirements[0].answers, buyer: screen.body.requirements[0].buyer.name },
    { state: 'open', answers: 1, buyer: 'Meena Kumar' },
  )
  assert.equal((await mod.api('DELETE', `/requirements/${id}`)).status, 200)
  const log = await pool.query("SELECT action, note FROM admin_actions WHERE action = 'requirement.delete'")
  assert.match(log.rows[0].note, /2\+ BHK flat, house or villa to buy/)
})
