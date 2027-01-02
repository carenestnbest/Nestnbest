// Integration tests for the email wording an admin can change, quiet hours and the daily limit.
import { test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'

process.env.NODE_ENV = 'test'
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/nestnbest_test'
process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-123'

const { default: app } = await import('../src/app.js')
const { default: pool } = await import('../src/db/pool.js')
const { default: config } = await import('../src/config.js')
const { migrate } = await import('../src/db/migrate.js')
const { testOutbox, clock, quietUntil, sendEmail, sendHeldEmails, sendPasswordReset, sendListingDecision } = await import('../src/services/notifier.js')

let server
let base
const realNow = clock.now
const defaults = { quietHours: config.quietHours, emailsPerDay: config.emailsPerDay }

before(async () => {
  await migrate({ log: () => {} })
  server = app.listen(0)
  base = `http://localhost:${server.address().port}/api`
})

// Other test files share this database and this wording: leave both as they were found
after(async () => {
  await pool.query('TRUNCATE email_templates')
  server.close()
  await pool.end()
})

beforeEach(async () => {
  await pool.query('TRUNCATE users, properties, admin_actions, notifications, email_templates CASCADE')
  testOutbox.length = 0
  clock.now = realNow
  Object.assign(config, defaults)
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
const signUp = async (role) => {
  counter += 1
  const staff = ['admin', 'moderator', 'support'].includes(role)
  const api = makeClient()
  const res = await api('POST', '/auth/register', {
    firstName: 'Test', lastName: role, email: `mail${role}${counter}@example.com`,
    countryCode: '+91', phone: `95${String(10000000 + counter)}`, password: 'correct-horse-9',
    role: staff ? 'buyer' : role,
  })
  assert.equal(res.status, 201)
  if (staff) await pool.query('UPDATE users SET role = $1 WHERE id = $2', [role, res.body.user.id])
  return { api, user: res.body.user }
}

test('an admin changes the wording of an email, and can go back to the original', async () => {
  const admin = await signUp('admin')
  const owner = await signUp('owner')
  testOutbox.length = 0

  const list = (await admin.api('GET', '/admin/email-templates')).body.templates
  assert.equal(list.length, 25)
  assert.deepEqual([...new Set(list.map((t) => t.group))], ['Listings', 'Leads and messages', 'Account', 'Alerts and requests', 'Reviews', 'Visits'])
  const approved = list.find((t) => t.key === 'listing.approved')
  assert.equal(approved.changed, false)
  assert.deepEqual(approved.fields.map((f) => f.word), ['name', 'title', 'dashboard'])
  assert.equal((await owner.api('GET', '/admin/email-templates')).status, 403)

  // Before: the original wording
  await sendListingDecision({ to: owner.user.email, name: 'Test', title: 'Sunny flat', approved: true })
  assert.equal(testOutbox[0].subject, 'Your Nestnbest listing is live')
  assert.match(testOutbox[0].text, /^Hi Test,\n\nYour listing "Sunny flat" has been approved/)

  // A word we cannot fill in, a missing must-have word, an unknown email
  const typo = await admin.api('PUT', '/admin/email-templates/listing.approved', { subject: 'Good news, {nmae}', body: 'Hello {name}, your listing {title} is live now.' })
  assert.equal(typo.status, 400)
  assert.equal(typo.body.error.fields[0].field, 'subject')
  assert.match(typo.body.error.fields[0].message, /\{nmae\}/)
  const noLink = await admin.api('PUT', '/admin/email-templates/password.reset', { subject: 'Your new password', body: 'Hello {name}, please set a new password soon.' })
  assert.equal(noLink.status, 400)
  assert.match(noLink.body.error.fields[0].message, /must keep \{link\}/)
  assert.equal((await admin.api('PUT', '/admin/email-templates/no.such', { subject: 'Hello there', body: 'Twenty letters at the very least.' })).status, 404)

  // After: the new wording, with the words filled in
  const saved = await admin.api('PUT', '/admin/email-templates/listing.approved', { subject: 'Good news: "{title}" is live', body: 'Namaste {name},\n\n"{title}" is live now.\n\nManage it here: {dashboard}' })
  assert.equal(saved.status, 200)
  assert.equal(saved.body.template.changed, true)
  assert.equal(saved.body.template.original.subject, 'Your Nestnbest listing is live')
  testOutbox.length = 0
  await sendListingDecision({ to: owner.user.email, name: 'Test', title: 'Sunny {name} flat', approved: true })
  assert.equal(testOutbox[0].subject, 'Good news: "Sunny {name} flat" is live')
  assert.match(testOutbox[0].text, /^Namaste Test,\n\n"Sunny \{name\} flat" is live now\.\n\nManage it here: http:\/\/localhost:5173\/dashboard/)
  await pool.query(`SELECT 1`)
  assert.equal((await pool.query(`SELECT note FROM admin_actions WHERE action = 'email.update'`)).rows[0].note, 'Listing approved')

  // The password email keeps its link
  await admin.api('PUT', '/admin/email-templates/password.reset', { subject: 'Set a new password', body: 'Hello {name},\n\nOpen this within {minutes} minutes:\n\n{link}' })
  testOutbox.length = 0
  await sendPasswordReset({ to: 'someone@example.com', name: 'Ravi', link: 'https://example.com/reset?token=abc' })
  assert.equal(testOutbox[0].text, 'Hello Ravi,\n\nOpen this within 30 minutes:\n\nhttps://example.com/reset?token=abc')

  // A word that is empty this time leaves no hole of empty lines
  const { emailWording } = await import('../src/services/emailWording.js')
  const visit = { name: 'Ravi', buyer: 'Meena', title: 'Sunny flat', when: 'Sunday, 11 am', phone: '98', link: 'L' }
  assert.equal((await emailWording('visit.request', { ...visit, note: '' })).text, 'Hi Ravi,\n\nMeena would like to visit your property "Sunny flat" on Sunday, 11 am.\n\nPhone: 98\n\nConfirm, decline or suggest another time from your dashboard: L')
  assert.match((await emailWording('visit.request', { ...visit, note: 'Their note: with my parents' })).text, /11 am\.\n\nTheir note: with my parents\n\nPhone: 98/)
  assert.match((await emailWording('request.answer', { name: 'M', lister: 'R', requirement: 'Noida', message: 'Hi', phone: '98', property: '', link: 'L' })).text, /Phone: 98\n\nSee all answers: L$/)

  // Back to the original
  const reset = await admin.api('DELETE', '/admin/email-templates/listing.approved')
  assert.equal(reset.body.template.changed, false)
  testOutbox.length = 0
  await sendListingDecision({ to: owner.user.email, name: 'Test', title: 'Sunny flat', approved: true })
  assert.equal(testOutbox[0].subject, 'Your Nestnbest listing is live')
})

test('alert emails wait through quiet hours, codes do not, and there is a daily limit', async () => {
  const owner = await signUp('owner')
  testOutbox.length = 0
  const alert = (n) => sendEmail({ to: owner.user.email, subject: `Alert ${n}`, text: `Hi,\n\nAlert number ${n}.`, notify: { kind: 'leads', link: '/dashboard' } })
  const at = (iso) => { clock.now = () => new Date(iso) }

  // 22:00 to 07:00 India time = 16:30 to 01:30 UTC
  config.quietHours = true
  assert.equal(quietUntil(new Date('2027-01-10T10:00:00Z')), null)
  assert.equal(quietUntil(new Date('2027-01-10T16:29:00Z')), null)
  assert.equal(quietUntil(new Date('2027-01-10T16:30:00Z')).toISOString(), '2027-01-11T01:30:00.000Z')
  assert.equal(quietUntil(new Date('2027-01-11T00:10:00Z')).toISOString(), '2027-01-11T01:30:00.000Z')
  assert.equal(quietUntil(new Date('2027-01-11T01:30:00Z')), null)

  // Daytime: sent at once
  at('2027-01-10T10:00:00Z')
  await alert(1)
  assert.deepEqual(testOutbox.map((m) => m.subject), ['Alert 1'])

  // 11:30 at night in India: the alert waits, but shows under the bell at once; a code still goes out
  at('2027-01-10T18:00:00Z')
  await alert(2)
  await sendEmail({ to: owner.user.email, subject: 'Your Nestnbest verification code', text: '123456 is your Nestnbest verification code.' })
  assert.deepEqual(testOutbox.map((m) => m.subject), ['Alert 1', 'Your Nestnbest verification code'])
  assert.equal((await pool.query(`SELECT count(*)::int AS n FROM notifications WHERE title = 'Alert 2'`)).rows[0].n, 1)
  assert.equal(await sendHeldEmails(new Date('2027-01-11T01:00:00Z')), 0)

  // 7 in the morning: it goes out, once, with its stop link
  assert.equal(await sendHeldEmails(new Date('2027-01-11T01:31:00Z')), 1)
  assert.equal(await sendHeldEmails(new Date('2027-01-11T01:36:00Z')), 0)
  assert.equal(testOutbox[2].subject, 'Alert 2')
  assert.match(testOutbox[2].text, /To stop emails like this one: http/)

  // Quiet hours switched off: sent at night too
  config.quietHours = false
  await alert(3)
  assert.equal(testOutbox[3].subject, 'Alert 3')

  // Daily limit of 5: two more go out (3 already counted in these 24 hours), the rest only under the bell
  config.emailsPerDay = 5
  testOutbox.length = 0
  for (const n of [4, 5, 6, 7]) await alert(n)
  assert.deepEqual(testOutbox.map((m) => m.subject), ['Alert 4', 'Alert 5'])
  assert.equal((await pool.query(`SELECT count(*)::int AS n FROM notifications WHERE title LIKE 'Alert %'`)).rows[0].n, 7)
  // A day later there is room again
  at('2027-01-11T19:00:00Z')
  await alert(8)
  assert.equal(testOutbox.at(-1).subject, 'Alert 8')
})

test('feedback from the Feedback button reaches the admin messages', async () => {
  const admin = await signUp('admin')
  await pool.query('TRUNCATE contact_messages')
  const visitor = makeClient()

  // Needs a rating or a few words; the page must be a path on this site
  assert.equal((await visitor('POST', '/feedback', { topic: 'idea', message: 'Hi' })).status, 400)
  assert.equal((await visitor('POST', '/feedback', { rating: 9 })).status, 400)
  assert.equal((await visitor('POST', '/feedback', { rating: 4, page: 'https://evil.example/x' })).status, 400)

  assert.equal((await visitor('POST', '/feedback', { rating: 5 })).status, 201)
  const sent = await visitor('POST', '/feedback', { topic: 'problem', rating: 2, message: 'The map did not open on my phone.', email: 'Visitor@Example.com', page: '/filter?type=rent' })
  assert.equal(sent.status, 201)

  const list = (await admin.api('GET', '/admin/messages?status=new')).body.messages
  assert.equal(list.length, 2)
  const problem = list.find((m) => m.rating === 2)
  assert.deepEqual([problem.kind, problem.subject, problem.name, problem.email, problem.page, problem.message],
    ['feedback', 'Something is not working', 'A visitor', 'visitor@example.com', '/filter?type=rent', 'The map did not open on my phone.'])
  const ratingOnly = list.find((m) => m.rating === 5)
  assert.deepEqual([ratingOnly.email, ratingOnly.page, ratingOnly.message], ['', null, '(rating only)'])
})

test('the monthly report: each lister gets last month once, in the first week', async () => {
  const { sendMonthlyReports, lastMonth } = await import('../src/services/monthlyReport.js')
  const owner = await signUp('owner')
  const idle = await signUp('owner')
  const buyer = await signUp('buyer')
  const listing = { listingFor: 'sale', category: 'residential', subType: 'Villas', pincode: '201301', city: 'Noida', locality: 'Sector 62', bedrooms: '4', price: '2.5', priceUnit: 'Crore', superArea: '3200' }
  const post = async (title) => (await owner.api('POST', '/properties', { ...listing, title })).body.property.id
  const [busy, quiet] = [await post('Busy villa'), await post('Quiet villa')]
  await pool.query(`UPDATE properties SET status = 'live', published_at = '2026-11-20T06:00:00Z'`)
  // December in India: 40 views over two days, one lead and one visit request; one view in January does not count
  await pool.query(`INSERT INTO property_daily_views (property_id, day, views) VALUES ($1, '2026-12-01', 15), ($1, '2026-12-31', 25), ($1, '2027-01-01', 9)`, [busy])
  await pool.query(
    `INSERT INTO leads (property_id, property_title, owner_id, buyer_id, buyer_name, enquired_at, created_at) VALUES ($1, 'Busy villa', $2, $3, 'Meena', '2026-12-10T08:00:00Z', '2026-12-10T08:00:00Z')`,
    [busy, owner.user.id, buyer.user.id],
  )
  testOutbox.length = 0

  const month = lastMonth(new Date('2027-01-02T05:00:00Z'))
  assert.deepEqual([month.key, month.endKey, month.name, month.dayOfMonth], ['2026-12-01', '2027-01-01', 'December 2026', 2])
  assert.equal(month.start.toISOString(), '2026-11-30T18:30:00.000Z')
  // Just after midnight in India on 1 February, "last month" is January
  assert.equal(lastMonth(new Date('2027-01-31T19:00:00Z')).key, '2027-01-01')

  // After the first week nothing is sent
  assert.equal(await sendMonthlyReports({ now: new Date('2027-01-15T05:00:00Z') }), 0)
  // In the first week: the lister with listings gets it, the one without does not
  assert.equal(await sendMonthlyReports({ now: new Date('2027-01-02T05:00:00Z') }), 1)
  assert.equal(testOutbox.length, 1)
  const mail = testOutbox[0]
  assert.equal(mail.to, owner.user.email)
  assert.equal(mail.subject, 'Your Nestnbest report for December 2026')
  assert.match(mail.text, /All 2 listings together: 40 views, 1 new lead, 0 visit requests\./)
  assert.match(mail.text, /1\. "Busy villa": 40 views, 1 new lead, 0 visit requests\n2\. "Quiet villa": 0 views, 0 new leads, 0 visit requests/)
  assert.match(mail.text, /1 lead is still marked New/)
  assert.match(mail.text, /To stop emails like this one/)
  assert.equal(idle.user.email === mail.to, false)
  assert.equal(quiet.length > 0, true)

  // Not twice for the same month; again next month
  assert.equal(await sendMonthlyReports({ now: new Date('2027-01-03T05:00:00Z') }), 0)
  assert.equal(await sendMonthlyReports({ now: new Date('2027-02-01T05:00:00Z') }), 1)
  assert.match(testOutbox[1].text, /"Busy villa": 9 views, 0 new leads/)
})

test('the numbers the Help page quotes follow the settings', async () => {
  const get = async () => (await fetch(`${base}/meta/limits`)).json()
  assert.deepEqual(await get(), { days: 60, photos: 20 })
  config.listingDays = 45
  config.maxImagesPerProperty = 15
  assert.deepEqual(await get(), { days: 45, photos: 15 })
  config.listingDays = 60
  config.maxImagesPerProperty = 20
})
