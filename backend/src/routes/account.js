import crypto from 'node:crypto'
// The signed-in person's own account: shortlist, enquiries sent, recently viewed,
// profile, password and account deletion — SRS module M8
import { Router } from 'express'
import bcrypt from 'bcryptjs'
import { z } from 'zod'
import { rateLimit } from 'express-rate-limit'
import config from '../config.js'
import { query } from '../db/pool.js'
import { ApiError } from '../middleware/errors.js'
import multer from 'multer'
import { saveUserLogo, deleteUserLogo } from '../services/storage.js'
import { NOTIFICATION_KINDS } from '../services/notifier.js'
import { requireAuth, toPublicUser, USER_COLUMNS } from '../middleware/auth.js'
import { clearSessionCookie, setSessionCookie } from '../services/tokens.js'
import { deviceName, isPhone } from '../services/sessions.js'
import { loadImages, toCard } from './properties.js'
import { cleanQuery, countNew, ALERT_FREQUENCIES } from '../services/savedSearches.js'
import { createOtp, verifyOtp } from '../services/otp.js'
import { unreadByLead } from './chats.js'
import { filesOfAccount, removeAccountFiles } from '../services/accountFiles.js'

const router = Router()
router.use(requireAuth)

const SHORTLIST_LIMIT = 200
const RECENT_LIMIT = 12
const BCRYPT_ROUNDS = 12
const STAFF_ROLES = ['admin', 'moderator', 'support']

const uuid = (value) => {
  const parsed = z.uuid().safeParse(value)
  if (!parsed.success) throw new ApiError(404, 'Property not found.', 'not_found')
  return parsed.data
}

// A listing can be shown only while it is live and its owner's account is active
const AVAILABLE = `(p.status = 'live' AND u.status = 'active')`

const cardsOf = async (rows) => {
  const images = await loadImages(rows.map((r) => r.id))
  return rows.map((r) => ({ ...toCard(r, images.get(r.id)), available: r.available }))
}

/* ---------- Shortlist ---------- */

// GET /api/me/shortlist/ids — which hearts to fill in on listing cards
router.get('/shortlist/ids', async (req, res) => {
  const { rows } = await query('SELECT property_id FROM shortlists WHERE user_id = $1', [req.user.id])
  res.json({ ids: rows.map((r) => r.property_id) })
})

// GET /api/me/shortlist — saved listings, newest first. Sold or removed-from-view ones
// stay in the list marked available: false, so the buyer knows what happened to them.
router.get('/shortlist', async (req, res) => {
  const { rows } = await query(
    `SELECT p.*, ${AVAILABLE} AS available, s.note AS saved_note
     FROM shortlists s JOIN properties p ON p.id = s.property_id JOIN users u ON u.id = p.owner_id
     WHERE s.user_id = $1 ORDER BY s.created_at DESC`,
    [req.user.id],
  )
  const cards = await cardsOf(rows)
  // The person's own private note on each saved property
  res.json({ properties: cards.map((card, i) => ({ ...card, note: rows[i].saved_note || '' })) })
})

/* Sharing the shortlist with family through a private link */
const shareLink = (token) => (token ? `${config.appUrl}/shortlist/${token}` : null)

// GET /api/me/shortlist/share — the link, or null when the shortlist is not shared
router.get('/shortlist/share', async (req, res) => {
  const { rows } = await query('SELECT shortlist_share_token FROM users WHERE id = $1', [req.user.id])
  res.json({ link: shareLink(rows[0].shortlist_share_token) })
})

// POST /api/me/shortlist/share — start sharing (or get the link that already exists)
router.post('/shortlist/share', async (req, res) => {
  const { rows } = await query(
    'UPDATE users SET shortlist_share_token = coalesce(shortlist_share_token, $2) WHERE id = $1 RETURNING shortlist_share_token',
    [req.user.id, crypto.randomBytes(16).toString('hex')],
  )
  res.json({ link: shareLink(rows[0].shortlist_share_token) })
})

// DELETE /api/me/shortlist/share — stop sharing: the old link stops working for everyone
router.delete('/shortlist/share', async (req, res) => {
  await query('UPDATE users SET shortlist_share_token = NULL WHERE id = $1', [req.user.id])
  res.json({ link: null })
})

// POST /api/me/shortlist/merge { ids } — right after signing in: the listings the person saved
// as a visitor join the account's shortlist. Ones already saved, no longer live, or over the
// limit are skipped without an error. Answers with the full list of saved ids.
router.post('/shortlist/merge', async (req, res) => {
  const data = z.object({ ids: z.array(z.string().uuid()).max(30) }).parse(req.body)
  const ids = [...new Set(data.ids)]
  let added = 0
  if (ids.length > 0) {
    // Oldest first, so the newest save ends up on top of the list
    const result = await query(
      `INSERT INTO shortlists (user_id, property_id, created_at)
       SELECT $1, p.id, now() + (t.position * interval '1 millisecond')
       FROM unnest($2::uuid[]) WITH ORDINALITY AS t(id, position)
            JOIN properties p ON p.id = t.id JOIN users u ON u.id = p.owner_id
       WHERE ${AVAILABLE}
       ORDER BY t.position
       LIMIT greatest(0, $3 - (SELECT count(*)::int FROM shortlists WHERE user_id = $1))
       ON CONFLICT DO NOTHING`,
      [req.user.id, ids, SHORTLIST_LIMIT],
    )
    added = result.rowCount
  }
  const { rows } = await query('SELECT property_id FROM shortlists WHERE user_id = $1', [req.user.id])
  res.json({ added, ids: rows.map((r) => r.property_id) })
})

// PUT /api/me/shortlist/:propertyId — save a live listing
router.put('/shortlist/:propertyId', async (req, res) => {
  const propertyId = uuid(req.params.propertyId)
  const found = await query(
    `SELECT 1 FROM properties p JOIN users u ON u.id = p.owner_id WHERE p.id = $1 AND ${AVAILABLE}`,
    [propertyId],
  )
  if (found.rows.length === 0) throw new ApiError(404, 'Property not found.', 'not_found')
  const count = await query('SELECT count(*)::int AS count FROM shortlists WHERE user_id = $1', [req.user.id])
  if (count.rows[0].count >= SHORTLIST_LIMIT) {
    throw new ApiError(409, `You can save up to ${SHORTLIST_LIMIT} listings. Remove some to add more.`, 'shortlist_full')
  }
  await query('INSERT INTO shortlists (user_id, property_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [req.user.id, propertyId])
  res.json({ saved: true })
})

// DELETE /api/me/shortlist/:propertyId
// PUT /api/me/shortlist/:propertyId/note  { note } — a private note on a saved property; empty removes it
router.put('/shortlist/:propertyId/note', async (req, res) => {
  const propertyId = uuid(req.params.propertyId)
  const data = z.object({ note: z.string().trim().max(500, 'Please keep the note under 500 characters') }).parse(req.body)
  const { rows } = await query('UPDATE shortlists SET note = $1 WHERE user_id = $2 AND property_id = $3 RETURNING note', [data.note || null, req.user.id, propertyId])
  if (!rows[0]) throw new ApiError(404, 'This property is not in your shortlist.', 'not_found')
  res.json({ note: rows[0].note || '' })
})

router.delete('/shortlist/:propertyId', async (req, res) => {
  await query('DELETE FROM shortlists WHERE user_id = $1 AND property_id = $2', [req.user.id, uuid(req.params.propertyId)])
  res.json({ saved: false })
})

/* ---------- Enquiries sent and recently viewed ---------- */

// GET /api/me/enquiries — every listing this person contacted, newest first.
// The lister's follow-up status and private notes are never included.
router.get('/enquiries', async (req, res) => {
  const { rows } = await query(
    `SELECT l.id AS lead_id, l.property_title, l.message, l.enquired_at, l.phone_viewed_at, l.whatsapp_at,
            l.created_at AS lead_created_at, l.updated_at AS lead_updated_at,
            (p.id IS NOT NULL AND ${AVAILABLE}) AS available, p.*,
            l.project_id AS lead_project_id, pr.name AS lead_project_name, pr.locality AS lead_project_locality, pr.city AS lead_project_city,
            (pr.status = 'live' AND pu.status = 'active') AS lead_project_available,
            (SELECT coalesce(thumb_url, url) FROM project_images i WHERE i.project_id = pr.id ORDER BY sort_order, created_at LIMIT 1) AS lead_project_cover
     FROM leads l LEFT JOIN properties p ON p.id = l.property_id LEFT JOIN users u ON u.id = p.owner_id
          LEFT JOIN projects pr ON pr.id = l.project_id LEFT JOIN users pu ON pu.id = pr.owner_id
     WHERE l.buyer_id = $1 ORDER BY l.updated_at DESC LIMIT 100`,
    [req.user.id],
  )
  const images = await loadImages(rows.filter((r) => r.id).map((r) => r.id))
  const unread = await unreadByLead(req.user.id, rows.map((r) => r.lead_id))
  res.json({
    enquiries: rows.map((r) => ({
      id: r.lead_id,
      // Messages from the lister this person has not opened yet
      unreadMessages: unread.get(r.lead_id) || 0,
      propertyTitle: r.property_title,
      message: r.message,
      enquiredAt: r.enquired_at,
      phoneViewedAt: r.phone_viewed_at,
      whatsappAt: r.whatsapp_at,
      createdAt: r.lead_created_at,
      updatedAt: r.lead_updated_at,
      available: r.available || r.lead_project_available === true,
      property: r.available ? toCard(r, images.get(r.id)) : null,
      // set instead of property when the enquiry was about a builder project as a whole
      project: r.lead_project_available
        ? { id: r.lead_project_id, name: r.lead_project_name, location: [r.lead_project_locality, r.lead_project_city].filter(Boolean).join(', '), coverThumb: r.lead_project_cover }
        : null,
    })),
  })
})

// GET /api/me/recent — the last listings this person opened that can still be shown
router.get('/recent', async (req, res) => {
  const { rows } = await query(
    `SELECT p.*, true AS available
     FROM recent_views v JOIN properties p ON p.id = v.property_id JOIN users u ON u.id = p.owner_id
     WHERE v.user_id = $1 AND ${AVAILABLE} ORDER BY v.viewed_at DESC LIMIT ${RECENT_LIMIT}`,
    [req.user.id],
  )
  res.json({ properties: await cardsOf(rows) })
})

// DELETE /api/me/recent — clear the history
router.delete('/recent', async (req, res) => {
  await query('DELETE FROM recent_views WHERE user_id = $1', [req.user.id])
  res.json({ message: 'History cleared.' })
})

/* ---------- Notifications (the bell) ---------- */

// GET /api/me/notifications?page=1 — newest first, with how many are still unread
router.get('/notifications', async (req, res) => {
  const page = /^[1-9]\d{0,2}$/.test(req.query.page || '') ? Number(req.query.page) : 1
  const size = 20
  const [list, counts] = await Promise.all([
    query(
      `SELECT id, title, body, link, read_at, created_at FROM notifications WHERE user_id = $1
       ORDER BY created_at DESC, id LIMIT ${size} OFFSET ${(page - 1) * size}`,
      [req.user.id],
    ),
    query('SELECT count(*)::int AS total, count(*) FILTER (WHERE read_at IS NULL)::int AS unread FROM notifications WHERE user_id = $1', [req.user.id]),
  ])
  res.json({
    notifications: list.rows.map((n) => ({ id: n.id, title: n.title, body: n.body, link: n.link, read: n.read_at !== null, createdAt: n.created_at })),
    unread: counts.rows[0].unread,
    total: counts.rows[0].total,
    page,
    pageSize: size,
  })
})

// POST /api/me/notifications/read  { ids: [...] } or { all: true }
router.post('/notifications/read', async (req, res) => {
  const data = z.object({ ids: z.array(z.uuid()).max(100).optional(), all: z.boolean().optional() }).parse(req.body || {})
  if (data.all) await query('UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL', [req.user.id])
  else if (data.ids?.length) await query('UPDATE notifications SET read_at = now() WHERE user_id = $1 AND id = ANY($2) AND read_at IS NULL', [req.user.id, data.ids])
  const { rows } = await query('SELECT count(*)::int AS unread FROM notifications WHERE user_id = $1 AND read_at IS NULL', [req.user.id])
  res.json({ unread: rows[0].unread })
})

/* ---------- Saved searches ---------- */

const SEARCH_LIMIT = 20
const toSearch = (row, newCount = 0) => ({
  id: row.id, name: row.name, query: row.query, alerts: row.alerts, frequency: row.frequency, newCount, createdAt: row.created_at,
})
const findSearch = async (req) => {
  const id = z.uuid().safeParse(req.params.id)
  const { rows } = id.success ? await query('SELECT * FROM saved_searches WHERE id = $1 AND user_id = $2', [id.data, req.user.id]) : { rows: [] }
  if (!rows[0]) throw new ApiError(404, 'Saved search not found.', 'not_found')
  return rows[0]
}

// GET /api/me/searches — with how many listings were added to each since it was last opened
router.get('/searches', async (req, res) => {
  const { rows } = await query('SELECT * FROM saved_searches WHERE user_id = $1 ORDER BY created_at DESC', [req.user.id])
  res.json({ searches: await Promise.all(rows.map(async (row) => toSearch(row, await countNew(row.query, row.last_seen_at)))) })
})

// POST /api/me/searches  { name, query } — query is the search page address after the "?"
router.post('/searches', async (req, res) => {
  const data = z
    .object({ name: z.string().trim().min(1, 'Please give this search a name').max(120), query: z.string().max(1500) })
    .parse(req.body)
  const saved = cleanQuery(data.query)
  if (!saved) throw new ApiError(400, 'Choose at least one filter before saving the search.', 'empty_search')
  const count = await query('SELECT count(*)::int AS count FROM saved_searches WHERE user_id = $1', [req.user.id])
  if (count.rows[0].count >= SEARCH_LIMIT) {
    throw new ApiError(409, `You can save up to ${SEARCH_LIMIT} searches. Delete one to add another.`, 'search_limit')
  }
  const { rows } = await query(
    `INSERT INTO saved_searches (user_id, name, query) VALUES ($1, $2, $3)
     ON CONFLICT (user_id, query) DO UPDATE SET name = EXCLUDED.name RETURNING *, (xmax = 0) AS created`,
    [req.user.id, data.name, saved],
  )
  res.status(rows[0].created ? 201 : 200).json({ search: toSearch(rows[0]) })
})

// PATCH /api/me/searches/:id  { name?, alerts?, frequency? }
router.patch('/searches/:id', async (req, res) => {
  const before = await findSearch(req)
  const data = z.object({ name: z.string().trim().min(1).max(120), alerts: z.boolean(), frequency: z.enum(ALERT_FREQUENCIES) }).partial().parse(req.body)
  const { rows } = await query(
    // Switching alerts on starts from now, so old listings are not emailed
    `UPDATE saved_searches SET name = $1, alerts = $2, frequency = $4, last_alert_at = CASE WHEN $2 AND NOT alerts THEN now() ELSE last_alert_at END
     WHERE id = $3 RETURNING *`,
    [data.name ?? before.name, data.alerts ?? before.alerts, before.id, data.frequency ?? before.frequency],
  )
  res.json({ search: toSearch(rows[0], await countNew(rows[0].query, rows[0].last_seen_at)) })
})

// POST /api/me/searches/:id/seen — the person opened the results, so nothing is "new" any more
router.post('/searches/:id/seen', async (req, res) => {
  const before = await findSearch(req)
  await query('UPDATE saved_searches SET last_seen_at = now() WHERE id = $1', [before.id])
  res.json({ search: toSearch(before, 0) })
})

// DELETE /api/me/searches/:id
router.delete('/searches/:id', async (req, res) => {
  const before = await findSearch(req)
  await query('DELETE FROM saved_searches WHERE id = $1', [before.id])
  res.json({ message: 'Saved search deleted.' })
})

/* ---------- Profile, password, delete account ---------- */

const name = (label, min = 1) => z.string().trim().min(min, `${label} is required`).max(60)

// PATCH /api/me/profile — name only. Email and phone are sign-in details that were
// ---------------------------------------------------------------------------
// Notification settings: which alerts arrive by email and in the bell
// ---------------------------------------------------------------------------
const SETTING_KEYS = NOTIFICATION_KINDS.flatMap((kind) => [`${kind}.email`, `${kind}.bell`])

// GET /api/me/notification-settings — what is switched off, e.g. ["searches.email"]
router.get('/notification-settings', async (req, res) => {
  const { rows } = await query('SELECT notifications_off FROM users WHERE id = $1', [req.user.id])
  res.json({ off: rows[0].notifications_off, kinds: NOTIFICATION_KINDS })
})

// PUT /api/me/notification-settings  { off: ["searches.email", ...] } — replaces the whole list
router.put('/notification-settings', async (req, res) => {
  const { off } = z.object({ off: z.array(z.enum(SETTING_KEYS)).max(SETTING_KEYS.length) }).parse(req.body)
  const unique = [...new Set(off)]
  await query('UPDATE users SET notifications_off = $1 WHERE id = $2', [unique, req.user.id])
  res.json({ off: unique, kinds: NOTIFICATION_KINDS })
})

// verified at sign-up, so they are not changed here.
router.patch('/profile', async (req, res) => {
  const data = z
    .object({ firstName: name('First name'), middleName: z.string().trim().max(60).optional().default(''), lastName: name('Last name') })
    .parse(req.body)
  const { rows } = await query(
    `UPDATE users SET first_name = $1, middle_name = $2, last_name = $3, updated_at = now() WHERE id = $4 RETURNING ${USER_COLUMNS}`,
    [data.firstName, data.middleName || null, data.lastName, req.user.id],
  )
  res.json({ user: toPublicUser(rows[0]) })
})

// ---------------------------------------------------------------------------
// Business profile: what builders and consultants show on their public page
// ---------------------------------------------------------------------------
const BUSINESS_ROLES = ['builder', 'consultant']
const businessOnly = (req, res, next) =>
  BUSINESS_ROLES.includes(req.user.role) ? next() : next(new ApiError(403, 'Only builders and consultants have a business profile.', 'forbidden'))
const toBusiness = (row) => ({ companyName: row.company_name || '', about: row.about || '', reraNumber: row.rera_number || '', logo: row.logo_url || null })
const BUSINESS_COLUMNS = 'company_name, about, rera_number, logo_url'

// GET /api/me/business
router.get('/business', businessOnly, async (req, res) => {
  const { rows } = await query(`SELECT ${BUSINESS_COLUMNS} FROM users WHERE id = $1`, [req.user.id])
  res.json({ business: toBusiness(rows[0]), profilePath: `/lister/${req.user.id}` })
})

// PUT /api/me/business  { companyName, about, reraNumber } — empty text clears a field
router.put('/business', businessOnly, async (req, res) => {
  const data = z
    .object({
      companyName: z.string().trim().max(100, 'Please keep the company name under 100 characters').default(''),
      about: z.string().trim().max(800, 'Please keep "About" under 800 characters').default(''),
      reraNumber: z.string().trim().max(60, 'That RERA number is too long').regex(/^[A-Za-z0-9 /\-]*$/, 'A RERA number has only letters, digits, spaces, "/" and "-"').default(''),
    })
    .parse(req.body)
  const { rows } = await query(
    `UPDATE users SET company_name = $1, about = $2, rera_number = $3, updated_at = now() WHERE id = $4 RETURNING ${BUSINESS_COLUMNS}`,
    [data.companyName || null, data.about || null, data.reraNumber || null, req.user.id],
  )
  res.json({ business: toBusiness(rows[0]) })
})

const logoUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: config.maxImageSizeMb * 1024 * 1024, files: 1 } })
// POST /api/me/business/logo — multipart form: image (one file)
router.post('/business/logo', businessOnly, (req, res, next) => {
  logoUpload.single('image')(req, res, (err) => {
    if (!err) return next()
    next(new ApiError(400, err.code === 'LIMIT_FILE_SIZE' ? `The picture must be ${config.maxImageSizeMb} MB or smaller.` : 'The upload could not be read. Please try again.', 'upload_failed'))
  })
}, async (req, res) => {
  if (!req.file) throw new ApiError(400, 'Please choose a picture.', 'no_files')
  const url = await saveUserLogo(req.user.id, req.file.buffer)
  if (!url) throw new ApiError(400, 'That file is not a JPG, PNG or WebP picture.', 'bad_image')
  const { rows } = await query(`UPDATE users SET logo_url = $1, updated_at = now() WHERE id = $2 RETURNING ${BUSINESS_COLUMNS}`, [url, req.user.id])
  res.json({ business: toBusiness(rows[0]) })
})

// DELETE /api/me/business/logo
router.delete('/business/logo', businessOnly, async (req, res) => {
  await deleteUserLogo(req.user.id)
  const { rows } = await query(`UPDATE users SET logo_url = NULL, updated_at = now() WHERE id = $1 RETURNING ${BUSINESS_COLUMNS}`, [req.user.id])
  res.json({ business: toBusiness(rows[0]) })
})

// Passwords and one-time codes are asked for below, so guessing them is slowed down
const passwordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => config.env === 'test',
  keyGenerator: (req) => `password:${req.user.id}`,
  message: { error: { message: 'Too many attempts. Please try again in a few minutes.', code: 'rate_limited' } },
})

/* Verifying the account's own email or phone after sign-up */

const channelSchema = z.object({ channel: z.enum(['email', 'phone'], { message: 'Choose email or phone' }) })
// What the code is sent to, and the column that records it as verified
const verifyTarget = (user, channel) => {
  if (channel === 'email') return { target: user.email, column: 'email_verified', done: user.email_verified }
  if (!user.phone) throw new ApiError(400, 'There is no phone number on this account.', 'no_phone')
  return { target: `${user.country_code}${user.phone}`, column: 'phone_verified', done: user.phone_verified }
}

// POST /api/me/verify/send  { channel: 'email' | 'phone' } — sends a 6-digit code to the account's own email or phone
router.post('/verify/send', passwordLimiter, async (req, res) => {
  const { channel } = channelSchema.parse(req.body)
  const { target, done } = verifyTarget(req.user, channel)
  if (done) throw new ApiError(409, `Your ${channel} is already verified.`, 'already_verified')
  const code = await createOtp({ target, channel: channel === 'phone' ? 'sms' : 'email', purpose: 'verify' })
  res.json({
    message: channel === 'email' ? 'A code has been sent to your email.' : 'A code has been sent to your phone.',
    ...(config.otpDevMode ? { devCode: code } : {}),
  })
})

// POST /api/me/verify  { channel, code }
router.post('/verify', passwordLimiter, async (req, res) => {
  const { channel, code } = channelSchema.extend({ code: z.string().trim().regex(/^\d{6}$/, 'Please enter the 6-digit code') }).parse(req.body)
  const { target, column } = verifyTarget(req.user, channel)
  await verifyOtp({ target, purpose: 'verify', code })
  const { rows } = await query(`UPDATE users SET ${column} = true, updated_at = now() WHERE id = $1 RETURNING ${USER_COLUMNS}`, [req.user.id])
  res.json({ user: toPublicUser(rows[0]) })
})

const checkPassword = async (userId, password) => {
  const { rows } = await query('SELECT password_hash FROM users WHERE id = $1', [userId])
  if (!(await bcrypt.compare(password, rows[0].password_hash))) {
    throw new ApiError(400, 'Your current password is not correct.', 'wrong_password')
  }
}

// POST /api/me/password  { currentPassword, newPassword } — other devices are signed out; this one stays signed in
router.post('/password', passwordLimiter, async (req, res) => {
  const data = z
    .object({
      currentPassword: z.string().min(1, 'Please enter your current password'),
      newPassword: z.string().min(8, 'Password must be at least 8 characters').max(72, 'Password must be at most 72 characters'),
    })
    .parse(req.body)
  await checkPassword(req.user.id, data.currentPassword)
  await query(
    `UPDATE users SET password_hash = $1, updated_at = now(), sessions_valid_from = date_trunc('second', now()) WHERE id = $2`,
    [await bcrypt.hash(data.newPassword, BCRYPT_ROUNDS), req.user.id],
  )
  await query('DELETE FROM user_sessions WHERE user_id = $1 AND id IS DISTINCT FROM $2', [req.user.id, req.sessionId || null])
  setSessionCookie(res, req.user, req.sessionId)
  // Any reset links emailed earlier stop working
  await query('UPDATE password_resets SET used_at = now() WHERE user_id = $1 AND used_at IS NULL', [req.user.id])
  res.json({ message: 'Your password has been changed.' })
})

/* ---------- Signed-in devices (F1.8) ---------- */

// GET /api/me/sessions — where this account is signed in, this device first
router.get('/sessions', async (req, res) => {
  const { rows } = await query('SELECT id, user_agent, ip, created_at, last_seen_at FROM user_sessions WHERE user_id = $1 ORDER BY last_seen_at DESC', [req.user.id])
  const devices = rows.map((r) => ({
    id: r.id, device: deviceName(r.user_agent), phone: isPhone(r.user_agent), ip: r.ip,
    signedInAt: r.created_at, lastSeenAt: r.last_seen_at, current: r.id === req.sessionId,
  }))
  res.set('Cache-Control', 'no-store')
  res.json({ devices: [...devices.filter((d) => d.current), ...devices.filter((d) => !d.current)] })
})

// POST /api/me/sessions/sign-out-others — every other device is signed out; this one stays
router.post('/sessions/sign-out-others', async (req, res) => {
  const { rowCount } = await query('DELETE FROM user_sessions WHERE user_id = $1 AND id IS DISTINCT FROM $2', [req.user.id, req.sessionId || null])
  // Also ends sign-ins made before devices were recorded; this device gets a fresh cookie
  await query(`UPDATE users SET sessions_valid_from = date_trunc('second', now()) WHERE id = $1`, [req.user.id])
  setSessionCookie(res, req.user, req.sessionId)
  res.json({ message: rowCount ? `Signed out of ${rowCount} other ${rowCount === 1 ? 'device' : 'devices'}.` : 'No other device was signed in.' })
})

// DELETE /api/me/sessions/:id — signs one other device out
router.delete('/sessions/:id', async (req, res) => {
  if (!z.uuid().safeParse(req.params.id).success) throw new ApiError(404, 'That device is not signed in any more.', 'not_found')
  if (req.params.id === req.sessionId) throw new ApiError(400, 'This is the device you are using. Use Logout to sign out here.', 'current_device')
  const { rowCount } = await query('DELETE FROM user_sessions WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id])
  if (!rowCount) throw new ApiError(404, 'That device is not signed in any more.', 'not_found')
  res.json({ message: 'That device has been signed out.' })
})

/* ---------- Download my data ---------- */

// One download every few minutes is plenty, and it keeps the database from being asked too often
const exportLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => config.env === 'test',
  keyGenerator: (req) => `export:${req.user.id}`,
  message: { error: { message: 'You have downloaded your data several times. Please try again in a few minutes.', code: 'too_many_requests' } },
})

// GET /api/me/export — everything the site holds about the signed-in person, as one file (F1.7).
// It holds their own things only: never the password, sign-in secrets, an owner's private notes
// about them, or the contact details of other people.
router.get('/export', exportLimiter, async (req, res) => {
  const id = req.user.id
  const rowsOf = async (sql) => (await query(sql, [id])).rows
  const [account, listings, projects, saved, enquiries, visits, searches, requirements, reviews, reports, recent, notifications, messages, areaReviews] = await Promise.all([
    rowsOf(`SELECT first_name, middle_name, last_name, email, country_code, phone, role, email_verified, phone_verified,
                   company_name, about, rera_number, notifications_off, (totp_enabled_at IS NOT NULL) AS two_step_login,
                   created_at, last_login_at FROM users WHERE id = $1`),
    rowsOf(`SELECT title, listing_for, category, sub_type, description, city, locality, pincode, price_amount AS price, status,
                   views, created_at, published_at FROM properties WHERE owner_id = $1 ORDER BY created_at`),
    rowsOf('SELECT name, builder_name, city, locality, stage, status, created_at FROM projects WHERE owner_id = $1 ORDER BY created_at'),
    rowsOf(`SELECT p.title, s.note, s.created_at AS saved_at FROM shortlists s JOIN properties p ON p.id = s.property_id WHERE s.user_id = $1 ORDER BY s.created_at`),
    rowsOf(`SELECT property_title, message, enquired_at, phone_viewed_at, whatsapp_at, created_at FROM leads WHERE buyer_id = $1 ORDER BY created_at`),
    rowsOf('SELECT property_title, visit_at, note, status, created_at FROM visits WHERE buyer_id = $1 ORDER BY created_at'),
    rowsOf('SELECT name, query, alerts, frequency, created_at FROM saved_searches WHERE user_id = $1 ORDER BY created_at'),
    rowsOf('SELECT listing_for, category, city, locality, bedrooms, budget_max, note, status, created_at FROM requirements WHERE user_id = $1 ORDER BY created_at'),
    rowsOf(`SELECT trim(u.first_name || ' ' || u.last_name) AS about, r.rating, r.comment, r.status, r.created_at
            FROM lister_reviews r JOIN users u ON u.id = r.lister_id WHERE r.author_id = $1 ORDER BY r.created_at`),
    rowsOf(`SELECT p.title AS property_title, r.reason, r.details, r.status, r.created_at
            FROM property_reports r LEFT JOIN properties p ON p.id = r.property_id WHERE r.reporter_id = $1 ORDER BY r.created_at`),
    rowsOf('SELECT p.title, v.viewed_at FROM recent_views v JOIN properties p ON p.id = v.property_id WHERE v.user_id = $1 ORDER BY v.viewed_at'),
    rowsOf('SELECT title, body, created_at, read_at FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 500'),
    // Only what this person wrote: the other person's messages are theirs
    rowsOf(`SELECT l.property_title AS about, m.body, m.created_at FROM lead_messages m JOIN leads l ON l.id = m.lead_id WHERE m.sender_id = $1 ORDER BY m.created_at`),
    rowsOf('SELECT locality, city, rating, connection, good, bad, status, created_at FROM area_reviews WHERE author_id = $1 ORDER BY created_at'),
  ])
  const file = {
    about_this_file: 'Everything Nestnbest holds about your account. Your password and sign-in secrets are never included.',
    downloaded_at: new Date().toISOString(),
    account: account[0],
    my_listings: listings,
    my_projects: projects,
    saved_properties: saved,
    enquiries_i_sent: enquiries,
    visits_i_asked_for: visits,
    saved_searches: searches,
    my_requirements: requirements,
    reviews_i_wrote: reviews,
    locality_reviews_i_wrote: areaReviews,
    messages_i_sent: messages,
    listings_i_reported: reports,
    recently_viewed: recent,
    notifications,
  }
  res.set({
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Disposition': 'attachment; filename="nestnbest-my-data.json"',
    'Cache-Control': 'no-store',
  })
  res.send(JSON.stringify(file, null, 2))
})

// POST /api/me/delete  { password } — removes the account for good, with its listings,
// photos, shortlist and enquiries. Team accounts are removed by an admin instead.
router.post('/delete', passwordLimiter, async (req, res) => {
  const data = z.object({ password: z.string().min(1, 'Please enter your password') }).parse(req.body)
  if (STAFF_ROLES.includes(req.user.role)) {
    throw new ApiError(403, 'Team accounts cannot be deleted here. Please ask an admin.', 'forbidden')
  }
  await checkPassword(req.user.id, data.password)
  // Noted first: once the account is gone, nothing says which files were theirs
  const files = await filesOfAccount(req.user.id)
  await query('DELETE FROM users WHERE id = $1', [req.user.id])
  await removeAccountFiles(files)
  clearSessionCookie(res)
  res.json({ message: 'Your account has been deleted.' })
})

export default router
