// Two-step login with an authenticator app (Google Authenticator, Microsoft Authenticator, Authy...).
// The app and the server share a secret key; both turn it and the current time into the same
// 6-digit code (the TOTP standard, RFC 6238), so nothing has to be sent by SMS or email.
import crypto from 'node:crypto'
import jwt from 'jsonwebtoken'
import config from '../config.js'
import { query } from '../db/pool.js'
import { ApiError } from '../middleware/errors.js'
import { sha256 } from './tokens.js'

const STEP_SECONDS = 30
const MAX_FAILURES = 5
const LOCK_MINUTES = 15
const BACKUP_CODES = 8
const ISSUER = 'Nestnbest'

/* ---------- The code itself ---------- */

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
const toBase32 = (buffer) => {
  let bits = ''
  for (const byte of buffer) bits += byte.toString(2).padStart(8, '0')
  return (bits.match(/.{1,5}/g) || []).map((chunk) => BASE32[parseInt(chunk.padEnd(5, '0'), 2)]).join('')
}
const fromBase32 = (text) => {
  let bits = ''
  for (const char of text.replace(/[\s=-]/g, '').toUpperCase()) {
    const value = BASE32.indexOf(char)
    if (value < 0) throw new Error('Not a base32 key')
    bits += value.toString(2).padStart(5, '0')
  }
  return Buffer.from((bits.match(/.{8}/g) || []).map((byte) => parseInt(byte, 2)))
}

export const newSecret = () => toBase32(crypto.randomBytes(20))
export const stepAt = (time = Date.now()) => Math.floor(time / 1000 / STEP_SECONDS)

// The 6-digit code for one 30-second step
export const codeFor = (secret, step) => {
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(step))
  const hmac = crypto.createHmac('sha1', fromBase32(secret)).update(counter).digest()
  const offset = hmac[hmac.length - 1] & 0xf
  const number = (hmac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000
  return String(number).padStart(6, '0')
}

// The step a code belongs to (now, or one step either side for clocks that are slightly off); null when wrong
const matchingStep = (secret, code, now = Date.now()) => {
  const current = stepAt(now)
  for (const step of [current, current - 1, current + 1]) {
    const expected = Buffer.from(codeFor(secret, step))
    const given = Buffer.from(code)
    if (expected.length === given.length && crypto.timingSafeEqual(expected, given)) return step
  }
  return null
}

/* ---------- Keeping the key safe in the database ---------- */

const key = crypto.createHash('sha256').update(`two-step:${config.jwtSecret}`).digest()
export const encryptSecret = (secret) => {
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
  const data = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()])
  return [iv, cipher.getAuthTag(), data].map((part) => part.toString('base64')).join('.')
}
export const decryptSecret = (stored) => {
  const [iv, tag, data] = stored.split('.').map((part) => Buffer.from(part, 'base64'))
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8')
}

// What the authenticator app reads from the QR code
export const setupLink = (email, secret) =>
  `otpauth://totp/${encodeURIComponent(`${ISSUER}:${email}`)}?secret=${secret}&issuer=${encodeURIComponent(ISSUER)}&algorithm=SHA1&digits=6&period=${STEP_SECONDS}`

/* ---------- Backup codes ---------- */

const normalise = (code) => String(code).toLowerCase().replace(/[^a-z0-9]/g, '')
// Eight codes like "k7mq-2xhd"; letters and digits that are easy to tell apart
export const makeBackupCodes = async (userId) => {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789'
  const codes = Array.from({ length: BACKUP_CODES }, () => {
    const chars = Array.from(crypto.randomBytes(8), (b) => alphabet[b % alphabet.length]).join('')
    return `${chars.slice(0, 4)}-${chars.slice(4)}`
  })
  await query('DELETE FROM two_step_backup_codes WHERE user_id = $1', [userId])
  await query(
    'INSERT INTO two_step_backup_codes (user_id, code_hash) SELECT $1, unnest($2::text[])',
    [userId, codes.map((c) => sha256(normalise(c)))],
  )
  return codes
}

/* ---------- Checking the second step ---------- */

// Checks a 6-digit code against a key and makes sure the same code is not accepted twice
export const checkAppCode = async (userId, secret, code, lastStep) => {
  if (!/^\d{6}$/.test(code)) return false
  const step = matchingStep(secret, code)
  if (step === null || (lastStep !== null && step <= Number(lastStep))) return false
  await query('UPDATE users SET totp_last_step = $1 WHERE id = $2', [step, userId])
  return true
}

// For sign-in and for turning two-step login off: accepts the app's code or an unused backup code.
// Five wrong tries lock the second step for 15 minutes.
export const checkSecondStep = async (userId, given) => {
  const { rows } = await query('SELECT totp_secret, totp_last_step, totp_failures, totp_locked_until FROM users WHERE id = $1', [userId])
  const user = rows[0]
  if (user.totp_locked_until && user.totp_locked_until > new Date()) {
    throw new ApiError(429, `Too many wrong codes. Please try again in ${LOCK_MINUTES} minutes.`, 'two_step_locked')
  }
  const code = String(given || '').trim()
  let ok = await checkAppCode(userId, decryptSecret(user.totp_secret), code.replace(/\s/g, ''), user.totp_last_step)
  if (!ok && normalise(code).length === 8) {
    const used = await query(
      'UPDATE two_step_backup_codes SET used_at = now() WHERE user_id = $1 AND code_hash = $2 AND used_at IS NULL RETURNING id',
      [userId, sha256(normalise(code))],
    )
    ok = used.rows.length > 0
  }
  if (ok) {
    await query('UPDATE users SET totp_failures = 0, totp_locked_until = NULL WHERE id = $1', [userId])
    return
  }
  const failures = user.totp_failures + 1
  const lock = failures >= MAX_FAILURES
  await query(
    `UPDATE users SET totp_failures = $1, totp_locked_until = ${lock ? `now() + interval '${LOCK_MINUTES} minutes'` : 'NULL'} WHERE id = $2`,
    [lock ? 0 : failures, userId],
  )
  throw new ApiError(401, 'That code is not right. Please check your authenticator app and try again.', 'two_step_wrong')
}

// Removes two-step login from an account completely
export const turnOff = async (userId) => {
  await query(
    'UPDATE users SET totp_secret = NULL, totp_enabled_at = NULL, totp_last_step = NULL, totp_failures = 0, totp_locked_until = NULL WHERE id = $1',
    [userId],
  )
  await query('DELETE FROM two_step_backup_codes WHERE user_id = $1', [userId])
}

/* ---------- The short-lived pass between the password and the code ---------- */

export const signTicket = (userId) => jwt.sign({ sub: userId, purpose: 'two-step' }, config.jwtSecret, { expiresIn: '5m' })
export const readTicket = (ticket) => {
  try {
    const payload = jwt.verify(String(ticket || ''), config.jwtSecret)
    return payload.purpose === 'two-step' ? payload.sub : null
  } catch {
    return null
  }
}
