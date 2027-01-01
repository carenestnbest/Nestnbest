// The "stop these emails" link at the bottom of our emails: /api/unsubscribe
// The link carries a signed pass that names one account and one kind of email, so it works
// without logging in, and cannot be used to change anything else.
import { Router } from 'express'
import jwt from 'jsonwebtoken'
import { z } from 'zod'
import config from '../config.js'
import { query } from '../db/pool.js'
import { ApiError } from '../middleware/errors.js'

const router = Router()

// Must match NOTIFICATION_KINDS in services/notifier.js
const KINDS = ['leads', 'visits', 'listings', 'searches', 'prices', 'requirements', 'reviews', 'requests', 'messages']

// The pass inside an email link. It has no end date: an old email must still be able to stop the emails.
export const unsubscribeToken = (userId, kind) => jwt.sign({ sub: userId, kind, purpose: 'unsubscribe' }, config.jwtSecret)
export const unsubscribeLink = (userId, kind) => `${config.appUrl.replace(/\/$/, '')}/unsubscribe?token=${unsubscribeToken(userId, kind)}`

const read = (token) => {
  try {
    const payload = jwt.verify(String(token || ''), config.jwtSecret)
    if (payload.purpose !== 'unsubscribe' || !KINDS.includes(payload.kind)) throw new Error('wrong kind of pass')
    return { userId: payload.sub, kind: payload.kind }
  } catch {
    throw new ApiError(400, 'This link is not valid any more. You can choose your emails in Account, under Profile.', 'bad_link')
  }
}

const stateOf = async (userId, kind) => {
  const { rows } = await query('SELECT notifications_off FROM users WHERE id = $1', [userId])
  if (!rows[0]) throw new ApiError(400, 'This account no longer exists, so no more emails will be sent.', 'no_account')
  return { kind, stopped: rows[0].notifications_off.includes(`${kind}.email`) }
}

// GET /api/unsubscribe?token= — which kind of email the link is about, and whether it is already stopped.
// Only reads: mail programs open links to check them, and that must not unsubscribe anybody.
router.get('/', async (req, res) => {
  const { userId, kind } = read(req.query.token)
  res.set('Cache-Control', 'no-store')
  res.json(await stateOf(userId, kind))
})

// POST /api/unsubscribe  { token, stop?: true|false } — stop (or start again) that kind of email.
// The token may also come in the address, which is how mail programs' own "Unsubscribe" button sends it.
router.post('/', async (req, res) => {
  const body = z.object({ token: z.string().optional(), stop: z.boolean().default(true) }).parse(req.body || {})
  const { userId, kind } = read(body.token || req.query.token)
  const key = `${kind}.email`
  await query(
    body.stop
      ? 'UPDATE users SET notifications_off = array_append(notifications_off, $2) WHERE id = $1 AND NOT ($2 = ANY(notifications_off))'
      : 'UPDATE users SET notifications_off = array_remove(notifications_off, $2) WHERE id = $1',
    [userId, key],
  )
  res.json(await stateOf(userId, kind))
})

export default router
