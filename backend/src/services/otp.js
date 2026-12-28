import crypto from 'node:crypto'
import config from '../config.js'
import { query } from '../db/pool.js'
import { ApiError } from '../middleware/errors.js'
import { sha256 } from './tokens.js'
import { sendOtp } from './notifier.js'

const hashCode = (target, code) => sha256(`${target}:${code}:${config.jwtSecret}`)

// Creates a 6-digit code, stores only its hash, and sends it.
export const createOtp = async ({ target, channel, purpose }) => {
  const recent = await query(
    `SELECT count(*)::int AS count FROM otp_codes
     WHERE target = $1 AND created_at > now() - interval '1 hour'`,
    [target],
  )
  if (recent.rows[0].count >= config.otpMaxPerHour) {
    throw new ApiError(429, 'Too many codes requested. Please try again after some time.', 'otp_rate_limited')
  }

  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0')
  await query(
    `INSERT INTO otp_codes (target, channel, purpose, code_hash, expires_at)
     VALUES ($1, $2, $3, $4, now() + make_interval(mins => $5))`,
    [target, channel, purpose, hashCode(target, code), config.otpTtlMinutes],
  )
  await sendOtp({ channel, target, code })
  return code
}

// Checks the newest unverified code for this target.
export const verifyOtp = async ({ target, purpose, code }) => {
  const { rows } = await query(
    `SELECT id, code_hash, attempts, expires_at < now() AS expired FROM otp_codes
     WHERE target = $1 AND purpose = $2 AND verified_at IS NULL
     ORDER BY created_at DESC LIMIT 1`,
    [target, purpose],
  )
  const otp = rows[0]
  if (!otp) throw new ApiError(400, 'Please request a new code.', 'otp_not_found')
  if (otp.expired) throw new ApiError(400, 'This code has expired. Please request a new one.', 'otp_expired')
  if (otp.attempts >= config.otpMaxAttempts) {
    throw new ApiError(429, 'Too many wrong attempts. Please request a new code.', 'otp_locked')
  }

  const expected = Buffer.from(otp.code_hash)
  const actual = Buffer.from(hashCode(target, code))
  if (!crypto.timingSafeEqual(expected, actual)) {
    await query('UPDATE otp_codes SET attempts = attempts + 1 WHERE id = $1', [otp.id])
    throw new ApiError(400, 'Incorrect code. Please check and try again.', 'otp_incorrect')
  }

  await query('UPDATE otp_codes SET verified_at = now() WHERE id = $1', [otp.id])
}

// True when this target passed OTP verification recently (used at sign-up).
export const wasRecentlyVerified = async ({ target, purpose }, db = { query }) => {
  const { rows } = await db.query(
    `SELECT 1 FROM otp_codes
     WHERE target = $1 AND purpose = $2
       AND verified_at > now() - make_interval(mins => $3)
     LIMIT 1`,
    [target, purpose, config.otpVerifiedWindowMinutes],
  )
  return rows.length > 0
}
