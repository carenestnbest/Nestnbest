// Integration tests for two-step login. Uses TEST_DATABASE_URL.
import { test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'

process.env.NODE_ENV = 'test'
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/nestnbest_test'
process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-123'

const { default: app } = await import('../src/app.js')
const { default: pool } = await import('../src/db/pool.js')
const { migrate } = await import('../src/db/migrate.js')
const { codeFor, stepAt } = await import('../src/services/twoStep.js')

let server
let base
let counter = 0
const PASSWORD = 'correct-horse-9'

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
const signUp = async (role = 'owner') => {
  counter += 1
  const api = client()
  const email = `two${counter}@example.com`
  const res = await api('POST', '/auth/register', {
    firstName: 'Test', lastName: 'Kumar', email, countryCode: '+91', phone: `90${String(10000000 + counter)}`, password: PASSWORD, role: 'owner',
  })
  assert.equal(res.status, 201)
  if (role !== 'owner') await pool.query('UPDATE users SET role = $1 WHERE id = $2', [role, res.body.user.id])
  return { api, email, id: res.body.user.id }
}
// What the phone app would show right now for a key
const appCode = (key, offset = 0) => codeFor(key.replace(/\s/g, ''), stepAt() + offset)
// Switches two-step login on and returns the key and backup codes
const turnOn = async (person) => {
  const setup = await person.api('POST', '/me/two-step/setup')
  assert.equal(setup.status, 200)
  // The step before the current one, so the test can still use the current code to sign in
  const enabled = await person.api('POST', '/me/two-step/enable', { code: appCode(setup.body.key, -1) })
  assert.equal(enabled.status, 200, JSON.stringify(enabled.body))
  return { key: setup.body.key, backupCodes: enabled.body.backupCodes }
}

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
  await pool.query('TRUNCATE users, admin_actions CASCADE')
})

test('setting it up needs a correct first code and gives eight backup codes', async () => {
  const person = await signUp()
  assert.deepEqual((await person.api('GET', '/me/two-step')).body, { enabled: false, enabledAt: null, backupCodesLeft: 0 })

  const setup = await person.api('POST', '/me/two-step/setup')
  assert.match(setup.body.key, /^([A-Z2-7]{4} ){7}[A-Z2-7]{4}$/)
  assert.match(setup.body.qr, /^data:image\/svg\+xml;base64,/)

  // Until a code is confirmed, signing in is unchanged
  assert.equal((await person.api('POST', '/me/two-step/enable', { code: '000000' })).status, 400)
  const plain = await client()('POST', '/auth/login', { email: person.email, password: PASSWORD })
  assert.equal(plain.body.user.twoStep, false)

  const enabled = await person.api('POST', '/me/two-step/enable', { code: appCode(setup.body.key) })
  assert.equal(enabled.status, 200)
  assert.equal(enabled.body.backupCodes.length, 8)
  assert.match(enabled.body.backupCodes[0], /^[a-z0-9]{4}-[a-z0-9]{4}$/)
  assert.equal((await person.api('GET', '/me/two-step')).body.backupCodesLeft, 8)
  assert.equal((await person.api('GET', '/auth/me')).body.user.twoStep, true)
  assert.equal((await person.api('POST', '/me/two-step/setup')).status, 409)

  // The key is not kept in readable form, and backup codes are kept only as hashes
  const stored = await pool.query('SELECT totp_secret FROM users WHERE id = $1', [person.id])
  assert.equal(stored.rows[0].totp_secret.includes(setup.body.key.replace(/\s/g, '')), false)
  const codes = await pool.query('SELECT code_hash FROM two_step_backup_codes WHERE user_id = $1', [person.id])
  assert.equal(codes.rows.some((r) => enabled.body.backupCodes.includes(r.code_hash)), false)
})

test('signing in needs the password and then a code; a code works only once', async () => {
  const person = await signUp('admin')
  const { key } = await turnOn(person)

  const visitor = client()
  const first = await visitor('POST', '/auth/login', { email: person.email, password: PASSWORD })
  assert.equal(first.status, 200)
  assert.equal(first.body.twoStep, true)
  assert.equal(first.body.user, undefined)
  assert.equal((await visitor('GET', '/auth/me')).status, 401) // the password alone did not sign in
  assert.equal((await visitor('GET', '/admin/stats')).status, 401)

  const wrong = await visitor('POST', '/auth/login/two-step', { ticket: first.body.ticket, code: '123456' })
  assert.equal(wrong.status, 401)
  assert.equal(wrong.body.error.code, 'two_step_wrong')
  assert.equal((await visitor('POST', '/auth/login/two-step', { ticket: 'x'.repeat(40), code: appCode(key) })).status, 401)

  const code = appCode(key)
  const second = await visitor('POST', '/auth/login/two-step', { ticket: first.body.ticket, code })
  assert.equal(second.status, 200)
  assert.equal(second.body.user.email, person.email)
  assert.equal((await visitor('GET', '/admin/stats')).status, 200)

  // Someone who saw that code cannot use it again
  const other = client()
  const again = await other('POST', '/auth/login', { email: person.email, password: PASSWORD })
  assert.equal((await other('POST', '/auth/login/two-step', { ticket: again.body.ticket, code })).status, 401)
  // A wrong password never reaches the second step
  assert.equal((await client()('POST', '/auth/login', { email: person.email, password: 'wrong-password-1' })).status, 401)
})

test('a backup code signs in once; five wrong codes lock the second step', async () => {
  const person = await signUp()
  const { key, backupCodes } = await turnOn(person)
  const login = async () => (await client()('POST', '/auth/login', { email: person.email, password: PASSWORD })).body.ticket

  const visitor = client()
  assert.equal((await visitor('POST', '/auth/login/two-step', { ticket: await login(), code: backupCodes[0].toUpperCase() })).status, 200)
  assert.equal((await client()('POST', '/auth/login/two-step', { ticket: await login(), code: backupCodes[0] })).status, 401)
  assert.equal((await visitor('GET', '/me/two-step')).body.backupCodesLeft, 7)

  const ticket = await login()
  for (let i = 0; i < 4; i += 1) {
    assert.equal((await client()('POST', '/auth/login/two-step', { ticket, code: '000000' })).status, 401)
  }
  const locked = await client()('POST', '/auth/login/two-step', { ticket, code: appCode(key) })
  assert.equal(locked.status, 429)
  assert.equal(locked.body.error.code, 'two_step_locked')
  await pool.query('UPDATE users SET totp_locked_until = now() - interval \'1 minute\' WHERE id = $1', [person.id])
  assert.equal((await client()('POST', '/auth/login/two-step', { ticket, code: appCode(key) })).status, 200)
})

test('turning it off needs the password and a code; an admin can reset someone else', async () => {
  const person = await signUp()
  const { key, backupCodes } = await turnOn(person)

  assert.equal((await person.api('POST', '/me/two-step/disable', { password: 'wrong-password-1', code: appCode(key) })).status, 400)
  assert.equal((await person.api('POST', '/me/two-step/disable', { password: PASSWORD, code: '000000' })).status, 401)
  assert.equal((await person.api('POST', '/me/two-step/disable', { password: PASSWORD, code: backupCodes[1] })).status, 200)
  assert.equal((await client()('POST', '/auth/login', { email: person.email, password: PASSWORD })).body.user.twoStep, false)

  // Lost phone: an admin switches it off for them, and it is logged
  await turnOn(person)
  const admin = await signUp('admin')
  const moderator = await signUp('moderator')
  assert.equal((await moderator.api('POST', `/admin/users/${person.id}/two-step-off`)).status, 403)
  assert.equal((await admin.api('POST', `/admin/users/${admin.id}/two-step-off`)).status, 400)
  assert.equal((await admin.api('POST', `/admin/users/${person.id}/two-step-off`)).status, 200)
  assert.equal((await admin.api('POST', `/admin/users/${person.id}/two-step-off`)).status, 409)
  assert.equal((await client()('POST', '/auth/login', { email: person.email, password: PASSWORD })).body.user.twoStep, false)
  const log = await admin.api('GET', '/admin/activity?group=users')
  assert.equal(log.body.actions[0].action, 'user.two_step_off')
  const list = await admin.api('GET', '/admin/users')
  assert.equal(list.body.users.find((u) => u.id === person.id).twoStep, false)
})
