// The lister's leads inbox — SRS F7.7 and F7.8.
// A lead is one buyer on one listing; the owner sets a status and keeps private notes.
import { responseOf } from '../services/responseTime.js'
import { unreadByLead } from './chats.js'
import { Router } from 'express'
import { z } from 'zod'
import { query } from '../db/pool.js'
import { ApiError } from '../middleware/errors.js'
import { requireAuth } from '../middleware/auth.js'
import { sendCsv, plainPhone, EXPORT_LIMIT } from '../services/csv.js'

const router = Router()
router.use(requireAuth)

const PAGE_SIZE = 20
export const LEAD_STATUSES = ['new', 'contacted', 'visit_planned', 'closed', 'lost']

const SELECT = `
  SELECT l.*, b.email AS buyer_email,
         EXISTS (SELECT 1 FROM user_blocks ub WHERE ub.blocker_id = l.owner_id AND ub.blocked_id = l.buyer_id) AS buyer_blocked,
         p.category, p.listing_for, p.status AS property_status, p.title AS current_title,
         pr.name AS project_name, pr.status AS project_status
  FROM leads l
  JOIN users b ON b.id = l.buyer_id
  LEFT JOIN properties p ON p.id = l.property_id
  LEFT JOIN projects pr ON pr.id = l.project_id`

const toLead = (row) => ({
  id: row.id,
  status: row.status,
  notes: row.notes || '',
  message: row.message,
  buyer: { name: row.buyer_name, phone: row.buyer_phone, email: row.buyer_email },
  // This lister has blocked the person: nothing new from them arrives
  blocked: row.buyer_blocked,
  enquiredAt: row.enquired_at,
  phoneViewedAt: row.phone_viewed_at,
  whatsappAt: row.whatsapp_at,
  brochureAt: row.brochure_at,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  // null when the listing was deleted; the title is kept either way
  property: row.property_id
    ? { id: row.property_id, title: row.current_title, category: row.category, listingFor: row.listing_for, status: row.property_status }
    : null,
  // set instead of property when the enquiry was about a builder project as a whole
  project: row.project_id ? { id: row.project_id, name: row.project_name, status: row.project_status } : null,
  propertyTitle: row.current_title || row.project_name || row.property_title,
})

// GET /api/leads?status=all&page=1 — my leads, the most recently active first
router.get('/', async (req, res) => {
  const { status, page } = z
    .object({ status: z.enum([...LEAD_STATUSES, 'all']).default('all'), page: z.coerce.number().int().min(1).max(10_000).default(1) })
    .parse(req.query)

  const byStatus = await query('SELECT status, count(*)::int AS count FROM leads WHERE owner_id = $1 GROUP BY status', [req.user.id])
  const counts = Object.fromEntries(LEAD_STATUSES.map((s) => [s, 0]))
  byStatus.rows.forEach((r) => { counts[r.status] = r.count })
  counts.all = Object.values(counts).reduce((a, b) => a + b, 0)

  const params = [req.user.id]
  if (status !== 'all') params.push(status)
  const { rows } = await query(
    `${SELECT} WHERE l.owner_id = $1 ${status === 'all' ? '' : 'AND l.status = $2'}
     ORDER BY l.updated_at DESC, l.id LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`,
    params,
  )
  const unread = await unreadByLead(req.user.id, rows.map((r) => r.id))
  res.json({
    leads: rows.map((r) => ({ ...toLead(r), unreadMessages: unread.get(r.id) || 0 })),
    counts, total: counts[status], page, pageSize: PAGE_SIZE, response: await responseOf(req.user.id),
  })
})

const STATUS_LABELS = { new: 'New', contacted: 'Contacted', visit_planned: 'Visit planned', closed: 'Deal closed', lost: 'Not interested' }
const LEAD_COLUMNS = [
  { title: 'Buyer name', value: (r) => r.buyer_name },
  { title: 'Phone', value: (r) => plainPhone(r.buyer_phone) },
  { title: 'Email', value: (r) => r.buyer_email },
  { title: 'Listing', value: (r) => r.current_title || r.project_name || r.property_title },
  { title: 'Status', value: (r) => STATUS_LABELS[r.status] || r.status },
  { title: 'Message', value: (r) => r.message },
  { title: 'Your notes', value: (r) => r.notes },
  { title: 'First contact', value: (r) => r.created_at },
  { title: 'Sent enquiry', value: (r) => r.enquired_at },
  { title: 'Saw phone number', value: (r) => r.phone_viewed_at },
  { title: 'Opened WhatsApp', value: (r) => r.whatsapp_at },
  { title: 'Downloaded brochure', value: (r) => r.brochure_at },
]

// GET /api/leads/export.csv?status=all — my leads as a file for Excel
router.get('/export.csv', async (req, res) => {
  const { status } = z.object({ status: z.enum([...LEAD_STATUSES, 'all']).default('all') }).parse(req.query)
  const params = [req.user.id]
  if (status !== 'all') params.push(status)
  const { rows } = await query(
    `${SELECT} WHERE l.owner_id = $1 ${status === 'all' ? '' : 'AND l.status = $2'}
     ORDER BY l.created_at DESC, l.id LIMIT ${EXPORT_LIMIT}`,
    params,
  )
  sendCsv(res, 'leads', LEAD_COLUMNS, rows)
})

// PATCH /api/leads/:id  { status?, notes? }
router.patch('/:id', async (req, res) => {
  if (!z.uuid().safeParse(req.params.id).success) throw new ApiError(404, 'Lead not found.', 'not_found')
  const data = z
    .object({ status: z.enum(LEAD_STATUSES).optional(), notes: z.string().trim().max(2000, 'Please keep notes under 2000 characters').optional() })
    .refine((d) => d.status !== undefined || d.notes !== undefined, 'Nothing to change')
    .parse(req.body)

  // updated_at is left alone: it orders the inbox by what the buyer did last, not by the owner's own notes
  const updated = await query(
    `UPDATE leads SET
       -- The first time a lead leaves "New" is when the lister answered it
       first_response_at = CASE WHEN first_response_at IS NULL AND status = 'new' AND $1::text IS NOT NULL AND $1::text <> 'new' THEN now() ELSE first_response_at END,
       status = coalesce($1::text, status), notes = coalesce($2, notes)
     WHERE id = $3 AND owner_id = $4 RETURNING id`,
    [data.status ?? null, data.notes ?? null, req.params.id, req.user.id],
  )
  if (!updated.rows[0]) throw new ApiError(404, 'Lead not found.', 'not_found')
  const { rows } = await query(`${SELECT} WHERE l.id = $1`, [req.params.id])
  res.json({ lead: toLead(rows[0]) })
})

// POST /api/leads/:id/block — stop the person behind this lead from contacting me again
// DELETE /api/leads/:id/block — let them contact me again
const ownLead = async (req) => {
  if (!z.uuid().safeParse(req.params.id).success) throw new ApiError(404, 'Lead not found.', 'not_found')
  const { rows } = await query('SELECT id, buyer_id FROM leads WHERE id = $1 AND owner_id = $2', [req.params.id, req.user.id])
  if (!rows[0]) throw new ApiError(404, 'Lead not found.', 'not_found')
  return rows[0]
}
router.post('/:id/block', async (req, res) => {
  const lead = await ownLead(req)
  await query('INSERT INTO user_blocks (blocker_id, blocked_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [req.user.id, lead.buyer_id])
  const { rows } = await query(`${SELECT} WHERE l.id = $1`, [lead.id])
  res.json({ lead: toLead(rows[0]), message: 'Blocked. This person cannot contact you again.' })
})
router.delete('/:id/block', async (req, res) => {
  const lead = await ownLead(req)
  await query('DELETE FROM user_blocks WHERE blocker_id = $1 AND blocked_id = $2', [req.user.id, lead.buyer_id])
  const { rows } = await query(`${SELECT} WHERE l.id = $1`, [lead.id])
  res.json({ lead: toLead(rows[0]), message: 'Unblocked.' })
})

export default router
