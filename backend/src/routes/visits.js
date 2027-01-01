// Visit booking — SRS module M9.
// A buyer asks to see a live listing at a date and time. The lister confirms, declines or suggests
// another time; the buyer accepts the new time or cancels. Both are emailed at every step.
import { Router } from 'express'
import { z } from 'zod'
import config from '../config.js'
import { query, withTransaction } from '../db/pool.js'
import { ApiError } from '../middleware/errors.js'
import { requireAuth, requireVerified } from '../middleware/auth.js'
import { sendVisitUpdate } from '../services/notifier.js'
import { buyerName, buyerPhone, checkDailyLimit, contactOf, findContactable, findLead } from './leads.js'

const router = Router()

const OPEN = ['requested', 'proposed', 'confirmed']
const DAYS_AHEAD = 30
const FIRST_HOUR = 8 // visits are between 8:00 and 20:00, India time
const LAST_HOUR = 20

// Dates and times are entered and shown in India time, wherever the server runs
const whenSchema = {
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Please choose a date'),
  time: z.string().regex(/^\d{2}:\d{2}$/, 'Please choose a time'),
}
const toVisitTime = ({ date, time }) => {
  const at = new Date(`${date}T${time}:00+05:30`)
  const [hour, minute] = time.split(':').map(Number)
  if (Number.isNaN(at.getTime())) throw new ApiError(400, 'Please choose a valid date and time.', 'invalid_time')
  if (hour < FIRST_HOUR || hour > LAST_HOUR || (hour === LAST_HOUR && minute > 0) || minute > 59) {
    throw new ApiError(400, `Please choose a time between ${FIRST_HOUR}:00 am and ${LAST_HOUR - 12}:00 pm.`, 'invalid_time')
  }
  if (at.getTime() < Date.now() + 60 * 60 * 1000) throw new ApiError(400, 'Please choose a time at least one hour from now.', 'too_soon')
  if (at.getTime() > Date.now() + DAYS_AHEAD * 86_400_000) throw new ApiError(400, `Please choose a date within the next ${DAYS_AHEAD} days.`, 'too_far')
  return at
}
export const formatVisitTime = (at) =>
  new Date(at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })

const noteSchema = z.string().trim().max(500, 'Please keep the note under 500 characters').optional()

const VISIT_SELECT = `
  SELECT v.*, p.category, p.listing_for, p.city, p.locality, p.status AS property_status, p.contact_name, p.contact_phone,
         b.email AS buyer_email, b.first_name AS buyer_first_name,
         o.first_name AS owner_first_name, o.last_name AS owner_last_name, o.email AS owner_email,
         o.country_code AS owner_country_code, o.phone AS owner_phone, o.role AS owner_role
  FROM visits v
  LEFT JOIN properties p ON p.id = v.property_id
  JOIN users b ON b.id = v.buyer_id
  JOIN users o ON o.id = v.owner_id`

// A visit counts as having happened once it is marked done, or it was confirmed and its time has passed
const visitHappened = (row) => row.status === 'completed' || (row.status === 'confirmed' && new Date(row.visit_at).getTime() < Date.now())

// What each side is shown. The lister always sees who is coming; the buyer gets the
// lister's phone number only once the visit is confirmed.
const toVisit = (row, viewerId) => {
  const asOwner = row.owner_id === viewerId
  const owner = { first_name: row.owner_first_name, last_name: row.owner_last_name, country_code: row.owner_country_code, phone: row.owner_phone, role: row.owner_role }
  return {
    id: row.id,
    status: row.status,
    visitAt: row.visit_at,
    note: row.note,
    ownerNote: row.owner_note,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    role: asOwner ? 'lister' : 'buyer',
    // What the buyer said after the visit; both sides see it
    feedback: row.feedback_at ? { match: row.feedback_match, note: row.feedback_note, at: row.feedback_at } : null,
    canGiveFeedback: !asOwner && visitHappened(row),
    propertyTitle: row.property_title,
    property: row.property_id
      ? { id: row.property_id, title: row.property_title, category: row.category, listingFor: row.listing_for, status: row.property_status, location: [row.locality, row.city].filter(Boolean).join(', ') }
      : null,
    ...(asOwner
      ? { buyer: { name: row.buyer_name, phone: row.buyer_phone, email: row.buyer_email } }
      : { contact: row.status === 'confirmed' && row.property_id ? contactOf(row, owner) : null }),
  }
}

const findVisit = async (id) => {
  if (!z.uuid().safeParse(id).success) throw new ApiError(404, 'Visit not found.', 'not_found')
  const { rows } = await query(`${VISIT_SELECT} WHERE v.id = $1`, [id])
  if (!rows[0]) throw new ApiError(404, 'Visit not found.', 'not_found')
  return rows[0]
}

const email = (message) => sendVisitUpdate(message).catch((err) => console.error('Could not send the visit email:', err.message))

/* ---------- Buyer ---------- */

// POST /api/properties/:id/visits  { date: '2027-01-08', time: '16:30', note? }
router.post('/properties/:id/visits', requireAuth, requireVerified, async (req, res) => {
  const data = z.object({ ...whenSchema, note: noteSchema }).parse(req.body)
  const visitAt = toVisitTime(data)
  const { property, owner } = await findContactable(req)
  await checkDailyLimit(req.user, await findLead(property.id, req.user.id))

  const visit = await withTransaction(async (client) => {
    const { rows } = await client.query(
      `INSERT INTO visits (property_id, property_title, owner_id, buyer_id, buyer_name, buyer_phone, visit_at, note)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
      [property.id, property.title, owner.id, req.user.id, buyerName(req.user), buyerPhone(req.user), visitAt, data.note || null],
    )
    // The buyer also appears in the lister's Leads
    await client.query(
      `INSERT INTO leads (property_id, property_title, owner_id, buyer_id, buyer_name, buyer_phone)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (property_id, buyer_id) DO UPDATE SET updated_at = now()`,
      [property.id, property.title, owner.id, req.user.id, buyerName(req.user), buyerPhone(req.user)],
    )
    return rows[0]
  }).catch((err) => {
    if (err.code === '23505') throw new ApiError(409, 'You already have a visit planned for this property. Cancel it first to ask for another time.', 'visit_exists')
    throw err
  })

  email({
    to: owner.email, name: owner.first_name, subject: `Visit request for "${property.title}"`, link: '/dashboard?tab=visits',
    lines: [
      `${buyerName(req.user)} would like to visit your property "${property.title}" on ${formatVisitTime(visitAt)}.`,
      ...(data.note ? [`Their note: ${data.note}`] : []),
      `Phone: ${buyerPhone(req.user) || 'not given'}`,
      `Confirm, decline or suggest another time from your dashboard: ${config.appUrl}/dashboard?tab=visits`,
    ],
  })
  res.status(201).json({ visit: toVisit(await findVisit(visit.id), req.user.id) })
})

// GET /api/properties/:id/visits/mine — this user's open visit for the listing, if any
router.get('/properties/:id/visits/mine', requireAuth, async (req, res) => {
  if (!z.uuid().safeParse(req.params.id).success) throw new ApiError(404, 'Property not found.', 'not_found')
  const { rows } = await query(
    `${VISIT_SELECT} WHERE v.property_id = $1 AND v.buyer_id = $2 AND v.status = ANY($3) ORDER BY v.created_at DESC LIMIT 1`,
    [req.params.id, req.user.id, OPEN],
  )
  res.json({ visit: rows[0] ? toVisit(rows[0], req.user.id) : null })
})

// GET /api/visits/mine — visits this user asked for, soonest open ones first
router.get('/visits/mine', requireAuth, async (req, res) => {
  const { rows } = await query(
    `${VISIT_SELECT} WHERE v.buyer_id = $1
     ORDER BY (v.status = ANY($2)) DESC, CASE WHEN v.status = ANY($2) THEN v.visit_at END ASC, v.updated_at DESC LIMIT 100`,
    [req.user.id, OPEN],
  )
  res.json({ visits: rows.map((r) => toVisit(r, req.user.id)) })
})

/* ---------- Lister ---------- */

// GET /api/visits/received — visits asked for on this user's listings; waiting ones first
router.get('/visits/received', requireAuth, async (req, res) => {
  const { rows } = await query(
    `${VISIT_SELECT} WHERE v.owner_id = $1
     ORDER BY (v.status = 'requested') DESC, (v.status = ANY($2)) DESC, CASE WHEN v.status = ANY($2) THEN v.visit_at END ASC, v.updated_at DESC LIMIT 200`,
    [req.user.id, OPEN],
  )
  res.json({
    visits: rows.map((r) => toVisit(r, req.user.id)),
    waiting: rows.filter((r) => r.status === 'requested').length,
  })
})

/* ---------- Both ---------- */

// Who may do what, and from which state
const ACTIONS = {
  confirm: { by: 'lister', from: ['requested'], to: 'confirmed' },
  propose: { by: 'lister', from: ['requested', 'proposed', 'confirmed'], to: 'proposed' },
  decline: { by: 'lister', from: OPEN, to: 'declined' },
  complete: { by: 'lister', from: ['confirmed'], to: 'completed' },
  accept: { by: 'buyer', from: ['proposed'], to: 'confirmed' },
  cancel: { by: 'buyer', from: OPEN, to: 'cancelled' },
}

// PATCH /api/visits/:id  { action, note?, date?, time? }
// POST /api/visits/:id/feedback  { match: 'yes' | 'partly' | 'no', note? } — the buyer, after the visit
router.post('/visits/:id/feedback', requireAuth, async (req, res) => {
  const data = z.object({ match: z.enum(['yes', 'partly', 'no'], { message: 'Please choose one answer' }), note: noteSchema }).parse(req.body)
  const visit = await findVisit(req.params.id)
  if (visit.buyer_id !== req.user.id) throw new ApiError(404, 'Visit not found.', 'not_found')
  if (!visitHappened(visit)) throw new ApiError(409, 'You can answer this after the visit has taken place.', 'not_yet')
  await query('UPDATE visits SET feedback_match = $1, feedback_note = $2, feedback_at = now() WHERE id = $3', [data.match, data.note || null, visit.id])
  res.json({ visit: toVisit(await findVisit(visit.id), req.user.id) })
})

router.patch('/visits/:id', requireAuth, async (req, res) => {
  const data = z
    .object({ action: z.enum(Object.keys(ACTIONS)), note: noteSchema, date: whenSchema.date.optional(), time: whenSchema.time.optional() })
    .parse(req.body)
  const before = await findVisit(req.params.id)
  const role = before.owner_id === req.user.id ? 'lister' : before.buyer_id === req.user.id ? 'buyer' : null
  if (!role) throw new ApiError(404, 'Visit not found.', 'not_found')

  const rule = ACTIONS[data.action]
  if (rule.by !== role) throw new ApiError(403, 'You cannot do this on this visit.', 'forbidden')
  if (!rule.from.includes(before.status)) {
    throw new ApiError(409, `This visit is "${before.status}", so that change is not possible.`, 'invalid_status_change')
  }

  let visitAt = before.visit_at
  if (data.action === 'propose') {
    if (!data.date || !data.time) throw new ApiError(400, 'Please choose the date and time you suggest.', 'validation_error')
    visitAt = toVisitTime(data)
  }
  if (['confirm', 'accept'].includes(data.action) && new Date(visitAt).getTime() < Date.now()) {
    throw new ApiError(409, 'This time has already passed. Please suggest a new time.', 'time_passed')
  }
  if (data.action === 'complete' && new Date(visitAt).getTime() > Date.now()) {
    throw new ApiError(409, 'A visit can be marked as done only after its time.', 'not_yet')
  }

  await withTransaction(async (client) => {
    await client.query(
      `UPDATE visits SET status = $1, reminded_at = CASE WHEN visit_at = $2 THEN reminded_at ELSE NULL END, visit_at = $2, owner_note = CASE WHEN $3 THEN $4 ELSE owner_note END, updated_at = now() WHERE id = $5`,
      [rule.to, visitAt, role === 'lister' && data.note !== undefined, data.note || null, before.id],
    )
    // A confirmed visit moves the lead forward in the lister's Leads
    if (rule.to === 'confirmed' && before.property_id) {
      await client.query(
        `UPDATE leads SET first_response_at = CASE WHEN first_response_at IS NULL AND status = 'new' THEN now() ELSE first_response_at END,
           status = 'visit_planned', updated_at = now()
         WHERE property_id = $1 AND buyer_id = $2 AND status IN ('new', 'contacted')`,
        [before.property_id, before.buyer_id],
      )
    }
  })

  const title = before.property_title
  const when = formatVisitTime(visitAt)
  const note = data.note ? [`Note: ${data.note}`] : []
  const toBuyer = (subject, lines) => email({ to: before.buyer_email, name: before.buyer_first_name, subject, link: '/account?tab=visits', lines: [...lines, `Your visits: ${config.appUrl}/account?tab=visits`] })
  const toLister = (subject, lines) => email({ to: before.owner_email, name: before.owner_first_name, subject, link: '/dashboard?tab=visits', lines: [...lines, `Your visits: ${config.appUrl}/dashboard?tab=visits`] })
  if (data.action === 'confirm') toBuyer(`Visit confirmed: "${title}"`, [`Your visit to "${title}" is confirmed for ${when}.`, ...note, 'The lister\'s phone number is now shown with the visit.'])
  if (data.action === 'propose') toBuyer(`New time suggested for your visit to "${title}"`, [`The lister suggests ${when} for your visit to "${title}".`, ...note, 'Please accept the new time or cancel the visit.'])
  if (data.action === 'decline') toBuyer(`Visit not possible: "${title}"`, [`The lister cannot host your visit to "${title}".`, ...note])
  if (data.action === 'accept') toLister(`Visit confirmed: "${title}"`, [`${before.buyer_name} accepted the new time. The visit to "${title}" is confirmed for ${when}.`])
  if (data.action === 'cancel') toLister(`Visit cancelled: "${title}"`, [`${before.buyer_name} cancelled the visit to "${title}" planned for ${when}.`])

  res.json({ visit: toVisit(await findVisit(before.id), req.user.id) })
})

export default router
