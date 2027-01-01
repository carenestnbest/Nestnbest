// Integration tests for the admin panel API.
// Uses the same test database as the other tests (TEST_DATABASE_URL).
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
  await pool.query('TRUNCATE users, otp_codes, password_resets, properties, property_images, admin_actions CASCADE')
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

test('only admins and moderators can use the admin API', async () => {
  assert.equal((await makeClient()('GET', '/admin/stats')).status, 401)
  for (const role of ['buyer', 'owner', 'builder', 'consultant', 'support']) {
    const { api } = await signUp(role)
    assert.equal((await api('GET', '/admin/stats')).status, 403, role)
    assert.equal((await api('GET', '/admin/properties')).status, 403, role)
  }
  const mod = await signUp('moderator')
  assert.equal((await mod.api('GET', '/admin/stats')).status, 200)
  assert.equal((await mod.api('GET', '/admin/properties')).status, 200)
  // Moderators review listings but do not manage users
  assert.equal((await mod.api('GET', '/admin/users')).status, 403)
})

test('the review queue lists waiting listings oldest first, with the owner', async () => {
  const admin = await signUp('admin')
  const owner = await signUp('owner')
  const first = await post(owner, { title: 'First posted' })
  await post(owner, { title: 'Second posted' })
  await post(owner, { title: 'A draft', saveAsDraft: true })

  const queue = await admin.api('GET', '/admin/properties')
  assert.equal(queue.body.total, 2)
  assert.deepEqual(queue.body.properties.map((p) => p.title), ['First posted', 'Second posted'])
  assert.equal(queue.body.properties[0].owner.email, owner.user.email)
  assert.equal(queue.body.properties[0].owner.role, 'owner')

  const all = await admin.api('GET', '/admin/properties?status=all')
  assert.equal(all.body.total, 3)
  const search = await admin.api('GET', '/admin/properties?status=all&search=second')
  assert.deepEqual(search.body.properties.map((p) => p.title), ['Second posted'])
  // % and _ typed in the search box are treated as plain text
  assert.equal((await admin.api('GET', '/admin/properties?status=all&search=%25')).body.total, 0)

  const detail = await admin.api('GET', `/admin/properties/${first.id}`)
  assert.equal(detail.body.property.title, 'First posted')
  assert.deepEqual(detail.body.history, [])
})

test('approving makes a listing live and public, and is recorded', async () => {
  const admin = await signUp('admin')
  const owner = await signUp('owner')
  const p = await post(owner)
  assert.equal((await makeClient()('GET', `/properties/${p.id}`)).status, 404)

  const res = await admin.api('POST', `/admin/properties/${p.id}/approve`)
  assert.equal(res.status, 200)
  assert.equal(res.body.property.status, 'live')
  assert.ok(res.body.property.publishedAt)

  assert.equal((await makeClient()('GET', `/properties/${p.id}`)).status, 200)
  assert.equal((await owner.api('GET', '/properties/mine')).body.stats.live, 1)

  const detail = await admin.api('GET', `/admin/properties/${p.id}`)
  assert.equal(detail.body.history[0].action, 'property.approve')
  assert.equal(detail.body.history[0].by, 'Test admin')

  // Deciding twice is refused
  assert.equal((await admin.api('POST', `/admin/properties/${p.id}/approve`)).status, 409)
  assert.equal((await admin.api('POST', `/admin/properties/${p.id}/reject`, { reason: 'Changed my mind' })).status, 409)
})

test('rejecting needs a reason, shows it to the owner, and the owner can fix and resubmit', async () => {
  const mod = await signUp('moderator')
  const owner = await signUp('owner')
  const p = await post(owner)

  assert.equal((await mod.api('POST', `/admin/properties/${p.id}/reject`, {})).status, 400)
  assert.equal((await mod.api('POST', `/admin/properties/${p.id}/reject`, { reason: 'bad' })).status, 400)

  const res = await mod.api('POST', `/admin/properties/${p.id}/reject`, { reason: 'Photos are blurry. Please upload clear photos.' })
  assert.equal(res.body.property.status, 'rejected')

  const mine = await owner.api('GET', '/properties/mine')
  assert.equal(mine.body.properties[0].rejectionReason, 'Photos are blurry. Please upload clear photos.')
  assert.equal((await makeClient()('GET', `/properties/${p.id}`)).status, 404)

  const fixed = await owner.api('PUT', `/properties/${p.id}`, { ...listing, description: 'New photos added' })
  assert.equal(fixed.body.property.status, 'in_review')
  assert.equal(fixed.body.property.rejectionReason, null)
  assert.equal((await mod.api('GET', '/admin/properties')).body.total, 1)
})

test('drafts cannot be approved, and unknown ids return 404', async () => {
  const admin = await signUp('admin')
  const owner = await signUp('owner')
  const draft = await post(owner, { saveAsDraft: true })
  assert.equal((await admin.api('POST', `/admin/properties/${draft.id}/approve`)).status, 409)
  assert.equal((await admin.api('POST', '/admin/properties/not-an-id/approve')).status, 404)
  assert.equal((await admin.api('GET', '/admin/properties/00000000-0000-4000-8000-000000000000')).status, 404)
})

test('stats count users and listings', async () => {
  const admin = await signUp('admin')
  const owner = await signUp('owner')
  await signUp('buyer')
  const p = await post(owner)
  await post(owner)
  await admin.api('POST', `/admin/properties/${p.id}/approve`)

  const { body } = await admin.api('GET', '/admin/stats')
  assert.equal(body.properties.total, 2)
  assert.equal(body.properties.byStatus.live, 1)
  assert.equal(body.properties.byStatus.in_review, 1)
  assert.equal(body.users.total, 3)
  assert.deepEqual([body.users.byRole.admin, body.users.byRole.owner, body.users.byRole.buyer], [1, 1, 1])
  assert.equal(body.today.newUsers, 3)
  assert.equal(body.today.newProperties, 2)
})

test('admin lists, searches, suspends and reactivates users', async () => {
  const admin = await signUp('admin')
  const otherAdmin = await signUp('admin')
  const owner = await signUp('owner')
  await post(owner)

  const list = await admin.api('GET', '/admin/users')
  assert.equal(list.body.total, 3)
  assert.ok(!JSON.stringify(list.body).includes('password'))
  const row = list.body.users.find((u) => u.id === owner.user.id)
  assert.equal(row.listingCount, 1)
  assert.equal(row.status, 'active')

  assert.equal((await admin.api('GET', '/admin/users?role=owner')).body.total, 1)
  assert.equal((await admin.api('GET', `/admin/users?search=${encodeURIComponent(owner.user.email)}`)).body.total, 1)

  const suspended = await admin.api('POST', `/admin/users/${owner.user.id}/status`, { status: 'suspended', reason: 'Fake listings' })
  assert.equal(suspended.body.user.status, 'suspended')
  assert.equal((await owner.api('GET', '/auth/me')).status, 401)
  assert.equal((await owner.api('POST', '/properties', listing)).status, 401)

  const active = await admin.api('POST', `/admin/users/${owner.user.id}/status`, { status: 'active' })
  assert.equal(active.body.user.status, 'active')
  assert.equal((await owner.api('GET', '/auth/me')).status, 200)

  // Guard rails
  assert.equal((await admin.api('POST', `/admin/users/${admin.user.id}/status`, { status: 'suspended' })).status, 400)
  assert.equal((await admin.api('POST', `/admin/users/${otherAdmin.user.id}/status`, { status: 'suspended' })).status, 403)
  assert.equal((await admin.api('POST', `/admin/users/${owner.user.id}/status`, { status: 'deleted' })).status, 400)

  const log = await pool.query(`SELECT action, note FROM admin_actions WHERE target_type = 'user' ORDER BY created_at`)
  assert.deepEqual(log.rows.map((r) => r.action), ['user.suspend', 'user.activate'])
  assert.equal(log.rows[0].note, 'Fake listings')
})

test('the activity log lists what staff did, newest first, for admins only', async () => {
  const owner = await signUp('owner')
  const mod = await signUp('moderator')
  const admin = await signUp('admin')
  const kept = await post(owner, { title: 'Garden villa' })
  const removed = await post(owner, { title: 'Old flat' })

  await mod.api('POST', `/admin/properties/${kept.id}/approve`)
  await mod.api('POST', `/admin/properties/${removed.id}/reject`, { reason: 'Photos are missing' })
  await admin.api('POST', `/admin/users/${owner.user.id}/status`, { status: 'suspended', reason: 'Spam listings' })
  await fetch(base + '/admin/users/export.csv') // not signed in: nothing is logged
  await pool.query('DELETE FROM properties WHERE id = $1', [removed.id])

  assert.equal((await mod.api('GET', '/admin/activity')).status, 403)
  assert.equal((await owner.api('GET', '/admin/activity')).status, 401) // suspended: signed out

  const all = await admin.api('GET', '/admin/activity')
  assert.equal(all.status, 200)
  assert.equal(all.body.total, 3)
  assert.deepEqual(all.body.actions.map((a) => a.action), ['user.suspend', 'property.reject', 'property.approve'])
  const [suspend, reject, approve] = all.body.actions
  assert.equal(suspend.by.role, 'admin')
  assert.match(suspend.targetName, /^Test owner \(owner\d+@example\.com\)$/)
  assert.equal(suspend.note, 'Spam listings')
  assert.equal(reject.targetName, null) // the listing no longer exists
  assert.equal(reject.note, 'Photos are missing')
  assert.equal(approve.targetName, 'Garden villa')
  assert.equal(approve.by.name, 'Test moderator')

  const listings = await admin.api('GET', '/admin/activity?group=listings')
  assert.equal(listings.body.total, 2)
  assert.equal((await admin.api('GET', '/admin/activity?group=downloads')).body.total, 0)
  assert.equal((await admin.api('GET', '/admin/activity?group=nonsense')).status, 400)
})

test('staff can feature a live listing; featured ones come first and carry a badge', async () => {
  const owner = await signUp('owner')
  const mod = await signUp('moderator')
  const older = await post(owner, { title: 'Older villa' })
  const newer = await post(owner, { title: 'Newer villa' })
  const draft = await post(owner, { title: 'Waiting villa' })
  await mod.api('POST', `/admin/properties/${older.id}/approve`)
  await mod.api('POST', `/admin/properties/${newer.id}/approve`)
  await pool.query("UPDATE properties SET published_at = now() - interval '5 days' WHERE id = $1", [older.id])

  assert.equal((await owner.api('POST', `/admin/properties/${older.id}/feature`, { days: 7 })).status, 403)
  assert.equal((await mod.api('POST', `/admin/properties/${draft.id}/feature`, { days: 7 })).status, 409)
  assert.equal((await mod.api('POST', `/admin/properties/${older.id}/feature`, { days: 9 })).status, 400)

  const visitor = (path) => fetch(base + path).then((r) => r.json())
  assert.deepEqual((await visitor('/properties')).properties.map((p) => p.title), ['Newer villa', 'Older villa'])

  const done = await mod.api('POST', `/admin/properties/${older.id}/feature`, { days: 7 })
  assert.equal(done.status, 200)
  assert.equal(done.body.property.featured, true)
  const days = (new Date(done.body.property.featuredUntil) - Date.now()) / 86_400_000
  assert.equal(days > 6.9 && days < 7.1, true)

  const first = await visitor('/properties')
  assert.deepEqual(first.properties.map((p) => [p.title, p.featured]), [['Older villa', true], ['Newer villa', false]])
  // An order the visitor chose is respected
  assert.deepEqual((await visitor('/properties?sort=newest')).properties.map((p) => p.title), ['Newer villa', 'Older villa'])
  assert.deepEqual((await visitor('/properties?featured=1')).properties.map((p) => p.title), ['Older villa'])

  // The time runs out, or the team removes it
  await pool.query("UPDATE properties SET featured_until = now() - interval '1 minute' WHERE id = $1", [older.id])
  assert.equal((await visitor('/properties?featured=1')).properties.length, 0)
  await mod.api('POST', `/admin/properties/${older.id}/feature`, { days: 30 })
  assert.equal((await mod.api('POST', `/admin/properties/${older.id}/feature`, { days: 0 })).body.property.featured, false)
  const log = await pool.query("SELECT action, note FROM admin_actions WHERE action LIKE 'property.%feature' ORDER BY created_at")
  assert.deepEqual(log.rows.map((r) => [r.action, r.note]), [['property.feature', '7 days'], ['property.feature', '30 days'], ['property.unfeature', null]])
})

test('the overview charts count new users, listings and leads per India day', async () => {
  const owner = await signUp('owner')
  const mod = await signUp('moderator')
  const listing = await post(owner, { title: 'Garden villa' })
  await pool.query("UPDATE properties SET status = 'live', published_at = now() WHERE id = $1", [listing.id])
  const buyer = await signUp('buyer')
  await buyer.api('POST', `/properties/${listing.id}/enquiries`, { message: 'Is it still available?' })
  // One more user, 3 days ago and one 40 days ago (outside the chart)
  await pool.query("UPDATE users SET created_at = now() - interval '3 days' WHERE id = $1", [buyer.user.id])
  await pool.query("UPDATE users SET created_at = now() - interval '40 days' WHERE id = $1", [owner.user.id])

  assert.equal((await owner.api('GET', '/admin/stats/daily')).status, 403)
  const res = await mod.api('GET', '/admin/stats/daily')
  assert.equal(res.status, 200)
  assert.equal(res.body.days.length, 30)
  assert.deepEqual(res.body.totals, { users: 2, listings: 1, leads: 1 })
  const today = res.body.days.at(-1)
  assert.deepEqual({ users: today.users, listings: today.listings, leads: today.leads }, { users: 1, listings: 1, leads: 1 })
  assert.equal(res.body.days.at(-4).users, 1)
})

test('an admin sets the announcement; visitors see it only while it is on and not past its end', async () => {
  const visitor = makeClient()
  assert.equal((await visitor('GET', '/meta/announcement')).body.announcement, null)

  const mod = await signUp('moderator')
  assert.equal((await mod.api('PUT', '/admin/announcement', { message: 'Hello', active: true })).status, 403)

  const admin = await signUp('admin')
  // Switching on needs a message; a button needs its text; the link cannot be a script or another kind of address
  assert.equal((await admin.api('PUT', '/admin/announcement', { message: '', active: true })).body.error.fields[0].field, 'message')
  assert.equal((await admin.api('PUT', '/admin/announcement', { message: 'Hi', linkUrl: '/projects', active: true })).body.error.fields[0].field, 'linkLabel')
  for (const linkUrl of ['javascript:alert(1)', 'http://example.com', '//example.com', 'projects']) {
    assert.equal((await admin.api('PUT', '/admin/announcement', { message: 'Hi', linkUrl, linkLabel: 'See', active: true })).status, 400, linkUrl)
  }

  const saved = await admin.api('PUT', '/admin/announcement', { message: 'New projects in Noida this week', linkUrl: '/projects', linkLabel: 'See projects', tone: 'good', active: true })
  assert.equal(saved.status, 200, JSON.stringify(saved.body))
  assert.equal(saved.body.announcement.showing, true)
  const shown = (await visitor('GET', '/meta/announcement')).body.announcement
  assert.deepEqual({ ...shown, version: 0 }, { message: 'New projects in Noida this week', linkUrl: '/projects', linkLabel: 'See projects', tone: 'good', version: 0 })

  // Changing only the colour keeps the version, so people who closed it are not shown it again; new words raise it
  await admin.api('PUT', '/admin/announcement', { message: 'New projects in Noida this week', linkUrl: '/projects', linkLabel: 'See projects', tone: 'info', active: true })
  assert.equal((await visitor('GET', '/meta/announcement')).body.announcement.version, shown.version)
  await admin.api('PUT', '/admin/announcement', { message: 'Site maintenance tonight at 11 pm', tone: 'warning', active: true })
  const changed = (await visitor('GET', '/meta/announcement')).body.announcement
  assert.equal(changed.version, shown.version + 1)
  assert.equal(changed.linkUrl, null)

  // Past its end time it stops by itself
  await pool.query("UPDATE site_announcement SET ends_at = now() - interval '1 minute'")
  assert.equal((await visitor('GET', '/meta/announcement')).body.announcement, null)
  assert.equal((await admin.api('GET', '/admin/announcement')).body.announcement.showing, false)
  assert.equal((await admin.api('PUT', '/admin/announcement', { message: 'Hi', active: true, endsAt: new Date(Date.now() - 60000).toISOString() })).body.error.fields[0].field, 'endsAt')

  // Switched off: gone for visitors, the words are kept for next time, and both changes are in the activity log
  const off = await admin.api('PUT', '/admin/announcement', { message: 'Site maintenance tonight at 11 pm', tone: 'warning', active: false })
  assert.equal(off.body.announcement.showing, false)
  assert.equal(off.body.announcement.message, 'Site maintenance tonight at 11 pm')
  assert.equal((await visitor('GET', '/meta/announcement')).body.announcement, null)
  const log = (await admin.api('GET', '/admin/activity')).body.actions.map((a) => a.action)
  assert.equal(log.includes('announcement.on'), true)
  assert.equal(log[0], 'announcement.off')
})

test('a listing that looks like one already posted is pointed out to the lister and to the team', async () => {
  const owner = await signUp('owner')
  const admin = await signUp('admin')
  const first = await post(owner, { title: 'Villa one' })
  await admin.api('POST', `/admin/properties/${first.id}/approve`)

  const check = async (who, changes = {}) => (await who.api('POST', '/properties/duplicate-check', { ...listing, excludeId: null, ...changes })).body.duplicates
  assert.deepEqual((await check(owner)).map((d) => d.id), [first.id])
  assert.deepEqual((await check(owner, { price: '2.58' })).map((d) => d.id), [first.id]) // within 5%
  assert.deepEqual(await check(owner, { price: '3' }), [])
  assert.deepEqual(await check(owner, { locality: 'Sector 66' }), [])
  assert.deepEqual(await check(owner, { bedrooms: '3' }), [])
  assert.deepEqual(await check(owner, { listingFor: 'rent' }), [])
  assert.deepEqual(await check(owner, { excludeId: first.id }), []) // editing the listing itself
  assert.deepEqual(await check(owner, { price: '' }), []) // unfinished form
  // Another lister is not told about someone else's listing
  const other = await signUp('consultant')
  assert.deepEqual(await check(other), [])

  // ...but the team sees it in the review queue, for the same owner and for another one
  const second = await post(owner, { title: 'Villa one again' })
  const third = await post(other, { title: 'Same villa by an agent' })
  const different = await post(other, { title: 'Other place', locality: 'Sector 10' })
  const queue = (await admin.api('GET', '/admin/properties')).body.properties
  const flag = (id) => queue.find((p) => p.id === id).possibleDuplicate
  assert.equal(flag(second.id).id, first.id)
  assert.equal(flag(second.id).sameOwner, true)
  assert.equal(flag(third.id).sameOwner, false)
  assert.equal(flag(different.id), null)
})

test('ownership papers are private, and the team gives the Verified badge after seeing them', async () => {
  const owner = await signUp('owner')
  const other = await signUp('owner')
  const buyer = await signUp('buyer')
  const admin = await signUp('admin')
  const flat = await post(owner, { title: 'Verified villa' })
  await admin.api('POST', `/admin/properties/${flat.id}/approve`)
  const login = async (who) => (await fetch(`${base}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: who.user.email, password: 'correct-horse-9' }) })).headers.get('set-cookie').split(';')[0]
  const upload = async (who, bytes, kind = 'Sale deed or allotment letter') => {
    const form = new FormData()
    form.append('kind', kind)
    form.append('document', new Blob([bytes]), '../my deed.exe')
    const res = await fetch(`${base}/properties/${flat.id}/documents`, { method: 'POST', headers: { Cookie: await login(who) }, body: form })
    return { status: res.status, body: await res.json() }
  }
  const pdf = Buffer.from('%PDF-1.4\n%%EOF\n')

  // No papers yet: no badge can be given
  assert.equal((await admin.api('POST', `/admin/properties/${flat.id}/verify`, { verified: true })).body.error.code, 'no_documents')
  // Only the lister uploads, and only a PDF or a photo
  assert.equal((await upload(other, pdf)).status, 404)
  assert.equal((await upload(owner, Buffer.from('MZ this is a program'))).body.error.code, 'invalid_file')
  const up = await upload(owner, pdf)
  assert.equal(up.status, 201, JSON.stringify(up.body))
  assert.equal(up.body.document.name, 'Sale-deed-or-allotment-letter-1.pdf')

  // The lister and the team can list and open them; nobody else can, signed in or not
  const path = `/properties/${flat.id}/documents`
  assert.equal((await owner.api('GET', path)).body.documents.length, 1)
  assert.equal((await admin.api('GET', path)).body.documents.length, 1)
  assert.equal((await buyer.api('GET', path)).status, 404)
  assert.equal((await other.api('GET', path)).status, 404)
  assert.equal((await makeClient()('GET', path)).status, 401)
  const fileUrl = `${base}${path}/${up.body.document.id}/file`
  assert.equal((await fetch(fileUrl)).status, 401)
  assert.equal((await fetch(fileUrl, { headers: { Cookie: await login(buyer) } })).status, 404)
  const got = await fetch(fileUrl, { headers: { Cookie: await login(admin) } })
  assert.equal(got.status, 200)
  assert.match(got.headers.get('content-disposition'), /attachment/)
  assert.equal(Buffer.from(await got.arrayBuffer()).equals(pdf), true)
  // Nothing about the papers is in what the public gets
  const shown = (await makeClient()('GET', `/properties/${flat.id}`)).body.property
  assert.equal(shown.verified, false)
  assert.equal(JSON.stringify(shown).includes('Sale-deed'), false)

  // The team sees how many papers wait, verifies, and the badge shows and can be searched for
  assert.equal((await admin.api('GET', '/admin/properties?status=live')).body.properties[0].documentCount, 1)
  assert.equal((await owner.api('POST', `/admin/properties/${flat.id}/verify`, { verified: true })).status, 403)
  const done = await admin.api('POST', `/admin/properties/${flat.id}/verify`, { verified: true })
  assert.equal(done.status, 200)
  assert.equal(done.body.property.verified, true)
  assert.equal((await makeClient()('GET', `/properties/${flat.id}`)).body.property.verified, true)
  const plain = await post(other, { title: 'Plain villa', locality: 'Sector 10' })
  await admin.api('POST', `/admin/properties/${plain.id}/approve`)
  assert.deepEqual((await makeClient()('GET', '/properties?verified=1')).body.properties.map((p) => p.title), ['Verified villa'])
  assert.equal((await makeClient()('GET', '/properties')).body.properties.length, 2)
  assert.equal((await owner.api('GET', path)).body.verified, true)

  // The badge can be taken away, and both actions are in the activity log
  assert.equal((await admin.api('POST', `/admin/properties/${flat.id}/verify`, { verified: false })).body.property.verified, false)
  const log = (await admin.api('GET', '/admin/activity')).body.actions.map((a) => a.action)
  assert.equal(log[0], 'property.unverify')
  assert.equal(log.includes('property.verify'), true)
  // The lister removes a paper
  assert.equal((await owner.api('DELETE', `${path}/${up.body.document.id}`)).status, 200)
  assert.equal((await owner.api('GET', path)).body.documents.length, 0)
})
