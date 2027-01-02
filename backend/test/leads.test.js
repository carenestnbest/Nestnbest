// Integration tests for enquiries, phone number views and reports. Uses TEST_DATABASE_URL.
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
  const api = async (method, path, body) => {
    // A form (with a file) is sent as it is; anything else as JSON
    const form = body instanceof FormData
    const res = await fetch(base + path, {
      method,
      headers: { ...(body && !form ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) },
      body: form ? body : body ? JSON.stringify(body) : undefined,
    })
    const setCookie = res.headers.get('set-cookie')
    if (setCookie) cookie = setCookie.split(';')[0]
    return { status: res.status, body: await res.json() }
  }
  // For answers that are not JSON (a photo)
  api.raw = (path) => fetch(base + path, { headers: cookie ? { Cookie: cookie } : {} })
  return api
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
  await pool.query('TRUNCATE users, properties, property_images, admin_actions, leads, property_reports, contact_messages, newsletter_subscribers CASCADE')
  testOutbox.length = 0
})

test('contacting a listing needs a signed-in user', async () => {
  const id = await post(await signUp('owner'))
  const visitor = client()
  assert.equal((await visitor('POST', `/properties/${id}/enquiries`, { message: 'Is it available?' })).status, 401)
  assert.equal((await visitor('POST', `/properties/${id}/contact`)).status, 401)
  assert.equal((await visitor('GET', `/properties/${id}/contact`)).status, 401)
  assert.equal((await visitor('POST', `/properties/${id}/report`, { reason: 'fake' })).status, 401)
  assert.equal((await leads()).length, 0)
})

test('an enquiry is saved once and the owner is emailed', async () => {
  const owner = await signUp('owner', 'Ravi')
  const id = await post(owner)
  const buyer = await signUp('buyer', 'Meena')

  const first = await buyer.api('POST', `/properties/${id}/enquiries`, { message: 'Is it still available?' })
  assert.equal(first.status, 201)
  assert.ok(first.body.enquiredAt)
  assert.equal(first.body.contact, null) // sending an enquiry does not reveal the owner's number

  let rows = await leads()
  assert.equal(rows.length, 1)
  assert.deepEqual(
    [rows[0].owner_id, rows[0].buyer_id, rows[0].buyer_name, rows[0].message, rows[0].status, rows[0].property_title],
    [owner.user.id, buyer.user.id, 'Meena Kumar', 'Is it still available?', 'new', 'Park view villa'],
  )
  assert.equal(testOutbox.length, 1)
  assert.equal(testOutbox[0].to, owner.user.email)
  assert.match(testOutbox[0].text, /Meena Kumar is interested[\s\S]*Is it still available\?[\s\S]*\+91 96/)
  assert.match(testOutbox[0].text, new RegExp(buyer.user.email))

  // The same message again (double click): nothing new is saved or sent
  const again = await buyer.api('POST', `/properties/${id}/enquiries`, { message: 'Is it still available?' })
  assert.equal(again.status, 200)
  assert.equal(testOutbox.length, 1)

  // A different message replaces the first one and the owner is told
  await buyer.api('POST', `/properties/${id}/enquiries`, { message: 'Can I visit on Sunday?', name: 'Meena S', phone: '98765 43210' })
  rows = await leads()
  assert.equal(rows.length, 1)
  assert.deepEqual([rows[0].message, rows[0].buyer_name, rows[0].buyer_phone], ['Can I visit on Sunday?', 'Meena S', '98765 43210'])
  assert.equal(testOutbox.length, 2)

  const state = await buyer.api('GET', `/properties/${id}/contact`)
  assert.equal(state.body.message, 'Can I visit on Sunday?')

  const mine = await owner.api('GET', '/properties/mine')
  assert.equal(mine.body.properties[0].enquiries, 1)
  assert.equal(mine.body.stats.enquiries, 1)
})

test('enquiry input is checked', async () => {
  const id = await post(await signUp('owner'))
  const { api } = await signUp('buyer')
  assert.equal((await api('POST', `/properties/${id}/enquiries`, {})).status, 400)
  assert.equal((await api('POST', `/properties/${id}/enquiries`, { message: 'hi' })).status, 400)
  assert.equal((await api('POST', `/properties/${id}/enquiries`, { message: 'x'.repeat(1001) })).status, 400)
  assert.equal((await api('POST', `/properties/${id}/enquiries`, { message: 'Is it available?', phone: 'call me' })).status, 400)
  assert.equal((await leads()).length, 0)
})

test('the phone number is shown only after the buyer asks for it', async () => {
  const owner = await signUp('owner', 'Ravi')
  const typed = await post(owner, { contactPhone: '98111 22233', contactName: 'Mr Sharma' })
  const account = await post(owner, { title: 'Second villa' })
  const buyer = await signUp('buyer')

  assert.equal((await buyer.api('GET', `/properties/${typed}/contact`)).body.contact, null)
  const publicPage = await buyer.api('GET', `/properties/${typed}`)
  assert.ok(!JSON.stringify(publicPage.body).includes('98111'))

  const shown = await buyer.api('POST', `/properties/${typed}/contact`, { via: 'phone' })
  assert.deepEqual(shown.body.contact, { name: 'Mr Sharma', phone: '98111 22233', whatsappNumber: '919811122233' })
  assert.deepEqual((await buyer.api('GET', `/properties/${typed}/contact`)).body.contact, shown.body.contact)

  // No number typed on the listing: the owner's account number is used
  const fromAccount = await buyer.api('POST', `/properties/${account}/contact`, { via: 'whatsapp' })
  assert.equal(fromAccount.body.contact.name, 'Ravi')
  assert.equal(fromAccount.body.contact.phone, `+91 ${owner.user.phone}`)
  assert.equal(fromAccount.body.contact.whatsappNumber, `91${owner.user.phone}`)

  const rows = await leads()
  assert.equal(rows.length, 2)
  assert.ok(rows[0].phone_viewed_at && !rows[0].whatsapp_at && !rows[0].enquired_at)
  assert.ok(rows[1].whatsapp_at && !rows[1].phone_viewed_at)
  assert.equal(testOutbox.length, 0)

  // Viewing again, then enquiring, stays one lead
  await buyer.api('POST', `/properties/${typed}/contact`, { via: 'whatsapp' })
  await buyer.api('POST', `/properties/${typed}/enquiries`, { message: 'Please call me back' })
  assert.equal((await leads()).length, 2)
  assert.equal((await owner.api('GET', '/properties/mine')).body.stats.enquiries, 2)
})

test('own, hidden and unknown listings cannot be contacted', async () => {
  const owner = await signUp('owner')
  const id = await post(owner)
  const buyer = await signUp('buyer')

  for (const [method, path, body] of [['POST', 'enquiries', { message: 'Is it available?' }], ['POST', 'contact'], ['POST', 'report', { reason: 'fake' }]]) {
    const own = await owner.api(method, `/properties/${id}/${path}`, body)
    assert.equal(own.status, 400, path)
    assert.equal(own.body.error.code, 'own_listing')
  }
  assert.equal((await owner.api('GET', `/properties/${id}/contact`)).body.own, true)

  await pool.query(`UPDATE properties SET status = 'in_review'`)
  assert.equal((await buyer.api('POST', `/properties/${id}/contact`)).status, 404)
  assert.equal((await buyer.api('POST', `/properties/${id}/enquiries`, { message: 'Is it available?' })).status, 404)
  await pool.query(`UPDATE properties SET status = 'live'`)
  await pool.query(`UPDATE users SET status = 'suspended' WHERE id = $1`, [owner.user.id])
  assert.equal((await buyer.api('POST', `/properties/${id}/contact`)).status, 404)
  assert.equal((await buyer.api('POST', '/properties/not-an-id/contact')).status, 404)
  assert.equal((await leads()).length, 0)
})

test('one account can contact only a few new listings a day', async () => {
  const owner = await signUp('owner')
  const ids = []
  for (let i = 0; i < 4; i++) ids.push(await post(owner, { title: `Villa ${i}` }))
  const buyer = await signUp('buyer')

  assert.equal((await buyer.api('POST', `/properties/${ids[0]}/contact`)).status, 200)
  assert.equal((await buyer.api('POST', `/properties/${ids[1]}/enquiries`, { message: 'Is it available?' })).status, 201)
  assert.equal((await buyer.api('POST', `/properties/${ids[2]}/contact`)).status, 200)
  const over = await buyer.api('POST', `/properties/${ids[3]}/contact`)
  assert.equal(over.status, 429)
  assert.equal(over.body.error.code, 'contact_limit')
  assert.equal((await buyer.api('POST', `/properties/${ids[3]}/enquiries`, { message: 'Is it available?' })).status, 429)
  // Listings already contacted still work
  assert.equal((await buyer.api('POST', `/properties/${ids[0]}/enquiries`, { message: 'Is it available?' })).status, 201)

  // The limit is per day
  await pool.query(`UPDATE leads SET created_at = now() - interval '25 hours'`)
  assert.equal((await buyer.api('POST', `/properties/${ids[3]}/contact`)).status, 200)
})

test('reports are saved once per user and listing', async () => {
  const id = await post(await signUp('owner'))
  const { api } = await signUp('buyer')
  assert.equal((await api('POST', `/properties/${id}/report`, { reason: 'nonsense' })).status, 400)
  assert.equal((await api('POST', `/properties/${id}/report`, { reason: 'fake', details: 'Photos are from another site' })).status, 201)
  assert.equal((await api('POST', `/properties/${id}/report`, { reason: 'sold_or_rented' })).status, 201)
  const { rows } = await pool.query('SELECT reason, details, status FROM property_reports')
  assert.deepEqual(rows, [{ reason: 'sold_or_rented', details: null, status: 'open' }])
})

test('the owner keeps a lead after deleting the listing', async () => {
  const owner = await signUp('owner')
  const id = await post(owner)
  const buyer = await signUp('buyer')
  await buyer.api('POST', `/properties/${id}/enquiries`, { message: 'Is it available?' })
  assert.equal((await owner.api('DELETE', `/properties/${id}`)).status, 200)
  const rows = await leads()
  assert.deepEqual([rows.length, rows[0].property_id, rows[0].property_title], [1, null, 'Park view villa'])
})

test('the owner sees leads in an inbox and follows them up', async () => {
  const owner = await signUp('owner')
  const other = await signUp('owner')
  const a = await post(owner, { title: 'Villa A' })
  const b = await post(owner, { title: 'Villa B' })
  await post(other, { title: 'Not mine' })
  const meena = await signUp('buyer', 'Meena')
  const arun = await signUp('buyer', 'Arun')

  await meena.api('POST', `/properties/${a}/enquiries`, { message: 'Is it still available?' })
  await arun.api('POST', `/properties/${b}/contact`, { via: 'whatsapp' })
  await pool.query(`UPDATE leads SET updated_at = now() - interval '1 hour' WHERE buyer_id = $1`, [meena.user.id])

  assert.equal((await client()('GET', '/leads')).status, 401)
  assert.equal((await other.api('GET', '/leads')).body.total, 0)

  const inbox = await owner.api('GET', '/leads')
  assert.equal(inbox.body.total, 2)
  assert.deepEqual(inbox.body.counts, { new: 2, contacted: 0, visit_planned: 0, closed: 0, lost: 0, all: 2 })
  const [first, second] = inbox.body.leads
  assert.deepEqual([first.buyer.name, first.propertyTitle, first.message, Boolean(first.whatsappAt)], ['Arun Kumar', 'Villa B', null, true])
  assert.deepEqual([second.buyer.name, second.buyer.email, second.message], ['Meena Kumar', meena.user.email, 'Is it still available?'])
  assert.equal(second.property.category, 'residential')
  assert.ok(!JSON.stringify(inbox.body).includes('password'))

  // Follow-up: status and notes
  const changed = await owner.api('PATCH', `/leads/${second.id}`, { status: 'visit_planned', notes: 'Visit on Sunday 11 am' })
  assert.deepEqual([changed.body.lead.status, changed.body.lead.notes], ['visit_planned', 'Visit on Sunday 11 am'])
  const notesOnly = await owner.api('PATCH', `/leads/${second.id}`, { notes: '' })
  assert.deepEqual([notesOnly.body.lead.status, notesOnly.body.lead.notes], ['visit_planned', ''])
  assert.equal((await owner.api('GET', '/leads?status=visit_planned')).body.leads.length, 1)
  assert.equal((await owner.api('GET', '/leads?status=new')).body.total, 1)

  // Guard rails
  assert.equal((await owner.api('PATCH', `/leads/${second.id}`, { status: 'won' })).status, 400)
  assert.equal((await owner.api('PATCH', `/leads/${second.id}`, {})).status, 400)
  assert.equal((await other.api('PATCH', `/leads/${second.id}`, { status: 'lost' })).status, 404)
  assert.equal((await meena.api('PATCH', `/leads/${second.id}`, { status: 'lost' })).status, 404)
  assert.equal((await owner.api('PATCH', '/leads/not-an-id', { status: 'lost' })).status, 404)

  // A buyer who writes again comes back to the top, and the owner's follow-up is kept
  await meena.api('POST', `/properties/${a}/enquiries`, { message: 'Can we make it Saturday?' })
  const after = (await owner.api('GET', '/leads')).body.leads[0]
  assert.deepEqual([after.buyer.name, after.message, after.status], ['Meena Kumar', 'Can we make it Saturday?', 'visit_planned'])

  // A deleted listing leaves the lead in the inbox
  await owner.api('DELETE', `/properties/${a}`)
  const kept = (await owner.api('GET', '/leads')).body.leads.find((l) => l.buyer.name === 'Meena Kumar')
  assert.deepEqual([kept.property, kept.propertyTitle], [null, 'Villa A'])
})

test('contact page, job applications and newsletter are saved for the team', async () => {
  const visitor = client()
  const message = { subject: 'Buy a Property', name: 'Asha Rao', email: 'Asha@Example.com', phone: '98765 43210', message: 'Please call me about flats in Sector 150.' }
  assert.equal((await visitor('POST', '/contact', message)).status, 201)
  assert.equal((await visitor('POST', '/contact', { ...message, kind: 'job', subject: 'Sales Manager', phone: '' })).status, 201)
  assert.equal((await visitor('POST', '/contact', { ...message, email: 'nope' })).status, 400)
  assert.equal((await visitor('POST', '/contact', { ...message, message: 'hi' })).status, 400)
  assert.equal((await visitor('POST', '/contact', { ...message, kind: 'spam' })).status, 400)

  assert.equal((await visitor('POST', '/newsletter', { email: 'Asha@Example.com' })).status, 201)
  assert.equal((await visitor('POST', '/newsletter', { email: 'asha@example.com' })).status, 201)
  assert.equal((await visitor('POST', '/newsletter', { email: 'nope' })).status, 400)
  assert.deepEqual((await pool.query('SELECT email FROM newsletter_subscribers')).rows, [{ email: 'asha@example.com' }])

  // Only the team can read them
  const buyer = await signUp('buyer')
  assert.equal((await visitor('GET', '/admin/messages')).status, 401)
  assert.equal((await buyer.api('GET', '/admin/messages')).status, 403)
  await pool.query(`UPDATE users SET role = 'moderator' WHERE id = $1`, [buyer.user.id])

  const list = await buyer.api('GET', '/admin/messages')
  assert.equal(list.body.total, 2)
  assert.deepEqual(list.body.messages.map((m) => [m.kind, m.subject, m.email, m.phone]).sort(), [['contact', 'Buy a Property', 'asha@example.com', '98765 43210'], ['job', 'Sales Manager', 'asha@example.com', null]])
  const stats = await buyer.api('GET', '/admin/stats')
  assert.deepEqual(stats.body.messages, { new: 2, subscribers: 1 })

  const id = list.body.messages[0].id
  assert.equal((await buyer.api('POST', `/admin/messages/${id}/status`, { status: 'handled' })).body.message.status, 'handled')
  assert.equal((await buyer.api('GET', '/admin/messages')).body.total, 1)
  assert.equal((await buyer.api('GET', '/admin/messages?status=all')).body.total, 2)
  assert.equal((await buyer.api('POST', '/admin/messages/not-an-id/status', { status: 'handled' })).status, 404)
})

test('a lister can block a person: nothing new from them arrives, until unblocked', async () => {
  const owner = await signUp('owner')
  const first = await post(owner, { title: 'Lake villa' })
  const second = await post(owner, { title: 'Park villa' })
  const pest = await signUp('buyer', 'Pest')
  const other = await signUp('buyer', 'Meena')
  assert.equal((await pest.api('POST', `/properties/${first}/enquiries`, { message: 'Call me now call me now' })).status, 201)

  const lead = (await owner.api('GET', '/leads')).body.leads[0]
  assert.equal(lead.blocked, false)
  // Only the lister who received the lead can block from it
  assert.equal((await other.api('POST', `/leads/${lead.id}/block`)).status, 404)
  const blocked = await owner.api('POST', `/leads/${lead.id}/block`)
  assert.equal(blocked.status, 200)
  assert.equal(blocked.body.lead.blocked, true)
  assert.equal((await owner.api('GET', '/leads')).body.leads[0].blocked, true)

  // Every way of getting in touch is refused, on all of this lister's listings; looking still works
  for (const [path, body] of [
    [`/properties/${second}/enquiries`, { message: 'Is it still available?' }],
    [`/properties/${first}/enquiries`, { message: 'Again and again and again' }],
    [`/properties/${second}/contact`, { via: 'phone' }],
  ]) {
    const res = await pest.api('POST', path, body)
    assert.equal(res.status, 403, path)
    assert.equal(res.body.error.code, 'blocked')
  }
  assert.equal((await pest.api('GET', `/properties/${second}/contact`)).status, 200)
  assert.equal((await pest.api('GET', `/properties/${second}`)).status, 200)
  assert.equal((await owner.api('GET', '/leads')).body.leads.length, 1)
  // Other people, and this person with other listers, are not affected
  assert.equal((await other.api('POST', `/properties/${second}/enquiries`, { message: 'Is it still available?' })).status, 201)
  const owner2 = await signUp('owner')
  const elsewhere = await post(owner2, { title: 'Other villa' })
  assert.equal((await pest.api('POST', `/properties/${elsewhere}/enquiries`, { message: 'Is it still available?' })).status, 201)

  // Unblocked: contact works again
  const lifted = await owner.api('DELETE', `/leads/${lead.id}/block`)
  assert.equal(lifted.body.lead.blocked, false)
  assert.equal((await pest.api('POST', `/properties/${second}/enquiries`, { message: 'Is it still available?' })).status, 201)
})

test('response time: counted from the first time a lead leaves New, and shown once there is enough to go by', async () => {
  const { responseWords } = await import('../src/services/responseTime.js')
  assert.deepEqual([30, 200, 1000, 2000, 6000].map(responseWords), ['within an hour', 'within a few hours', 'within a day', 'within 2 days', 'in about 4 days'])

  // A consultant, because only builders and consultants have a public page
  const owner = await signUp('consultant', 'Ravi')
  const id = await post(owner)
  const buyers = [await signUp('buyer', 'Asha'), await signUp('buyer', 'Bina'), await signUp('buyer', 'Chand'), await signUp('buyer', 'Dev')]
  for (const buyer of buyers) assert.equal((await buyer.api('POST', `/properties/${id}/enquiries`, { message: 'Is it still available?' })).status, 201)
  // The enquiries came in three hours ago
  await pool.query(`UPDATE leads SET created_at = now() - interval '3 hours'`)

  let inbox = (await owner.api('GET', '/leads')).body
  assert.deepEqual([inbox.response.answered, inbox.response.waiting, inbox.response.words], [0, 4, null])

  // A note alone is not an answer; marking it contacted is
  const [first, second, third] = inbox.leads
  await owner.api('PATCH', `/leads/${first.id}`, { notes: 'Call after 6 pm' })
  assert.equal((await leads()).filter((l) => l.first_response_at).length, 0)
  await owner.api('PATCH', `/leads/${first.id}`, { status: 'contacted' })
  await owner.api('PATCH', `/leads/${second.id}`, { status: 'lost' })
  inbox = (await owner.api('GET', '/leads')).body
  assert.deepEqual([inbox.response.answered, inbox.response.waiting, inbox.response.words], [2, 2, 'within a few hours'])

  // The first answer is kept when the status changes again
  const answeredAt = (await leads()).find((l) => l.id === first.id).first_response_at
  await owner.api('PATCH', `/leads/${first.id}`, { status: 'closed' })
  assert.deepEqual((await leads()).find((l) => l.id === first.id).first_response_at, answeredAt)

  // Buyers see it on the lister's page only after three answered leads
  const page = async () => (await (await fetch(`${base}/listers/${owner.user.id}`)).json()).lister.answers
  assert.equal(await page(), null)
  await owner.api('PATCH', `/leads/${third.id}`, { status: 'contacted' })
  assert.equal(await page(), 'within a few hours')
})

test('messages: the buyer and the lister write to each other about a lead, and nobody else can read', async () => {
  const owner = await signUp('owner', 'Ravi')
  const id = await post(owner)
  const buyer = await signUp('buyer', 'Meena')
  const stranger = await signUp('buyer', 'Other')
  await buyer.api('POST', `/properties/${id}/enquiries`, { message: 'Is it still available?' })
  const lead = (await owner.api('GET', '/leads')).body.leads[0]
  assert.equal(lead.unreadMessages, 0)
  testOutbox.length = 0
  const chat = `/chats/${lead.id}`

  // Only the two people of the lead
  assert.equal((await stranger.api('GET', chat)).status, 404)
  assert.equal((await stranger.api('POST', chat, { body: 'Hello' })).status, 404)
  assert.equal((await owner.api('GET', '/chats/not-a-lead')).status, 404)
  assert.equal((await buyer.api('POST', chat, { body: '   ' })).status, 400)

  // The buyer writes twice: the lister is emailed once, and sees two unread
  assert.equal((await buyer.api('POST', chat, { body: 'Can I visit on Sunday?' })).status, 201)
  await buyer.api('POST', chat, { body: 'Around 11 am.' })
  assert.equal(testOutbox.length, 1)
  assert.equal(testOutbox[0].to, owner.user.email)
  assert.match(testOutbox[0].text, /Meena Kumar wrote to you[\s\S]*Can I visit on Sunday\?/)
  assert.equal((await owner.api('GET', '/leads')).body.leads[0].unreadMessages, 2)

  // The lister opens it (now read) and answers: the lead leaves New and the answer is timed
  const opened = (await owner.api('GET', chat)).body
  assert.deepEqual([opened.side, opened.with, opened.closed], ['lister', 'Meena Kumar', null])
  assert.deepEqual(opened.messages.map((m) => [m.mine, m.body]), [[false, 'Can I visit on Sunday?'], [false, 'Around 11 am.']])
  assert.equal((await owner.api('GET', '/leads')).body.leads[0].unreadMessages, 0)
  await owner.api('POST', chat, { body: 'Yes, Sunday 11 am is fine.' })
  const row = (await leads())[0]
  assert.equal(row.status, 'contacted')
  assert.notEqual(row.first_response_at, null)
  assert.equal(testOutbox.length, 2)
  assert.equal(testOutbox[1].to, buyer.user.email)

  // The buyer sees it in their enquiries and in the conversation, without the lister's surname in full
  assert.equal((await buyer.api('GET', '/me/enquiries')).body.enquiries[0].unreadMessages, 1)
  const mine = (await buyer.api('GET', chat)).body
  assert.deepEqual([mine.side, mine.with], ['buyer', 'Ravi K.'])
  assert.deepEqual(mine.messages.map((m) => m.mine), [true, true, false])
  assert.equal(mine.messages[0].read, true)

  // Blocked by the lister: the buyer can read but not write
  await owner.api('POST', `/leads/${lead.id}/block`)
  assert.equal((await buyer.api('POST', chat, { body: 'Hello again' })).status, 403)
  assert.match((await buyer.api('GET', chat)).body.closed, /not taking messages/)
  // People can switch these emails off like the others
  assert.equal((await buyer.api('PUT', '/me/notification-settings', { off: ['messages.email'] })).status < 300, true)
})

test('team: a consultant adds people and gives leads to them', async () => {
  const boss = await signUp('consultant', 'Ravi')
  const other = await signUp('consultant', 'Other')
  const owner = await signUp('owner', 'Solo')
  const id = await post(boss)
  const buyers = [await signUp('buyer', 'Asha'), await signUp('buyer', 'Bina'), await signUp('buyer', 'Chand')]
  for (const buyer of buyers) await buyer.api('POST', `/properties/${id}/enquiries`, { message: 'Is it still available?' })

  // Builders and consultants only; a name and a real phone number
  assert.equal((await owner.api('GET', '/team')).status, 403)
  assert.equal((await boss.api('POST', '/team', { name: 'A', phone: '98' })).status, 400)
  const team = (await boss.api('POST', '/team', { name: 'Kiran Mehta', phone: '98765 43210' })).body.members
  const kiran = team[0]
  assert.deepEqual([kiran.name, kiran.phone, kiran.openLeads], ['Kiran Mehta', '98765 43210', 0])
  const outsider = (await other.api('POST', '/team', { name: 'Not Mine', phone: '9876500000' })).body.members[0]

  // Give two leads to Kiran; someone else's team member is refused; another lister's lead is not found
  const leadsNow = (await boss.api('GET', '/leads')).body.leads
  assert.equal(leadsNow[0].assignedTo, null)
  const given = await boss.api('PATCH', `/leads/${leadsNow[0].id}`, { assignedTo: kiran.id })
  assert.deepEqual(given.body.lead.assignedTo, { id: kiran.id, name: 'Kiran Mehta', phone: '98765 43210' })
  await boss.api('PATCH', `/leads/${leadsNow[1].id}`, { assignedTo: kiran.id })
  assert.equal((await boss.api('PATCH', `/leads/${leadsNow[2].id}`, { assignedTo: outsider.id })).status, 400)
  assert.equal((await other.api('PATCH', `/leads/${leadsNow[0].id}`, { assignedTo: outsider.id })).status, 404)
  // Changing the status keeps who has the lead
  assert.equal((await boss.api('PATCH', `/leads/${leadsNow[0].id}`, { status: 'closed' })).body.lead.assignedTo.name, 'Kiran Mehta')

  // The list by person, the leads given to nobody, and the open count (the closed one is not open)
  const kirans = (await boss.api('GET', `/leads?member=${kiran.id}`)).body
  assert.deepEqual([kirans.leads.length, kirans.counts.all, kirans.counts.closed], [2, 2, 1])
  assert.equal((await boss.api('GET', '/leads?member=none')).body.leads.length, 1)
  assert.equal((await boss.api('GET', '/team')).body.members[0].openLeads, 1)

  // Taking a lead back, and removing the person: their leads stay, given to nobody
  assert.equal((await boss.api('PATCH', `/leads/${leadsNow[1].id}`, { assignedTo: null })).body.lead.assignedTo, null)
  assert.equal((await other.api('DELETE', `/team/${kiran.id}`)).status, 404)
  assert.deepEqual((await boss.api('DELETE', `/team/${kiran.id}`)).body.members, [])
  assert.equal((await boss.api('GET', '/leads')).body.leads.every((l) => l.assignedTo === null), true)
  assert.equal((await boss.api('GET', '/leads')).body.leads.length, 3)
})

test('messages: a photo is private to the two people, and a buyer can block a lister', async () => {
  const { default: sharp } = await import('sharp')
  const picture = await sharp({ create: { width: 800, height: 600, channels: 3, background: '#7a8' } }).jpeg().toBuffer()
  const photoForm = (bytes, words) => {
    const form = new FormData()
    if (words) form.append('body', words)
    form.append('photo', new Blob([bytes]), 'room.jpg')
    return form
  }
  const owner = await signUp('owner', 'Ravi')
  const id = await post(owner)
  const buyer = await signUp('buyer', 'Meena')
  const stranger = await signUp('buyer', 'Other')
  await buyer.api('POST', `/properties/${id}/enquiries`, { message: 'Is it still available?' })
  const lead = (await owner.api('GET', '/leads')).body.leads[0]
  const chat = `/chats/${lead.id}`
  testOutbox.length = 0

  // A photo with words, a photo alone, and a file that is not a photo
  const sent = await owner.api('POST', chat, photoForm(picture, 'The living room'))
  assert.equal(sent.status, 201)
  const first = sent.body.messages[0]
  assert.equal(first.body, 'The living room')
  assert.match(first.photo, new RegExp(`^/chats/${lead.id}/photos/[0-9a-f]{32}\\.jpg$`))
  const alone = await owner.api('POST', chat, photoForm(picture))
  assert.deepEqual([alone.body.messages[1].body, Boolean(alone.body.messages[1].photo)], ['', true])
  assert.equal((await owner.api('POST', chat, photoForm(Buffer.from('not a picture at all')))).status, 400)
  assert.equal((await owner.api('POST', chat, {})).status, 400)
  // The email says a photo was sent, and carries no picture
  assert.match(testOutbox[0].text, /The living room/)

  // Both people can open the photo; nobody else can, signed in or not; a made-up name finds nothing
  const forBuyer = await buyer.api.raw(first.photo)
  assert.equal(forBuyer.status, 200)
  assert.equal(forBuyer.headers.get('content-type'), 'image/jpeg')
  assert.equal((await forBuyer.arrayBuffer()).byteLength > 500, true)
  assert.equal((await owner.api.raw(first.photo)).status, 200)
  assert.equal((await stranger.api.raw(first.photo)).status, 404)
  assert.equal((await fetch(base + first.photo)).status, 401)
  assert.equal((await buyer.api.raw(`${chat}/photos/${'a'.repeat(32)}.jpg`)).status, 404)
  assert.equal((await buyer.api.raw(`${chat}/photos/..%2F..%2Fsecret.jpg`)).status, 404)

  // The buyer blocks the lister: the lister can read but not write; the buyer can undo it
  assert.deepEqual([(await buyer.api('GET', chat)).body.canBlock, (await owner.api('GET', chat)).body.canBlock], [true, false])
  assert.equal((await owner.api('POST', `${chat}/block`)).status, 400)
  assert.equal((await buyer.api('POST', `${chat}/block`)).body.iBlocked, true)
  const refused = await owner.api('POST', chat, { body: 'Are you still interested?' })
  assert.equal(refused.status, 403)
  assert.match(refused.body.error.message, /not taking messages/)
  assert.match((await buyer.api('GET', chat)).body.closed, /You have blocked this lister/)
  assert.equal((await owner.api('GET', chat)).body.messages.length, 2)
  assert.equal((await buyer.api('DELETE', `${chat}/block`)).body.iBlocked, false)
  assert.equal((await owner.api('POST', chat, { body: 'Are you still interested?' })).status, 201)

  // When one of the two deletes their account, the photo files of the conversation go with it
  const { chatPhotoPath } = await import('../src/services/storage.js')
  const { existsSync } = await import('node:fs')
  const onDisk = chatPhotoPath(lead.id, first.photo.split('/').pop())
  assert.equal(existsSync(onDisk), true)
  assert.equal((await buyer.api('POST', '/me/delete', { password: 'correct-horse-9' })).status, 200)
  assert.equal(existsSync(onDisk), false)
  assert.equal((await owner.api.raw(first.photo)).status, 404)
  assert.equal((await owner.api('GET', '/leads')).body.leads.length, 0)
})

test('a buyer asks for a call back, and the lister marks it as called', async () => {
  const owner = await signUp('owner', 'Ravi')
  const id = await post(owner)
  const buyer = await signUp('buyer', 'Meena')
  const visitor = client()

  assert.equal((await visitor('POST', `/properties/${id}/callback`, { time: 'evening' })).status, 401)
  assert.equal((await owner.api('POST', `/properties/${id}/callback`, { time: 'evening' })).status, 400) // own listing
  assert.equal((await buyer.api('POST', `/properties/${id}/callback`, { time: 'midnight' })).status, 400)
  assert.equal((await buyer.api('POST', `/properties/${id}/callback`, { time: 'evening', phone: 'abc' })).status, 400)
  assert.equal((await leads()).length, 0)

  // The account's own phone is used when none is typed
  const first = await buyer.api('POST', `/properties/${id}/callback`, { time: 'evening' })
  assert.equal(first.status, 201, JSON.stringify(first.body))
  assert.deepEqual([first.body.callback.time, first.body.callback.timeLabel, first.body.callback.doneAt], ['evening', 'Evening (4 pm to 8 pm)', null])
  assert.equal(first.body.contact, null) // asking for a call does not reveal the lister's number
  let rows = await leads()
  assert.equal(rows.length, 1)
  assert.match(rows[0].buyer_phone, /^\+91 96/)
  assert.equal(testOutbox.length, 1)
  assert.equal(testOutbox[0].to, owner.user.email)
  assert.match(testOutbox[0].subject, /Please call Meena Kumar back/)
  assert.match(testOutbox[0].text, /Phone: \+91 96[\s\S]*Best time to call: Evening \(4 pm to 8 pm\)/)

  // The same request again (double click) sends nothing; a changed one does
  assert.equal((await buyer.api('POST', `/properties/${id}/callback`, { time: 'evening' })).status, 200)
  assert.equal(testOutbox.length, 1)
  await buyer.api('POST', `/properties/${id}/callback`, { time: 'morning', phone: '98765 43210' })
  assert.equal(testOutbox.length, 2)
  rows = await leads()
  assert.deepEqual([rows.length, rows[0].buyer_phone, rows[0].callback_time], [1, '98765 43210', 'morning'])
  assert.equal((await buyer.api('GET', `/properties/${id}/contact`)).body.callback.time, 'morning')

  // The lister sees it on the lead, and marking it as called moves a new lead to "Contacted"
  let lead = (await owner.api('GET', '/leads')).body.leads[0]
  assert.deepEqual([lead.status, lead.callback.time, lead.callback.doneAt], ['new', 'morning', null])
  assert.equal((await buyer.api('PATCH', `/leads/${lead.id}`, { callbackDone: true })).status, 404) // not the buyer's to change
  lead = (await owner.api('PATCH', `/leads/${lead.id}`, { callbackDone: true })).body.lead
  assert.equal(lead.status, 'contacted')
  assert.ok(lead.callback.doneAt)
  assert.ok((await leads())[0].first_response_at)
  lead = (await owner.api('PATCH', `/leads/${lead.id}`, { callbackDone: false })).body.lead
  assert.deepEqual([lead.status, lead.callback.doneAt], ['contacted', null])
  await owner.api('PATCH', `/leads/${lead.id}`, { callbackDone: true })

  // Asking again later opens a new request and tells the lister
  const again = await buyer.api('POST', `/properties/${id}/callback`, { time: 'morning', phone: '98765 43210' })
  assert.equal(again.body.callback.doneAt, null)
  assert.equal(testOutbox.length, 3)

  // A lead without a call back request is not changed by "called"
  const other = await signUp('buyer', 'Arun')
  await other.api('POST', `/properties/${id}/enquiries`, { message: 'Is it still available?' })
  const plain = (await owner.api('GET', '/leads')).body.leads.find((l) => l.buyer.name === 'Arun Kumar')
  const same = (await owner.api('PATCH', `/leads/${plain.id}`, { callbackDone: true })).body.lead
  assert.deepEqual([same.status, same.callback], ['new', null])
})

test('a lister sets a follow-up day on a lead and is reminded once, that day', async () => {
  const { sendFollowUpReminders } = await import('../src/services/reminders.js')
  const day = (plus) => new Date(Date.now() + 5.5 * 3600_000 + plus * 86_400_000).toISOString().slice(0, 10)
  const owner = await signUp('owner', 'Ravi')
  const id = await post(owner)
  const second = await post(owner, { title: 'Second home' })
  const meena = await signUp('buyer', 'Meena')
  const arun = await signUp('buyer', 'Arun')
  await meena.api('POST', `/properties/${id}/enquiries`, { message: 'Is it still available?' })
  await arun.api('POST', `/properties/${second}/enquiries`, { message: 'Can I visit on Sunday?' })
  let list = (await owner.api('GET', '/leads')).body
  const [a, m] = [list.leads.find((l) => l.buyer.name === 'Arun Kumar'), list.leads.find((l) => l.buyer.name === 'Meena Kumar')]
  assert.deepEqual([m.followUpOn, m.followUpDue, list.dueCount], [null, false, 0])

  // Only a real day, from today up to a year ahead, and only on my own leads
  for (const bad of [day(-1), day(400), '2027-02-31', 'tomorrow', '']) {
    assert.equal((await owner.api('PATCH', `/leads/${m.id}`, { followUpOn: bad })).status, 400, bad)
  }
  assert.equal((await meena.api('PATCH', `/leads/${m.id}`, { followUpOn: day(1) })).status, 404)

  let lead = (await owner.api('PATCH', `/leads/${m.id}`, { followUpOn: day(2) })).body.lead
  assert.deepEqual([lead.followUpOn, lead.followUpDue], [day(2), false])
  lead = (await owner.api('PATCH', `/leads/${a.id}`, { followUpOn: day(0) })).body.lead
  assert.deepEqual([lead.followUpOn, lead.followUpDue], [day(0), true])

  list = (await owner.api('GET', '/leads?due=1')).body
  assert.deepEqual([list.dueCount, list.total, list.leads.map((l) => l.buyer.name)], [1, 1, ['Arun Kumar']])
  assert.equal((await owner.api('GET', '/leads')).body.total, 2)

  // The reminder: one email for today's lead, and never a second one for the same day
  testOutbox.length = 0
  assert.equal(await sendFollowUpReminders(), 1)
  assert.equal(testOutbox.length, 1)
  assert.equal(testOutbox[0].to, owner.user.email)
  assert.equal(testOutbox[0].subject, 'Follow up today: 1 lead')
  assert.match(testOutbox[0].text, /- Arun Kumar, \+91 96\d+, about "Second home"/)
  assert.doesNotMatch(testOutbox[0].text, /Meena/)
  assert.equal(await sendFollowUpReminders(), 0)
  assert.equal(testOutbox.length, 1)

  // When Meena's day comes (and Arun's is moved to the same day) both are in one email
  await owner.api('PATCH', `/leads/${a.id}`, { followUpOn: day(2) })
  await pool.query(`UPDATE leads SET follow_up_on = follow_up_on - 2 WHERE follow_up_on IS NOT NULL`)
  assert.equal(await sendFollowUpReminders(), 2)
  assert.equal(testOutbox.length, 2)
  assert.equal(testOutbox[1].subject, 'Follow up today: 2 leads')
  assert.match(testOutbox[1].text, /Arun Kumar[\s\S]*Meena Kumar|Meena Kumar[\s\S]*Arun Kumar/)

  // A lead that was closed is not reminded about and is not "due"; clearing the day removes it
  await owner.api('PATCH', `/leads/${a.id}`, { status: 'lost' })
  await pool.query(`UPDATE leads SET follow_up_reminded_for = NULL`)
  assert.equal(await sendFollowUpReminders(), 1)
  assert.equal((await owner.api('GET', '/leads?due=1')).body.dueCount, 1)
  lead = (await owner.api('PATCH', `/leads/${m.id}`, { followUpOn: null })).body.lead
  assert.deepEqual([lead.followUpOn, lead.followUpDue], [null, false])
  assert.equal((await owner.api('GET', '/leads?due=1')).body.total, 0)
})
