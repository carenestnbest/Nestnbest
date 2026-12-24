// Integration tests for accounts and login.
// Needs a PostgreSQL database. Set TEST_DATABASE_URL, for example:
//   $env:TEST_DATABASE_URL="postgres://postgres:postgres@localhost:5432/nestnbest_test"   (PowerShell)
// WARNING: these tests delete all rows in the auth tables of that database.
import { test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'

process.env.NODE_ENV = 'test'
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/nestnbest_test'
process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-123'
process.env.OTP_DEV_MODE = 'true'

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
  await pool.query('TRUNCATE users, otp_codes, password_resets CASCADE')
})

// Small client that remembers the session cookie, like a browser
const makeClient = () => {
  let cookie = ''
  return async (method, path, body) => {
    const res = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    })
    const setCookie = res.headers.get('set-cookie')
    if (setCookie) cookie = setCookie.split(';')[0]
    return { status: res.status, body: await res.json(), setCookie }
  }
}

const person = {
  firstName: 'Asha',
  middleName: '',
  lastName: 'Verma',
  email: 'Asha@Example.com',
  countryCode: '+91',
  phone: '98765 43210',
  password: 'correct-horse-9',
  role: 'buyer',
}

test('health check works', async () => {
  const res = await makeClient()('GET', '/health')
  assert.equal(res.status, 200)
  assert.equal(res.body.status, 'ok')
})

test('register creates the user, signs in, and never returns the password', async () => {
  const api = makeClient()
  const res = await api('POST', '/auth/register', person)
  assert.equal(res.status, 201)
  assert.equal(res.body.user.email, 'asha@example.com')
  assert.equal(res.body.user.name, 'Asha Verma')
  assert.equal(res.body.user.phone, '9876543210')
  assert.equal(res.body.user.role, 'buyer')
  assert.equal(res.body.user.emailVerified, false)
  assert.ok(!JSON.stringify(res.body).includes('password'))
  assert.match(res.setCookie, /HttpOnly/i)

  const me = await api('GET', '/auth/me')
  assert.equal(me.status, 200)
  assert.equal(me.body.user.email, 'asha@example.com')

  const stored = await pool.query('SELECT password_hash FROM users')
  assert.notEqual(stored.rows[0].password_hash, person.password)
})

test('register rejects duplicate email and duplicate phone', async () => {
  const api = makeClient()
  await api('POST', '/auth/register', person)
  const sameEmail = await api('POST', '/auth/register', { ...person, phone: '9000000001' })
  assert.equal(sameEmail.status, 409)
  assert.equal(sameEmail.body.error.code, 'email_taken')
  const samePhone = await api('POST', '/auth/register', { ...person, email: 'other@example.com' })
  assert.equal(samePhone.status, 409)
  assert.equal(samePhone.body.error.code, 'phone_taken')
})

test('register validates input and blocks staff roles', async () => {
  const api = makeClient()
  const weak = await api('POST', '/auth/register', { ...person, password: 'short' })
  assert.equal(weak.status, 400)
  assert.match(weak.body.error.message, /at least 8/)
  const admin = await api('POST', '/auth/register', { ...person, role: 'admin' })
  assert.equal(admin.status, 400)
  const badEmail = await api('POST', '/auth/register', { ...person, email: 'not-an-email' })
  assert.equal(badEmail.status, 400)
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM users')).rows[0].n, 0)
})

test('login works with the right password and fails with a wrong one', async () => {
  await makeClient()('POST', '/auth/register', person)

  const api = makeClient()
  const wrong = await api('POST', '/auth/login', { email: person.email, password: 'wrong-password' })
  assert.equal(wrong.status, 401)
  const unknown = await api('POST', '/auth/login', { email: 'nobody@example.com', password: 'wrong-password' })
  assert.equal(unknown.status, 401)
  assert.equal(unknown.body.error.message, wrong.body.error.message)
  assert.equal((await api('GET', '/auth/me')).status, 401)

  const ok = await api('POST', '/auth/login', { email: 'ASHA@example.com', password: person.password })
  assert.equal(ok.status, 200)
  assert.equal((await api('GET', '/auth/me')).status, 200)
})

test('logout ends the session', async () => {
  const api = makeClient()
  await api('POST', '/auth/register', person)
  const out = await api('POST', '/auth/logout')
  assert.equal(out.status, 200)
  assert.match(out.setCookie, /nnb_session=;/)
})

test('a suspended user cannot sign in or use an old session', async () => {
  const api = makeClient()
  await api('POST', '/auth/register', person)
  await pool.query(`UPDATE users SET status = 'suspended'`)
  assert.equal((await api('GET', '/auth/me')).status, 401)
  const login = await makeClient()('POST', '/auth/login', { email: person.email, password: person.password })
  assert.equal(login.status, 403)
})

test('a tampered session cookie is rejected', async () => {
  const res = await fetch(base + '/auth/me', { headers: { Cookie: 'nnb_session=abc.def.ghi' } })
  assert.equal(res.status, 401)
})

test('email and phone OTP mark the new account as verified', async () => {
  const api = makeClient()
  const emailTarget = { purpose: 'signup', channel: 'email', email: person.email }
  const phoneTarget = { purpose: 'signup', channel: 'sms', countryCode: '+91', phone: '9876543210' }

  const sentEmail = await api('POST', '/auth/otp/send', emailTarget)
  assert.equal(sentEmail.status, 200)
  assert.match(sentEmail.body.devCode, /^\d{6}$/)
  const sentPhone = await api('POST', '/auth/otp/send', phoneTarget)

  const wrongCode = sentEmail.body.devCode === '000000' ? '111111' : '000000'
  const wrong = await api('POST', '/auth/otp/verify', { ...emailTarget, code: wrongCode })
  assert.equal(wrong.status, 400)
  assert.equal(wrong.body.error.code, 'otp_incorrect')

  assert.equal((await api('POST', '/auth/otp/verify', { ...emailTarget, code: sentEmail.body.devCode })).status, 200)
  assert.equal((await api('POST', '/auth/otp/verify', { ...phoneTarget, code: sentPhone.body.devCode })).status, 200)

  const reg = await api('POST', '/auth/register', person)
  assert.equal(reg.body.user.emailVerified, true)
  assert.equal(reg.body.user.phoneVerified, true)
})

test('OTP is stored hashed, locks after 5 wrong tries, and is limited per hour', async () => {
  const api = makeClient()
  const target = { purpose: 'signup', channel: 'email', email: 'lock@example.com' }
  const sent = await api('POST', '/auth/otp/send', target)
  const row = (await pool.query('SELECT code_hash FROM otp_codes')).rows[0]
  assert.ok(!row.code_hash.includes(sent.body.devCode))

  const wrongCode = sent.body.devCode === '000000' ? '111111' : '000000'
  for (let i = 0; i < 5; i++) await api('POST', '/auth/otp/verify', { ...target, code: wrongCode })
  const locked = await api('POST', '/auth/otp/verify', { ...target, code: sent.body.devCode })
  assert.equal(locked.status, 429)

  for (let i = 0; i < 4; i++) assert.equal((await api('POST', '/auth/otp/send', target)).status, 200)
  assert.equal((await api('POST', '/auth/otp/send', target)).status, 429)
})

test('an expired OTP is rejected', async () => {
  const api = makeClient()
  const target = { purpose: 'signup', channel: 'email', email: 'late@example.com' }
  const sent = await api('POST', '/auth/otp/send', target)
  await pool.query(`UPDATE otp_codes SET expires_at = now() - interval '1 minute'`)
  const res = await api('POST', '/auth/otp/verify', { ...target, code: sent.body.devCode })
  assert.equal(res.body.error.code, 'otp_expired')
})

test('signup OTP is refused for a registered email; login OTP does not reveal accounts', async () => {
  const api = makeClient()
  await api('POST', '/auth/register', person)
  const signup = await api('POST', '/auth/otp/send', { purpose: 'signup', channel: 'email', email: person.email })
  assert.equal(signup.status, 409)
  const unknown = await api('POST', '/auth/otp/send', { purpose: 'login', channel: 'email', email: 'nobody@example.com' })
  assert.equal(unknown.status, 200)
  assert.equal(unknown.body.devCode, undefined)
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM otp_codes')).rows[0].n, 0)
})

test('forgot and reset password: link works once, old password stops working', async () => {
  const api = makeClient()
  await api('POST', '/auth/register', person)

  const unknown = await api('POST', '/auth/forgot-password', { email: 'nobody@example.com' })
  assert.equal(unknown.status, 200)
  assert.equal(unknown.body.devResetLink, undefined)

  const forgot = await api('POST', '/auth/forgot-password', { email: person.email })
  assert.equal(forgot.body.message, unknown.body.message)
  const token = new URL(forgot.body.devResetLink).searchParams.get('token')

  const bad = await api('POST', '/auth/reset-password', { token: 'x'.repeat(64), password: 'brand-new-pass-1' })
  assert.equal(bad.status, 400)

  const reset = await api('POST', '/auth/reset-password', { token, password: 'brand-new-pass-1' })
  assert.equal(reset.status, 200)
  const again = await api('POST', '/auth/reset-password', { token, password: 'another-pass-22' })
  assert.equal(again.status, 400)

  const fresh = makeClient()
  assert.equal((await fresh('POST', '/auth/login', { email: person.email, password: person.password })).status, 401)
  assert.equal((await fresh('POST', '/auth/login', { email: person.email, password: 'brand-new-pass-1' })).status, 200)
})

test('unknown routes and bad JSON return clean errors', async () => {
  const missing = await makeClient()('GET', '/nope')
  assert.equal(missing.status, 404)
  const res = await fetch(base + '/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{bad' })
  assert.equal(res.status, 400)
})
