// Accounts and login — SRS module M1
import { Router } from 'express'
import bcrypt from 'bcryptjs'
import { rateLimit } from 'express-rate-limit'
import { z } from 'zod'
import config from '../config.js'
import { query, withTransaction } from '../db/pool.js'
import { ApiError } from '../middleware/errors.js'
import { optionalAuth, requireAuth, toPublicUser, USER_COLUMNS } from '../middleware/auth.js'
import { createOtp, verifyOtp, wasRecentlyVerified } from '../services/otp.js'
import { sendPasswordReset } from '../services/notifier.js'
import { randomToken, sha256 } from '../services/tokens.js'
import { startSession, endSession } from '../services/sessions.js'
import { checkSecondStep, readTicket, signTicket } from '../services/twoStep.js'

const router = Router()

const BCRYPT_ROUNDS = config.env === 'test' ? 4 : 12
// Roles a person can choose at sign-up. Staff roles are created by an admin only.
const SIGNUP_ROLES = ['buyer', 'owner', 'builder', 'consultant']

// Slows down password guessing and OTP abuse from one address
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => config.env === 'test',
  message: { error: { message: 'Too many attempts. Please try again in a few minutes.', code: 'rate_limited' } },
})

// Stops someone guessing one account's password from many addresses: 10 wrong tries per email in 15 minutes
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  skip: () => config.env === 'test' && process.env.TEST_LOGIN_LIMIT !== 'on',
  keyGenerator: (req) => `login:${String(req.body?.email || '').trim().toLowerCase().slice(0, 200)}`,
  message: { error: { message: 'Too many wrong passwords for this account. Please try again in 15 minutes or reset your password.', code: 'rate_limited' } },
})

/* ---------- Input rules ---------- */

const email = z.string().trim().toLowerCase().pipe(z.email('Please enter a valid email address'))
const password = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password must be at most 72 characters')
const countryCode = z.string().trim().regex(/^\+\d{1,4}$/, 'Please choose a valid country code')
const phone = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s-]/g, ''))
  .pipe(z.string().regex(/^\d{6,14}$/, 'Please enter a valid phone number'))
const otpCode = z.string().trim().regex(/^\d{6}$/, 'Please enter the 6-digit code')

const registerSchema = z.object({
  firstName: z.string().trim().min(1, 'First name is required').max(60),
  middleName: z.string().trim().max(60).optional().default(''),
  lastName: z.string().trim().min(1, 'Last name is required').max(60),
  email,
  countryCode,
  phone,
  password,
  role: z.enum(SIGNUP_ROLES, { message: 'Please choose a valid role' }),
})

const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Password is required'),
})

const otpTargetSchema = z
  .object({
    purpose: z.enum(['signup', 'login']),
    channel: z.enum(['email', 'sms', 'whatsapp']),
    email: email.optional(),
    countryCode: countryCode.optional(),
    phone: phone.optional(),
  })
  .refine((d) => (d.channel === 'email' ? !!d.email : !!d.countryCode && !!d.phone), {
    message: 'Email is required for email codes; country code and phone for SMS or WhatsApp codes',
  })

const otpTarget = (data) => (data.channel === 'email' ? data.email : `${data.countryCode}${data.phone}`)

/* ---------- OTP ---------- */

// POST /api/auth/otp/send
router.post('/otp/send', authLimiter, async (req, res) => {
  const data = otpTargetSchema.parse(req.body)
  const target = otpTarget(data)

  if (data.channel === 'email') {
    const existing = await query('SELECT 1 FROM users WHERE email = $1', [data.email])
    if (data.purpose === 'signup' && existing.rows.length > 0) {
      throw new ApiError(409, 'This email is already registered. Please sign in.', 'email_taken')
    }
    if (data.purpose === 'login' && existing.rows.length === 0) {
      // Do not reveal whether the account exists
      return res.json({ message: 'If this email is registered, a code has been sent.' })
    }
  } else if (data.purpose === 'signup') {
    const existing = await query('SELECT 1 FROM users WHERE country_code = $1 AND phone = $2', [data.countryCode, data.phone])
    if (existing.rows.length > 0) {
      throw new ApiError(409, 'This phone number is already registered. Please sign in.', 'phone_taken')
    }
  }

  const code = await createOtp({ target, channel: data.channel, purpose: data.purpose })
  res.json({
    message: data.channel === 'email' ? 'A code has been sent to your email.' : 'A code has been sent to your phone.',
    ...(config.otpDevMode ? { devCode: code } : {}),
  })
})

// POST /api/auth/otp/verify
router.post('/otp/verify', authLimiter, async (req, res) => {
  const data = otpTargetSchema.and(z.object({ code: otpCode })).parse(req.body)
  await verifyOtp({ target: otpTarget(data), purpose: data.purpose, code: data.code })
  res.json({ verified: true })
})

/* ---------- Sign up, sign in, sign out ---------- */

// POST /api/auth/register
router.post('/register', authLimiter, async (req, res) => {
  const data = registerSchema.parse(req.body)
  const passwordHash = await bcrypt.hash(data.password, BCRYPT_ROUNDS)

  const user = await withTransaction(async (client) => {
    const taken = await client.query(
      `SELECT email = $1 AS same_email FROM users
       WHERE email = $1 OR (country_code = $2 AND phone = $3)`,
      [data.email, data.countryCode, data.phone],
    )
    if (taken.rows.some((r) => r.same_email)) {
      throw new ApiError(409, 'This email is already registered. Please sign in.', 'email_taken')
    }
    if (taken.rows.length > 0) {
      throw new ApiError(409, 'This phone number is already registered. Please sign in.', 'phone_taken')
    }

    const emailVerified = await wasRecentlyVerified({ target: data.email, purpose: 'signup' }, client)
    const phoneVerified = await wasRecentlyVerified({ target: `${data.countryCode}${data.phone}`, purpose: 'signup' }, client)

    const { rows } = await client.query(
      `INSERT INTO users (first_name, middle_name, last_name, email, country_code, phone,
                          password_hash, role, email_verified, phone_verified, last_login_at)
       VALUES ($1, NULLIF($2, ''), $3, $4, $5, $6, $7, $8, $9, $10, now())
       RETURNING ${USER_COLUMNS}`,
      [data.firstName, data.middleName, data.lastName, data.email, data.countryCode, data.phone,
        passwordHash, data.role, emailVerified, phoneVerified],
    )
    return rows[0]
  }).catch((err) => {
    // Two sign-ups at the same moment: the database unique index is the final check
    if (err.code === '23505') {
      throw new ApiError(409, 'This email or phone number is already registered. Please sign in.', 'account_exists')
    }
    throw err
  })

  await startSession(req, res, user)
  res.status(201).json({ user: toPublicUser(user) })
})

// A real hash of a random string, used so a wrong email takes as long as a wrong password
const DUMMY_HASH = bcrypt.hashSync(randomToken(), BCRYPT_ROUNDS)

// POST /api/auth/login
router.post('/login', authLimiter, loginLimiter, async (req, res) => {
  const data = loginSchema.parse(req.body)
  const { rows } = await query(`SELECT ${USER_COLUMNS}, password_hash FROM users WHERE email = $1`, [data.email])
  const user = rows[0]

  const passwordOk = await bcrypt.compare(data.password, user?.password_hash || DUMMY_HASH)
  if (!user || !passwordOk) {
    throw new ApiError(401, 'Incorrect email or password.', 'invalid_credentials')
  }
  if (user.status !== 'active') {
    throw new ApiError(403, 'This account has been suspended. Please contact support.', 'account_suspended')
  }

  // With two-step login the password alone does not sign anyone in: the website gets a pass
  // that is good for 5 minutes and must come back together with a code from the phone.
  if (user.totp_enabled_at) {
    return res.json({ twoStep: true, ticket: signTicket(user.id) })
  }

  await query('UPDATE users SET last_login_at = now() WHERE id = $1', [user.id])
  await startSession(req, res, user)
  res.json({ user: toPublicUser(user) })
})

// POST /api/auth/login/two-step { ticket, code } — the second step: a code from the app, or a backup code
router.post('/login/two-step', authLimiter, async (req, res) => {
  const data = z.object({ ticket: z.string().min(20).max(1000), code: z.string().trim().min(6, 'Please enter the 6-digit code').max(20) }).parse(req.body)
  const userId = readTicket(data.ticket)
  if (!userId) throw new ApiError(401, 'That took too long. Please sign in again with your password.', 'two_step_expired')

  const { rows } = await query(`SELECT ${USER_COLUMNS} FROM users WHERE id = $1`, [userId])
  const user = rows[0]
  if (!user || !user.totp_enabled_at) throw new ApiError(401, 'Please sign in again with your password.', 'two_step_expired')
  if (user.status !== 'active') {
    throw new ApiError(403, 'This account has been suspended. Please contact support.', 'account_suspended')
  }
  await checkSecondStep(user.id, data.code)

  await query('UPDATE users SET last_login_at = now() WHERE id = $1', [user.id])
  await startSession(req, res, user)
  res.json({ user: toPublicUser(user) })
})

// POST /api/auth/logout
router.post('/logout', optionalAuth, async (req, res) => {
  await endSession(req, res)
  res.json({ message: 'Signed out.' })
})

// GET /api/auth/me — the signed-in user, used when the website loads
router.get('/me', requireAuth, (req, res) => {
  res.json({ user: toPublicUser(req.user) })
})

/* ---------- Forgot / reset password ---------- */

// POST /api/auth/forgot-password
router.post('/forgot-password', authLimiter, async (req, res) => {
  const data = z.object({ email }).parse(req.body)
  const { rows } = await query(`SELECT id, first_name, email FROM users WHERE email = $1 AND status = 'active'`, [data.email])
  const user = rows[0]

  let devResetLink
  if (user) {
    const token = randomToken()
    await query(
      `INSERT INTO password_resets (user_id, token_hash, expires_at)
       VALUES ($1, $2, now() + make_interval(mins => $3))`,
      [user.id, sha256(token), config.resetTokenTtlMinutes],
    )
    const link = `${config.appUrl}/reset-password?token=${token}`
    await sendPasswordReset({ to: user.email, name: user.first_name, link })
    if (config.otpDevMode) devResetLink = link
  }

  // Same answer whether or not the email exists
  res.json({
    message: 'If this email is registered, a password reset link has been sent.',
    ...(devResetLink ? { devResetLink } : {}),
  })
})

// POST /api/auth/reset-password
router.post('/reset-password', authLimiter, async (req, res) => {
  const data = z.object({ token: z.string().min(20, 'Invalid reset link'), password }).parse(req.body)
  const passwordHash = await bcrypt.hash(data.password, BCRYPT_ROUNDS)

  await withTransaction(async (client) => {
    const { rows } = await client.query(
      `UPDATE password_resets SET used_at = now()
       WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()
       RETURNING user_id`,
      [sha256(data.token)],
    )
    if (rows.length === 0) {
      throw new ApiError(400, 'This reset link is invalid or has expired. Please request a new one.', 'reset_invalid')
    }
    // Every device that was signed in is signed out
    await client.query(
      `UPDATE users SET password_hash = $1, updated_at = now(), sessions_valid_from = date_trunc('second', now()) WHERE id = $2`,
      [passwordHash, rows[0].user_id],
    )
    await client.query('DELETE FROM user_sessions WHERE user_id = $1', [rows[0].user_id])
    // Cancel any other open reset links for this user
    await client.query('UPDATE password_resets SET used_at = now() WHERE user_id = $1 AND used_at IS NULL', [rows[0].user_id])
  })

  res.json({ message: 'Your password has been changed. Please sign in.' })
})

export default router
