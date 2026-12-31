import config from '../config.js'
import { query } from '../db/pool.js'
import { verifySession } from '../services/tokens.js'
import { sessionIsOpen } from '../services/sessions.js'
import { ApiError } from './errors.js'

export const USER_COLUMNS = `id, first_name, middle_name, last_name, email, country_code, phone,
  role, status, email_verified, phone_verified, avatar_url, created_at, totp_enabled_at`

// Shape of the user object sent to the frontend
export const toPublicUser = (row) => ({
  id: row.id,
  name: [row.first_name, row.middle_name, row.last_name].filter(Boolean).join(' '),
  firstName: row.first_name,
  middleName: row.middle_name,
  lastName: row.last_name,
  email: row.email,
  countryCode: row.country_code,
  phone: row.phone,
  role: row.role,
  emailVerified: row.email_verified,
  phoneVerified: row.phone_verified,
  avatar: row.avatar_url,
  createdAt: row.created_at,
  // Whether sign-in asks for a code from an authenticator app
  twoStep: Boolean(row.totp_enabled_at),
})

const loadUser = async (req) => {
  const token = req.cookies?.[config.cookieName]
  if (!token) return null
  let payload
  try {
    payload = verifySession(token)
  } catch {
    return null
  }
  const { rows } = await query(`SELECT ${USER_COLUMNS}, sessions_valid_from FROM users WHERE id = $1`, [payload.sub])
  const user = rows[0]
  if (!user || user.status !== 'active') return null
  // A login made before the password was last changed no longer counts
  if (user.sessions_valid_from && payload.iat * 1000 < new Date(user.sessions_valid_from).getTime()) return null
  // This device was signed out from another one. (Sign-ins made before devices were recorded carry no id.)
  if (payload.sid) {
    if (!(await sessionIsOpen(payload.sid, user.id))) return null
    req.sessionId = payload.sid
  }
  return user
}

// Use on routes that work with or without a signed-in user: sets req.user when there is one
export const optionalAuth = async (req, res, next) => {
  req.user = await loadUser(req)
  next()
}

// Use on routes that need a signed-in user: router.get('/x', requireAuth, handler)
export const requireAuth = async (req, res, next) => {
  const user = await loadUser(req)
  if (!user) throw new ApiError(401, 'Please sign in to continue.', 'not_authenticated')
  req.user = user
  next()
}

// Use after requireAuth on actions that reach other people (posting, enquiring, booking a visit).
// Does nothing unless REQUIRE_VERIFIED=true. Team accounts are always allowed.
export const requireVerified = (req, res, next) => {
  const u = req.user
  if (config.requireVerified && !u.email_verified && !u.phone_verified && !['admin', 'moderator', 'support'].includes(u.role)) {
    throw new ApiError(403, 'Please verify your email or phone number first. Open My Account, then Profile, and press Verify.', 'verification_required')
  }
  next()
}

// Use after requireAuth to limit a route to some roles:
//   router.post('/x', requireAuth, requireRole('admin', 'moderator'), handler)
export const requireRole = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) {
    throw new ApiError(403, 'You do not have permission to do this.', 'forbidden')
  }
  next()
}
