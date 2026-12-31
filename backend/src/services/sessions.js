// Signed-in devices (F1.8). Each sign-in gets a row in user_sessions and its id travels inside
// the session cookie; deleting the row signs that device out.
import config from '../config.js'
import { query } from '../db/pool.js'
import { clearSessionCookie, setSessionCookie } from './tokens.js'

const MAX_PER_USER = 20

// Call after a successful sign-up or sign-in: records the device and sets the cookie
export const startSession = async (req, res, user) => {
  const { rows } = await query(
    'INSERT INTO user_sessions (user_id, user_agent, ip) VALUES ($1, $2, $3) RETURNING id',
    [user.id, String(req.get('user-agent') || '').slice(0, 300) || null, req.ip || null],
  )
  // Tidy up: rows whose cookie has expired anyway, and anything beyond the newest 20
  await query(
    `DELETE FROM user_sessions WHERE user_id = $1 AND (created_at < now() - make_interval(days => $2)
       OR id NOT IN (SELECT id FROM user_sessions WHERE user_id = $1 ORDER BY last_seen_at DESC LIMIT ${MAX_PER_USER}))`,
    [user.id, config.jwtExpiresDays],
  )
  setSessionCookie(res, user, rows[0].id)
}

// Is this device still signed in? Also notes that it was just used (at most once every 5 minutes).
export const sessionIsOpen = async (sessionId, userId) => {
  const { rows } = await query('SELECT last_seen_at FROM user_sessions WHERE id = $1 AND user_id = $2', [sessionId, userId])
  if (!rows[0]) return false
  if (Date.now() - new Date(rows[0].last_seen_at).getTime() > 5 * 60 * 1000) {
    await query('UPDATE user_sessions SET last_seen_at = now() WHERE id = $1', [sessionId])
  }
  return true
}

export const endSession = async (req, res) => {
  if (req.sessionId) await query('DELETE FROM user_sessions WHERE id = $1', [req.sessionId])
  clearSessionCookie(res)
}

// "Chrome on Windows" from what the browser calls itself. Order matters: Edge and Opera also say "Chrome".
export const deviceName = (userAgent) => {
  const ua = userAgent || ''
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\/|Opera/.test(ua) ? 'Opera' : /SamsungBrowser/.test(ua) ? 'Samsung Internet'
    : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : null
  const system = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows'
    : /Mac OS X|Macintosh/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : null
  if (browser && system) return `${browser} on ${system}`
  return browser || system || 'Unknown device'
}
export const isPhone = (userAgent) => /iPhone|Android.*Mobile|Mobile/.test(userAgent || '')
