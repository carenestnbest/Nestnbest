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
  assert.equal(list.length, 8)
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
