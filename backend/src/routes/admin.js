// Admin panel API — SRS module M16
// Moderators and admins review listings. Only admins manage users.
import { Router } from 'express'
import { z } from 'zod'
import { query, withTransaction } from '../db/pool.js'
import { ApiError } from '../middleware/errors.js'
import { requireAuth, requireRole, toPublicUser, USER_COLUMNS } from '../middleware/auth.js'
import { sendListingDecision } from '../services/notifier.js'
import { loadImages, toPublicProperty } from './properties.js'

const router = Router()
router.use(requireAuth, requireRole('admin', 'moderator'))

const PAGE_SIZE = 20
const PROPERTY_STATUSES = ['draft', 'in_review', 'live', 'rejected', 'sold', 'rented', 'expired']
const USER_ROLES = ['buyer', 'owner', 'builder', 'consultant', 'moderator', 'support', 'admin']

const uuid = z.uuid()
const pageSchema = z.coerce.number().int().min(1).max(10_000).default(1)
const searchSchema = z.string().trim().max(100).default('')

// Makes user-typed text safe to use inside a LIKE pattern
const likePattern = (text) => `%${text.replace(/[\\%_]/g, '\\$&')}%`

const logAction = (db, { adminId, action, targetType, targetId, note }) =>
  db.query(
    'INSERT INTO admin_actions (admin_id, action, target_type, target_id, note) VALUES ($1, $2, $3, $4, $5)',
    [adminId, action, targetType, targetId, note || null],
  )

const ownerOf = (row) => ({
  id: row.owner_id,
  name: [row.owner_first_name, row.owner_last_name].filter(Boolean).join(' '),
  email: row.owner_email,
  phone: row.owner_phone ? `${row.owner_country_code || ''} ${row.owner_phone}`.trim() : null,
  role: row.owner_role,
  emailVerified: row.owner_email_verified,
  phoneVerified: row.owner_phone_verified,
})

const PROPERTY_WITH_OWNER = `
  SELECT p.*,
         u.first_name AS owner_first_name, u.last_name AS owner_last_name, u.email AS owner_email,
         u.country_code AS owner_country_code, u.phone AS owner_phone, u.role AS owner_role,
         u.email_verified AS owner_email_verified, u.phone_verified AS owner_phone_verified
  FROM properties p JOIN users u ON u.id = p.owner_id`

/* ---------- Overview ---------- */

// GET /api/admin/stats
router.get('/stats', async (req, res) => {
  const [properties, users, today, inbox] = await Promise.all([
    query('SELECT status, count(*)::int AS count FROM properties GROUP BY status'),
    query('SELECT role, count(*)::int AS count FROM users GROUP BY role'),
    query(`SELECT
             (SELECT count(*)::int FROM users WHERE created_at >= date_trunc('day', now())) AS new_users,
             (SELECT count(*)::int FROM properties WHERE created_at >= date_trunc('day', now())) AS new_properties`),
    query(`SELECT
             (SELECT count(*)::int FROM contact_messages WHERE status = 'new') AS new_messages,
             (SELECT count(*)::int FROM newsletter_subscribers) AS subscribers,
             (SELECT count(*)::int FROM leads) AS leads`),
  ])
  const byStatus = Object.fromEntries(PROPERTY_STATUSES.map((s) => [s, 0]))
  properties.rows.forEach((r) => { byStatus[r.status] = r.count })
  const byRole = Object.fromEntries(USER_ROLES.map((r) => [r, 0]))
  users.rows.forEach((r) => { byRole[r.role] = r.count })

  res.json({
    properties: { total: Object.values(byStatus).reduce((a, b) => a + b, 0), byStatus },
    users: { total: Object.values(byRole).reduce((a, b) => a + b, 0), byRole },
    today: { newUsers: today.rows[0].new_users, newProperties: today.rows[0].new_properties },
    messages: { new: inbox.rows[0].new_messages, subscribers: inbox.rows[0].subscribers },
    leads: { total: inbox.rows[0].leads },
  })
})

/* ---------- Listings ---------- */

// GET /api/admin/properties?status=in_review&search=&page=1
router.get('/properties', async (req, res) => {
  const { status, search, page } = z
    .object({ status: z.enum([...PROPERTY_STATUSES, 'all']).default('in_review'), search: searchSchema, page: pageSchema })
    .parse(req.query)

  const where = []
  const params = []
  if (status !== 'all') {
    params.push(status)
    where.push(`p.status = $${params.length}`)
  }
  if (search) {
    params.push(likePattern(search))
    const n = params.length
    where.push(`(p.title ILIKE $${n} OR p.city ILIKE $${n} OR p.locality ILIKE $${n} OR p.pincode ILIKE $${n} OR u.email ILIKE $${n})`)
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : ''

  const total = await query(`SELECT count(*)::int AS count FROM properties p JOIN users u ON u.id = p.owner_id ${whereSql}`, params)
  // Oldest first in the review queue, so nobody waits too long; newest first elsewhere
  const order = status === 'in_review' ? 'p.created_at ASC' : 'p.created_at DESC'
  const { rows } = await query(
    `${PROPERTY_WITH_OWNER} ${whereSql} ORDER BY ${order} LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`,
    params,
  )
  const images = await loadImages(rows.map((r) => r.id))

  res.json({
    properties: rows.map((r) => ({ ...toPublicProperty(r, images.get(r.id)), owner: ownerOf(r) })),
    page,
    pageSize: PAGE_SIZE,
    total: total.rows[0].count,
  })
})

const findPropertyWithOwner = async (id) => {
  if (!uuid.safeParse(id).success) throw new ApiError(404, 'Property not found.', 'not_found')
  const { rows } = await query(`${PROPERTY_WITH_OWNER} WHERE p.id = $1`, [id])
  if (!rows[0]) throw new ApiError(404, 'Property not found.', 'not_found')
  return rows[0]
}

// GET /api/admin/properties/:id — everything about one listing, with its history
router.get('/properties/:id', async (req, res) => {
  const row = await findPropertyWithOwner(req.params.id)
  const images = await loadImages([row.id])
  const history = await query(
    `SELECT a.action, a.note, a.created_at, u.first_name, u.last_name
     FROM admin_actions a LEFT JOIN users u ON u.id = a.admin_id
     WHERE a.target_type = 'property' AND a.target_id = $1 ORDER BY a.created_at DESC`,
    [row.id],
  )
  res.json({
    property: { ...toPublicProperty(row, images.get(row.id)), owner: ownerOf(row) },
    history: history.rows.map((h) => ({
      action: h.action,
      note: h.note,
      at: h.created_at,
      by: [h.first_name, h.last_name].filter(Boolean).join(' ') || 'Deleted user',
    })),
  })
})

// Shared by approve and reject: only a listing that is waiting for review can be decided
const decide = async (req, res, { approved, reason }) => {
  const before = await findPropertyWithOwner(req.params.id)

  const updated = await withTransaction(async (client) => {
    const { rows } = await client.query(
      `UPDATE properties
       SET status = $1, rejection_reason = $2, reviewed_by = $3, reviewed_at = now(), updated_at = now(),
           published_at = CASE WHEN $1 = 'live' THEN now() ELSE published_at END
       WHERE id = $4 AND status = 'in_review'
       RETURNING id`,
      [approved ? 'live' : 'rejected', approved ? null : reason, req.user.id, before.id],
    )
    if (rows.length === 0) {
      throw new ApiError(409, `This listing is "${before.status.replace('_', ' ')}", not in review, so it cannot be ${approved ? 'approved' : 'rejected'}.`, 'not_in_review')
    }
    await logAction(client, {
      adminId: req.user.id,
      action: approved ? 'property.approve' : 'property.reject',
      targetType: 'property',
      targetId: before.id,
      note: reason,
    })
    return rows[0]
  })

  // Tell the owner. A failed email must not undo the decision.
  sendListingDecision({ to: before.owner_email, name: before.owner_first_name, title: before.title, approved, reason })
    .catch((err) => console.error('Could not send listing decision email:', err.message))

  const row = await findPropertyWithOwner(updated.id)
  const images = await loadImages([row.id])
  res.json({ property: { ...toPublicProperty(row, images.get(row.id)), owner: ownerOf(row) } })
}

// POST /api/admin/properties/:id/approve
router.post('/properties/:id/approve', (req, res) => decide(req, res, { approved: true }))

// POST /api/admin/properties/:id/reject  { reason }
router.post('/properties/:id/reject', (req, res) => {
  const { reason } = z
    .object({ reason: z.string().trim().min(5, 'Please give a reason of at least 5 characters, so the owner knows what to fix').max(500) })
    .parse(req.body)
  return decide(req, res, { approved: false, reason })
})

/* ---------- Messages from the contact page ---------- */

// GET /api/admin/messages?status=new&page=1
router.get('/messages', async (req, res) => {
  const { status, page } = z.object({ status: z.enum(['new', 'handled', 'all']).default('new'), page: pageSchema }).parse(req.query)
  const where = status === 'all' ? '' : 'WHERE status = $1'
  const params = status === 'all' ? [] : [status]
  const total = await query(`SELECT count(*)::int AS count FROM contact_messages ${where}`, params)
  const { rows } = await query(
    `SELECT id, kind, subject, name, email, phone, message, status, created_at AS "createdAt"
     FROM contact_messages ${where} ORDER BY created_at DESC LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`,
    params,
  )
  res.json({ messages: rows, page, pageSize: PAGE_SIZE, total: total.rows[0].count })
})

// POST /api/admin/messages/:id/status  { status: 'new' | 'handled' }
router.post('/messages/:id/status', async (req, res) => {
  if (!uuid.safeParse(req.params.id).success) throw new ApiError(404, 'Message not found.', 'not_found')
  const { status } = z.object({ status: z.enum(['new', 'handled']) }).parse(req.body)
  const { rows } = await query('UPDATE contact_messages SET status = $1 WHERE id = $2 RETURNING id, status', [status, req.params.id])
  if (!rows[0]) throw new ApiError(404, 'Message not found.', 'not_found')
  res.json({ message: rows[0] })
})

/* ---------- Users (admins only) ---------- */

// GET /api/admin/users?role=all&search=&page=1
router.get('/users', requireRole('admin'), async (req, res) => {
  const { role, search, page } = z
    .object({ role: z.enum([...USER_ROLES, 'all']).default('all'), search: searchSchema, page: pageSchema })
    .parse(req.query)

  const where = []
  const params = []
  if (role !== 'all') {
    params.push(role)
    where.push(`u.role = $${params.length}`)
  }
  if (search) {
    params.push(likePattern(search))
    const n = params.length
    where.push(`(u.email ILIKE $${n} OR u.phone ILIKE $${n} OR (u.first_name || ' ' || u.last_name) ILIKE $${n})`)
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : ''

  const total = await query(`SELECT count(*)::int AS count FROM users u ${whereSql}`, params)
  const { rows } = await query(
    `SELECT ${USER_COLUMNS.split(',').map((c) => `u.${c.trim()}`).join(', ')}, u.last_login_at,
            (SELECT count(*)::int FROM properties p WHERE p.owner_id = u.id) AS listing_count
     FROM users u ${whereSql} ORDER BY u.created_at DESC LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`,
    params,
  )

  res.json({
    users: rows.map((r) => ({ ...toPublicUser(r), status: r.status, lastLoginAt: r.last_login_at, listingCount: r.listing_count })),
    page,
    pageSize: PAGE_SIZE,
    total: total.rows[0].count,
  })
})

// POST /api/admin/users/:id/status  { status: 'active' | 'suspended', reason? }
router.post('/users/:id/status', requireRole('admin'), async (req, res) => {
  if (!uuid.safeParse(req.params.id).success) throw new ApiError(404, 'User not found.', 'not_found')
  const { status, reason } = z
    .object({ status: z.enum(['active', 'suspended']), reason: z.string().trim().max(500).optional() })
    .parse(req.body)

  if (req.params.id === req.user.id) {
    throw new ApiError(400, 'You cannot suspend your own account.', 'cannot_change_self')
  }
  const target = await query('SELECT id, role FROM users WHERE id = $1', [req.params.id])
  if (!target.rows[0]) throw new ApiError(404, 'User not found.', 'not_found')
  if (target.rows[0].role === 'admin') {
    throw new ApiError(403, 'Another admin account cannot be suspended from the panel.', 'cannot_change_admin')
  }

  const user = await withTransaction(async (client) => {
    const { rows } = await client.query(
      `UPDATE users SET status = $1, updated_at = now() WHERE id = $2 RETURNING ${USER_COLUMNS}`,
      [status, req.params.id],
    )
    await logAction(client, {
      adminId: req.user.id,
      action: status === 'suspended' ? 'user.suspend' : 'user.activate',
      targetType: 'user',
      targetId: req.params.id,
      note: reason,
    })
    return rows[0]
  })

  res.json({ user: { ...toPublicUser(user), status: user.status } })
})

export default router
