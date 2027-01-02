// Integration tests for the buyer account: shortlist, enquiries sent, recently viewed, profile. Uses TEST_DATABASE_URL.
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
  await pool.query('TRUNCATE users, properties, property_images, admin_actions, leads, property_reports, contact_messages, newsletter_subscribers, shortlists, recent_views CASCADE')
  testOutbox.length = 0
})

test('the account needs a signed-in user', async () => {
  const visitor = client()
  for (const path of ['/me/shortlist', '/me/shortlist/ids', '/me/enquiries', '/me/recent']) {
    assert.equal((await visitor('GET', path)).status, 401, path)
  }
})

test('a buyer saves and removes listings', async () => {
  const owner = await signUp('owner')
  const first = await post(owner, { title: 'Lake villa' })
  const second = await post(owner, { title: 'Park villa' })
  const buyer = await signUp('buyer')
  const other = await signUp('buyer')

  assert.equal((await buyer.api('PUT', `/me/shortlist/${first}`)).status, 200)
  assert.equal((await buyer.api('PUT', `/me/shortlist/${first}`)).status, 200) // saving twice is fine
  assert.equal((await buyer.api('PUT', `/me/shortlist/${second}`)).status, 200)
  assert.deepEqual((await buyer.api('GET', '/me/shortlist/ids')).body.ids.sort(), [first, second].sort())
  assert.deepEqual((await other.api('GET', '/me/shortlist/ids')).body.ids, []) // each person has their own list

  let list = (await buyer.api('GET', '/me/shortlist')).body.properties
  assert.deepEqual(list.map((p) => p.title), ['Park villa', 'Lake villa']) // newest first
  assert.equal(list[0].available, true)
  assert.equal(JSON.stringify(list).includes('contactPhone'), false)

  // A listing that is no longer live stays in the list, marked unavailable
  await pool.query(`UPDATE properties SET status = 'sold' WHERE id = $1`, [second])
  list = (await buyer.api('GET', '/me/shortlist')).body.properties
  assert.equal(list.find((p) => p.id === second).available, false)

  assert.equal((await buyer.api('DELETE', `/me/shortlist/${second}`)).status, 200)
  assert.deepEqual((await buyer.api('GET', '/me/shortlist/ids')).body.ids, [first])

  // A deleted listing leaves the list by itself
  await owner.api('DELETE', `/properties/${first}`)
  assert.deepEqual((await buyer.api('GET', '/me/shortlist')).body.properties, [])
})

test('only live listings can be saved', async () => {
  const owner = await signUp('owner')
  const id = await post(owner)
  await pool.query(`UPDATE properties SET status = 'in_review' WHERE id = $1`, [id])
  const buyer = await signUp('buyer')
  assert.equal((await buyer.api('PUT', `/me/shortlist/${id}`)).status, 404)
  assert.equal((await buyer.api('PUT', '/me/shortlist/not-an-id')).status, 404)
  assert.equal((await buyer.api('PUT', '/me/shortlist/00000000-0000-4000-8000-000000000000')).status, 404)
})

test('a buyer sees the enquiries they sent, without the owner\'s notes', async () => {
  const owner = await signUp('owner')
  const first = await post(owner, { title: 'Lake villa' })
  const second = await post(owner, { title: 'Park villa' })
  const buyer = await signUp('buyer', 'Meena')
  await buyer.api('POST', `/properties/${first}/enquiries`, { message: 'Is it still available?' })
  await buyer.api('POST', `/properties/${second}/contact`, { via: 'phone' })
  const lead = (await owner.api('GET', '/leads')).body.leads.find((l) => l.message)
  await owner.api('PATCH', `/leads/${lead.id}`, { status: 'lost', notes: 'Budget too low' })

  let res = await buyer.api('GET', '/me/enquiries')
  assert.equal(res.status, 200)
  assert.equal(res.body.enquiries.length, 2)
  const sent = res.body.enquiries.find((e) => e.propertyTitle === 'Lake villa')
  assert.equal(sent.message, 'Is it still available?')
  assert.ok(sent.enquiredAt)
  assert.equal(sent.property.id, first)
  assert.ok(res.body.enquiries.find((e) => e.propertyTitle === 'Park villa').phoneViewedAt)
  assert.equal(JSON.stringify(res.body).includes('Budget too low'), false)
  assert.equal(JSON.stringify(res.body).includes('"status"'), false)

  // Another buyer sees none of it
  assert.deepEqual((await (await signUp('buyer')).api('GET', '/me/enquiries')).body.enquiries, [])

  // After the listing is deleted the enquiry remains, by title only
  await owner.api('DELETE', `/properties/${first}`)
  res = await buyer.api('GET', '/me/enquiries')
  const gone = res.body.enquiries.find((e) => e.propertyTitle === 'Lake villa')
  assert.equal(gone.available, false)
  assert.equal(gone.property, null)
})

test('opened listings appear under recently viewed', async () => {
  const owner = await signUp('owner')
  const first = await post(owner, { title: 'Lake villa' })
  const second = await post(owner, { title: 'Park villa' })
  const buyer = await signUp('buyer')
  await buyer.api('GET', `/properties/${first}`)
  await buyer.api('GET', `/properties/${second}`)
  await buyer.api('GET', `/properties/${first}`) // opened again: moves to the front, not listed twice
  let recent = (await buyer.api('GET', '/me/recent')).body.properties
  assert.deepEqual(recent.map((p) => p.title), ['Lake villa', 'Park villa'])

  // The owner opening their own listing is not history
  await owner.api('GET', `/properties/${first}`)
  assert.deepEqual((await owner.api('GET', '/me/recent')).body.properties, [])

  // Listings that stop being live drop out
  await pool.query(`UPDATE properties SET status = 'sold' WHERE id = $1`, [first])
  recent = (await buyer.api('GET', '/me/recent')).body.properties
  assert.deepEqual(recent.map((p) => p.title), ['Park villa'])

  assert.equal((await buyer.api('DELETE', '/me/recent')).status, 200)
  assert.deepEqual((await buyer.api('GET', '/me/recent')).body.properties, [])
})

test('a person changes their name but not their role or email', async () => {
  const buyer = await signUp('buyer')
  const res = await buyer.api('PATCH', '/me/profile', { firstName: ' Asha ', lastName: 'Rao', role: 'admin', email: 'x@example.com' })
  assert.equal(res.status, 200)
  assert.equal(res.body.user.name, 'Asha Rao')
  assert.equal(res.body.user.role, 'buyer')
  assert.equal(res.body.user.email, buyer.user.email)
  assert.equal((await buyer.api('GET', '/auth/me')).body.user.firstName, 'Asha')
  assert.equal((await buyer.api('PATCH', '/me/profile', { firstName: '', lastName: 'Rao' })).status, 400)
})

test('changing the password needs the current one', async () => {
  const buyer = await signUp('buyer')
  assert.equal((await buyer.api('POST', '/me/password', { currentPassword: 'wrong-guess', newPassword: 'brand-new-pass-7' })).status, 400)
  assert.equal((await buyer.api('POST', '/me/password', { currentPassword: 'correct-horse-9', newPassword: 'short' })).status, 400)
  assert.equal((await buyer.api('POST', '/me/password', { currentPassword: 'correct-horse-9', newPassword: 'brand-new-pass-7' })).status, 200)
  const fresh = client()
  assert.equal((await fresh('POST', '/auth/login', { email: buyer.user.email, password: 'correct-horse-9' })).status, 401)
  assert.equal((await fresh('POST', '/auth/login', { email: buyer.user.email, password: 'brand-new-pass-7' })).status, 200)
})

test('deleting an account removes the person and what they created', async () => {
  const owner = await signUp('owner')
  const id = await post(owner)
  const buyer = await signUp('buyer')
  await buyer.api('PUT', `/me/shortlist/${id}`)
  await buyer.api('POST', `/properties/${id}/enquiries`, { message: 'Is it still available?' })

  assert.equal((await buyer.api('POST', '/me/delete', { password: 'wrong-guess' })).status, 400)
  assert.equal((await buyer.api('POST', '/me/delete', { password: 'correct-horse-9' })).status, 200)
  assert.equal((await buyer.api('GET', '/auth/me')).status, 401)
  assert.equal((await client()('POST', '/auth/login', { email: buyer.user.email, password: 'correct-horse-9' })).status, 401)
  assert.equal((await owner.api('GET', '/leads')).body.leads.length, 0)
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM shortlists')).rows[0].n, 0)

  // An owner's listings go with the account
  assert.equal((await owner.api('POST', '/me/delete', { password: 'correct-horse-9' })).status, 200)
  assert.equal((await client()('GET', `/properties/${id}`)).status, 404)

  // Team accounts are not deleted this way
  const staff = await signUp('buyer')
  await pool.query(`UPDATE users SET role = 'admin' WHERE id = $1`, [staff.user.id])
  assert.equal((await staff.api('POST', '/me/delete', { password: 'correct-horse-9' })).status, 403)
})

test('download my data: the person\'s own things, never secrets or other people\'s details', async () => {
  assert.equal((await client()('GET', '/me/export')).status, 401)

  const owner = await signUp('owner')
  const listing = await post(owner, { title: 'Lake villa' })
  const buyer = await signUp('buyer', 'Meena')
  await buyer.api('PUT', `/me/shortlist/${listing}`)
  await buyer.api('POST', `/properties/${listing}/enquiries`, { message: 'Is it still available?' })
  const lead = (await owner.api('GET', '/leads')).body.leads[0]
  await owner.api('PATCH', `/leads/${lead.id}`, { status: 'lost', notes: 'Budget too low' })


  const mine = await buyer.api('GET', '/me/export')
  assert.equal(mine.status, 200)
  assert.equal(mine.body.account.email, buyer.user.email)
  assert.equal(mine.body.account.first_name, 'Meena')
  assert.deepEqual(mine.body.saved_properties.map((p) => p.title), ['Lake villa'])
  assert.equal(mine.body.enquiries_i_sent[0].message, 'Is it still available?')
  assert.deepEqual(mine.body.my_listings, [])
  const text = JSON.stringify(mine.body)
  for (const secret of ['password_hash', 'correct-horse-9', 'totp', 'Budget too low', owner.user.email]) assert.equal(text.includes(secret), false, secret)

  // The owner's file has the listing, and not the buyer's phone or email
  const theirs = await owner.api('GET', '/me/export')
  assert.deepEqual(theirs.body.my_listings.map((p) => p.title), ['Lake villa'])
  assert.equal(JSON.stringify(theirs.body).includes(buyer.user.email), false)
})

test('signed-in devices: listed with this one first; one or all others can be signed out', async () => {
  const laptop = (await signUp('buyer', 'Meena'))
  const email = laptop.user.email
  // The same person signs in on a phone
  const signIn = async (userAgent) => {
    const res = await fetch(`${base}/auth/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': userAgent }, body: JSON.stringify({ email, password: 'correct-horse-9' }),
    })
    assert.equal(res.status, 200)
    const cookie = res.headers.get('set-cookie').split(';')[0]
    return async (method, path) => {
      const r = await fetch(base + path, { method, headers: { Cookie: cookie } })
      return { status: r.status, body: await r.json() }
    }
  }
  const phone = await signIn('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36')
  const office = await signIn('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Edg/131.0')

  let list = (await phone('GET', '/me/sessions')).body.devices
  assert.equal(list.length, 3)
  assert.equal(list[0].current, true)
  assert.equal(list[0].device, 'Chrome on Android')
  assert.equal(list[0].phone, true)
  assert.equal(list.filter((d) => d.current).length, 1)
  assert.equal(list.some((d) => d.device === 'Edge on Windows'), true)

  // The phone signs the office computer out: that cookie stops working at once
  const officeRow = list.find((d) => d.device === 'Edge on Windows')
  assert.equal((await phone('DELETE', `/me/sessions/${list[0].id}`)).status, 400) // not itself
  assert.equal((await phone('DELETE', `/me/sessions/${officeRow.id}`)).status, 200)
  assert.equal((await office('GET', '/auth/me')).status, 401)
  assert.equal((await phone('DELETE', `/me/sessions/${officeRow.id}`)).status, 404)

  // Someone else cannot see or end these sign-ins
  const stranger = await signUp('buyer', 'Other')
  assert.equal((await stranger.api('GET', '/me/sessions')).body.devices.length, 1)
  assert.equal((await stranger.api('DELETE', `/me/sessions/${list[0].id}`)).status, 404)
  assert.equal((await phone('GET', '/auth/me')).status, 200)

  // "Sign out everywhere else" from the laptop: the phone is out, the laptop stays in
  const out = await laptop.api('POST', '/me/sessions/sign-out-others')
  assert.equal(out.body.message, 'Signed out of 1 other device.')
  assert.equal((await phone('GET', '/auth/me')).status, 401)
  assert.equal((await laptop.api('GET', '/auth/me')).status, 200)
  assert.equal((await laptop.api('GET', '/me/sessions')).body.devices.length, 1)

  // Logout removes the device from the list
  await laptop.api('POST', '/auth/logout')
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM user_sessions s JOIN users u ON u.id = s.user_id WHERE u.email = $1', [email])).rows[0].n, 0)
})

test('a private note on a saved property: only its owner sees it, and it goes when the property is un-saved', async () => {
  const owner = await signUp('owner')
  const listing = await post(owner, { title: 'Lake villa' })
  const buyer = await signUp('buyer', 'Meena')
  const other = await signUp('buyer', 'Arun')

  // Not saved yet: nothing to put a note on
  assert.equal((await buyer.api('PUT', `/me/shortlist/${listing}/note`, { note: 'Good light' })).status, 404)
  await buyer.api('PUT', `/me/shortlist/${listing}`)
  await other.api('PUT', `/me/shortlist/${listing}`)
  assert.equal((await buyer.api('GET', '/me/shortlist')).body.properties[0].note, '')

  assert.equal((await buyer.api('PUT', `/me/shortlist/${listing}/note`, { note: 'x'.repeat(501) })).status, 400)
  const saved = await buyer.api('PUT', `/me/shortlist/${listing}/note`, { note: '  Good light, small kitchen.  ' })
  assert.equal(saved.body.note, 'Good light, small kitchen.')
  assert.equal((await buyer.api('GET', '/me/shortlist')).body.properties[0].note, 'Good light, small kitchen.')
  // Someone else who saved the same property has their own, empty note; the public listing shows none
  assert.equal((await other.api('GET', '/me/shortlist')).body.properties[0].note, '')
  assert.equal(JSON.stringify((await client()('GET', `/properties/${listing}`)).body).includes('small kitchen'), false)
  // It is part of "Download my data"
  assert.equal((await buyer.api('GET', '/me/export')).body.saved_properties[0].note, 'Good light, small kitchen.')

  // An empty note removes it; un-saving and saving again starts clean
  assert.equal((await buyer.api('PUT', `/me/shortlist/${listing}/note`, { note: '' })).body.note, '')
  await buyer.api('PUT', `/me/shortlist/${listing}/note`, { note: 'Visit on Sunday' })
  await buyer.api('DELETE', `/me/shortlist/${listing}`)
  await buyer.api('PUT', `/me/shortlist/${listing}`)
  assert.equal((await buyer.api('GET', '/me/shortlist')).body.properties[0].note, '')
})

test('a buyer shares the shortlist with a private link, and can stop', async () => {
  const owner = await signUp('owner')
  const [first, second] = [await post(owner), await post(owner)]
  const buyer = await signUp('buyer', 'Meena')
  await buyer.api('PUT', `/me/shortlist/${first}`)
  await buyer.api('PUT', `/me/shortlist/${second}`)
  await buyer.api('PUT', `/me/shortlist/${first}/note`, { note: 'Too close to the main road' })
  const open = async (link) => {
    const res = await fetch(`${base}/shortlists/${link.split('/').pop()}`)
    return { status: res.status, body: await res.json() }
  }

  // Not shared until the buyer asks; asking twice gives the same link
  assert.equal((await buyer.api('GET', '/me/shortlist/share')).body.link, null)
  const { link } = (await buyer.api('POST', '/me/shortlist/share')).body
  assert.match(link, /\/shortlist\/[0-9a-f]{32}$/)
  assert.equal((await buyer.api('POST', '/me/shortlist/share')).body.link, link)
  assert.equal((await buyer.api('GET', '/me/shortlist/share')).body.link, link)

  // Anyone with the link sees the first name and the saved properties, never the notes or contact details
  const shared = await open(link)
  assert.equal(shared.status, 200)
  assert.equal(shared.body.name, 'Meena')
  assert.deepEqual(shared.body.properties.map((p) => p.id).sort(), [first, second].sort())
  assert.equal(JSON.stringify(shared.body).includes('main road'), false)
  assert.equal(JSON.stringify(shared.body).includes(buyer.user.email), false)

  // A property taken off the site is not shown
  await pool.query(`UPDATE properties SET status = 'sold' WHERE id = $1`, [second])
  assert.deepEqual((await open(link)).body.properties.map((p) => p.id), [first])

  // A wrong link, and the old link after "Stop sharing", do not work; a new link is different
  assert.equal((await open(`/shortlist/${'a'.repeat(32)}`)).status, 404)
  assert.equal((await open('/shortlist/not-a-link')).status, 404)
  assert.equal((await buyer.api('DELETE', '/me/shortlist/share')).body.link, null)
  assert.equal((await open(link)).status, 404)
  const again = (await buyer.api('POST', '/me/shortlist/share')).body.link
  assert.notEqual(again, link)
  // The saved properties themselves are untouched
  assert.equal((await buyer.api('GET', '/me/shortlist')).body.properties.length, 2)
})

test('a visitor\'s saved listings: shown without an account, then joined to the account', async () => {
  const owner = await signUp('owner')
  const a = await post(owner, { title: 'Saved A' })
  const b = await post(owner, { title: 'Saved B' })
  const c = await post(owner, { title: 'Saved C' })
  const draft = await post(owner, { title: 'Not live' })
  await pool.query(`UPDATE properties SET status = 'draft' WHERE id = $1`, [draft])
  const visitor = client()
  const missing = '00000000-0000-4000-8000-000000000000'

  // No account needed; only live listings, in the order asked, with no private fields
  let res = await visitor('GET', `/properties/saved?ids=${[b, draft, a, 'nonsense', missing].join(',')}`)
  assert.equal(res.status, 200)
  assert.deepEqual(res.body.properties.map((p) => p.title), ['Saved B', 'Saved A'])
  assert.equal(JSON.stringify(res.body).includes('contactPhone'), false)
  assert.deepEqual((await visitor('GET', '/properties/saved')).body.properties, [])

  assert.equal((await visitor('POST', '/me/shortlist/merge', { ids: [a] })).status, 401)

  const buyer = await signUp('buyer')
  await buyer.api('PUT', `/me/shortlist/${c}`)
  res = await buyer.api('POST', '/me/shortlist/merge', { ids: [a, b, c, draft, missing, a] })
  assert.equal(res.status, 200, JSON.stringify(res.body))
  assert.equal(res.body.added, 2) // c was saved already; the draft and the unknown one are skipped
  assert.deepEqual(res.body.ids.sort(), [a, b, c].sort())
  const list = (await buyer.api('GET', '/me/shortlist')).body.properties
  assert.deepEqual(list.map((p) => p.title), ['Saved B', 'Saved A', 'Saved C']) // last saved on top
  // Doing it again adds nothing; an empty list is fine; bad input is refused
  assert.equal((await buyer.api('POST', '/me/shortlist/merge', { ids: [a, b] })).body.added, 0)
  assert.equal((await buyer.api('POST', '/me/shortlist/merge', { ids: [] })).body.ids.length, 3)
  assert.equal((await buyer.api('POST', '/me/shortlist/merge', { ids: ['x'] })).status, 400)
  assert.equal((await buyer.api('POST', '/me/shortlist/merge', { ids: Array(31).fill(a) })).status, 400)
})
