// The lister's leads inbox — SRS F7.7 and F7.8.
// A lead is one buyer on one listing; the owner sets a status and keeps private notes.
import { responseOf } from '../services/responseTime.js'
import { unreadByLead } from './chats.js'
import { toCallback } from './leads.js'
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
  SELECT l.*, b.email AS buyer_email, (l.follow_up_on <= (now() AT TIME ZONE 'Asia/Kolkata')::date AND l.status NOT IN ('closed', 'lost')) AS follow_up_due,
         EXISTS (SELECT 1 FROM user_blocks ub WHERE ub.blocker_id = l.owner_id AND ub.blocked_id = l.buyer_id) AS buyer_blocked,
         p.category, p.listing_for, p.status AS property_status, p.title AS current_title,
         pr.name AS project_name, pr.status AS project_status,
         tm.name AS member_name, tm.phone AS member_phone
  FROM leads l
  LEFT JOIN team_members tm ON tm.id = l.assigned_to
  JOIN users b ON b.id = l.buyer_id
  LEFT JOIN properties p ON p.id = l.property_id
  LEFT JOIN projects pr ON pr.id = l.project_id`

// Today's date in India, where the listers are
const TODAY = `(now() AT TIME ZONE 'Asia/Kolkata')::date`
// A follow-up is due when its day has come and the lead is still open
const DUE = `l.follow_up_on <= ${TODAY} AND l.status NOT IN ('closed', 'lost')`
const dayOf = (date) => (date instanceof Date ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}` : date || null)

const toLead = (row) => ({
  id: row.id,
  status: row.status,
  notes: row.notes || '',
  message: row.message,
  buyer: { name: row.buyer_name, phone: row.buyer_phone, email: row.buyer_email },
  // This lister has blocked the person: nothing new from them arrives
  blocked: row.buyer_blocked,
  // The person of the lister's team who follows this lead up, if any
  assignedTo: row.assigned_to && row.member_name ? { id: row.assigned_to, name: row.member_name, phone: row.member_phone } : null,
  enquiredAt: row.enquired_at,
  phoneViewedAt: row.phone_viewed_at,
  whatsappAt: row.whatsapp_at,
  brochureAt: row.brochure_at,
  // The buyer asked to be called back (F7.5); doneAt is set once the lister marks the call as made
  callback: toCallback(row),
  // The day the lister chose to follow this lead up (YYYY-MM-DD), and whether that day has come
  followUpOn: dayOf(row.follow_up_on),
  followUpDue: Boolean(row.follow_up_due),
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

// GET /api/leads?status=all&page=1 — my leads, the most recently active first.
// due=1 keeps only the leads whose follow-up day has come, the longest overdue first.
router.get('/', async (req, res) => {
  const { status, page, member, due } = z
    .object({
      status: z.enum([...LEAD_STATUSES, 'all']).default('all'), page: z.coerce.number().int().min(1).max(10_000).default(1),
      // One person of the team, or 'none' for the leads given to nobody
      member: z.uuid().or(z.literal('none')).optional(),
      due: z.enum(['1']).optional(),
    })
    .parse(req.query)
  const mine = member === 'none' ? 'AND assigned_to IS NULL' : member ? 'AND assigned_to = $2' : ''

  const byStatus = await query(`SELECT status, count(*)::int AS count FROM leads WHERE owner_id = $1 ${mine} GROUP BY status`, member && member !== 'none' ? [req.user.id, member] : [req.user.id])
  const counts = Object.fromEntries(LEAD_STATUSES.map((s) => [s, 0]))
  byStatus.rows.forEach((r) => { counts[r.status] = r.count })
  counts.all = Object.values(counts).reduce((a, b) => a + b, 0)
  const dueCount = (await query(`SELECT count(*)::int AS count FROM leads l WHERE l.owner_id = $1 ${mine.replace(/assigned_to/g, 'l.assigned_to')} AND ${DUE}`, member && member !== 'none' ? [req.user.id, member] : [req.user.id])).rows[0].count

  const params = [req.user.id]
  const where = ['l.owner_id = $1']
  if (status !== 'all') { params.push(status); where.push(`l.status = $${params.length}`) }
  if (member === 'none') where.push('l.assigned_to IS NULL')
  else if (member) { params.push(member); where.push(`l.assigned_to = $${params.length}`) }
  if (due) where.push(DUE)
  const total = due ? (await query(`SELECT count(*)::int AS count FROM leads l WHERE ${where.join(' AND ')}`, params)).rows[0].count : counts[status]
  const { rows } = await query(
    `${SELECT} WHERE ${where.join(' AND ')}
     ORDER BY ${due ? 'l.follow_up_on, ' : ''}l.updated_at DESC, l.id LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`,
    params,
  )
  const unread = await unreadByLead(req.user.id, rows.map((r) => r.id))
  res.json({
    leads: rows.map((r) => ({ ...toLead(r), unreadMessages: unread.get(r.id) || 0 })),
    counts, dueCount, total, page, pageSize: PAGE_SIZE, response: await responseOf(req.user.id),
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
  { title: 'Given to', value: (r) => r.member_name },
  { title: 'Follow up on', value: (r) => dayOf(r.follow_up_on) },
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

// PATCH /api/leads/:id  { status?, notes?, assignedTo?, callbackDone?, followUpOn? }
router.patch('/:id', async (req, res) => {
  if (!z.uuid().safeParse(req.params.id).success) throw new ApiError(404, 'Lead not found.', 'not_found')
  const data = z
    .object({
      status: z.enum(LEAD_STATUSES).optional(), notes: z.string().trim().max(2000, 'Please keep notes under 2000 characters').optional(),
      // A person of my team, or null to take the lead back
      assignedTo: z.uuid().nullable().optional(),
      // true: I made the call the buyer asked for; false: not yet after all
      callbackDone: z.boolean().optional(),
      // The day to be reminded about this lead (YYYY-MM-DD, today up to a year ahead), or null for no reminder
      followUpOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Please choose a date').refine((d) => !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d, 'Please choose a date').nullable().optional(),
    })
    .refine((d) => d.status !== undefined || d.notes !== undefined || d.assignedTo !== undefined || d.callbackDone !== undefined || d.followUpOn !== undefined, 'Nothing to change')
    .parse(req.body)
  if (data.assignedTo) {
    const member = await query('SELECT 1 FROM team_members WHERE id = $1 AND owner_id = $2', [data.assignedTo, req.user.id])
    if (!member.rows[0]) throw new ApiError(400, 'This person is not in your team.', 'not_in_team')
  }

  if (data.followUpOn) {
    const range = (await query(`SELECT $1::date >= ${TODAY} AS not_past, $1::date <= ${TODAY} + 366 AS soon_enough`, [data.followUpOn])).rows[0]
    if (!range.not_past) throw new ApiError(400, 'Please choose today or a later day.', 'validation_error', { followUpOn: 'Please choose today or a later day.' })
    if (!range.soon_enough) throw new ApiError(400, 'Please choose a day within one year.', 'validation_error', { followUpOn: 'Please choose a day within one year.' })
  }

  // updated_at is left alone: it orders the inbox by what the buyer did last, not by the owner's own notes
  const updated = await query(
    `UPDATE leads SET
       -- The first time a lead leaves "New" is when the lister answered it
       -- ...and so is calling back a lead that is still "New", which also moves it to "Contacted"
       first_response_at = CASE WHEN first_response_at IS NULL AND status = 'new' AND (($1::text IS NOT NULL AND $1::text <> 'new') OR ($7::boolean IS TRUE AND callback_at IS NOT NULL)) THEN now() ELSE first_response_at END,
       status = CASE WHEN $1::text IS NOT NULL THEN $1::text WHEN $7::boolean IS TRUE AND callback_at IS NOT NULL AND status = 'new' THEN 'contacted' ELSE status END,
       callback_done_at = CASE WHEN callback_at IS NULL OR $7::boolean IS NULL THEN callback_done_at WHEN $7::boolean THEN coalesce(callback_done_at, now()) ELSE NULL END,
       follow_up_on = CASE WHEN $8::boolean THEN $9::date ELSE follow_up_on END,
       -- A changed day is reminded about afresh
       follow_up_reminded_for = CASE WHEN $8::boolean AND $9::date IS DISTINCT FROM follow_up_on THEN NULL ELSE follow_up_reminded_for END,
       notes = coalesce($2, notes),
       assigned_to = CASE WHEN $5::boolean THEN $6::uuid ELSE assigned_to END
     WHERE id = $3 AND owner_id = $4 RETURNING id`,
    [data.status ?? null, data.notes ?? null, req.params.id, req.user.id, data.assignedTo !== undefined, data.assignedTo ?? null, data.callbackDone ?? null, data.followUpOn !== undefined, data.followUpOn ?? null],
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
