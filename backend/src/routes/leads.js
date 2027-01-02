// Enquiries, phone number views, WhatsApp and reports on a listing — SRS module M7.
// Every route needs a signed-in user, so each contact is tied to a real account.
import { Router } from 'express'
import { z } from 'zod'
import config from '../config.js'
import { query } from '../db/pool.js'
import { ApiError } from '../middleware/errors.js'
import { requireAuth, requireVerified } from '../middleware/auth.js'
import { sendNewEnquiry, sendCallbackRequest } from '../services/notifier.js'
import { findProperty } from './properties.js'

const router = Router()

export const OWNER_COLUMNS = 'id, status, role, first_name, last_name, email, country_code, phone'

// A lister may have blocked this person (F7.12): then nothing new reaches that lister from them
export const checkNotBlocked = async (listerId, userId) => {
  const { rows } = await query('SELECT 1 FROM user_blocks WHERE blocker_id = $1 AND blocked_id = $2', [listerId, userId])
  if (rows[0]) throw new ApiError(403, 'This lister is not taking enquiries from your account. You can still contact other listers.', 'blocked')
}

// A listing other people can contact: live, owned by an active account, and not the user's own
export const findContactable = async (req) => {
  const property = await findProperty(req.params.id)
  const owner = (await query(`SELECT ${OWNER_COLUMNS} FROM users WHERE id = $1`, [property.owner_id])).rows[0]
  if (property.status !== 'live' || owner.status !== 'active') throw new ApiError(404, 'Property not found.', 'not_found')
  if (owner.id === req.user.id) throw new ApiError(400, 'This is your own listing.', 'own_listing')
  // Looking is always allowed; only a new contact is refused
  if (req.method !== 'GET') await checkNotBlocked(owner.id, req.user.id)
  return { property, owner }
}

// The phone number buyers are given: the one typed on the listing, else the account's
export const contactOf = (property, owner) => {
  const typed = (property.contact_phone || '').trim()
  let digits = typed.replace(/\D/g, '')
  if (digits.length === 10) digits = `91${digits}`
  else if (digits.length === 11 && digits.startsWith('0')) digits = `91${digits.slice(1)}`
  const account = owner.phone ? { phone: `${owner.country_code || ''} ${owner.phone}`.trim(), whatsappNumber: `${owner.country_code || ''}${owner.phone}`.replace(/\D/g, '') } : null
  const contact = digits.length >= 8 ? { phone: typed, whatsappNumber: digits } : account
  if (!contact) return null
  const business = ['builder', 'consultant'].includes(owner.role)
  return { name: property.contact_name || (business ? `${owner.first_name} ${owner.last_name}` : owner.first_name), ...contact }
}

export const buyerName = (user) => [user.first_name, user.last_name].filter(Boolean).join(' ')
export const buyerPhone = (user) => (user.phone ? `${user.country_code || ''} ${user.phone}`.trim() : null)

export const findLead = async (propertyId, buyerId) =>
  (await query('SELECT * FROM leads WHERE property_id = $1 AND buyer_id = $2', [propertyId, buyerId])).rows[0]

// Stops one account from collecting the contact details of many listings in a day (F7.11).
// Getting in touch again with a listing already contacted is always allowed.
export const checkDailyLimit = async (user, existingLead) => {
  if (existingLead) return
  const { rows } = await query(
    `SELECT count(*)::int AS count FROM leads WHERE buyer_id = $1 AND created_at > now() - interval '24 hours'`,
    [user.id],
  )
  if (rows[0].count >= config.contactsPerDay) {
    throw new ApiError(429, `You can contact ${config.contactsPerDay} new listings in 24 hours. Please try again tomorrow.`, 'contact_limit')
  }
}

// When a call suits the buyer (F7.5)
export const CALLBACK_TIMES = {
  anytime: 'Any time',
  morning: 'Morning (9 am to 12 noon)',
  afternoon: 'Afternoon (12 noon to 4 pm)',
  evening: 'Evening (4 pm to 8 pm)',
}
export const toCallback = (lead) =>
  lead?.callback_at
    ? { requestedAt: lead.callback_at, time: lead.callback_time, timeLabel: CALLBACK_TIMES[lead.callback_time] || CALLBACK_TIMES.anytime, doneAt: lead.callback_done_at || null }
    : null

const toState = (lead, property, owner) => ({
  enquiredAt: lead?.enquired_at || null,
  message: lead?.message || null,
  // The number is sent only after this user has asked for it
  contact: lead?.phone_viewed_at || lead?.whatsapp_at ? contactOf(property, owner) : null,
  // The call back this user asked for, if any
  callback: toCallback(lead),
})

// GET /api/properties/:id/contact — what this user has already done on this listing
router.get('/:id/contact', requireAuth, async (req, res) => {
  const property = await findProperty(req.params.id)
  const owner = (await query(`SELECT ${OWNER_COLUMNS} FROM users WHERE id = $1`, [property.owner_id])).rows[0]
  if (owner.id === req.user.id) return res.json({ own: true, enquiredAt: null, message: null, contact: null })
  if (property.status !== 'live' || owner.status !== 'active') throw new ApiError(404, 'Property not found.', 'not_found')
  res.json(toState(await findLead(property.id, req.user.id), property, owner))
})

// POST /api/properties/:id/contact  { via: 'phone' | 'whatsapp' } — shows the owner's number and records it as a lead
router.post('/:id/contact', requireAuth, requireVerified, async (req, res) => {
  const { via } = z.object({ via: z.enum(['phone', 'whatsapp']).default('phone') }).parse(req.body || {})
  const { property, owner } = await findContactable(req)
  const contact = contactOf(property, owner)
  if (!contact) throw new ApiError(404, 'No phone number was given for this listing. Please send an enquiry.', 'no_phone')
  await checkDailyLimit(req.user, await findLead(property.id, req.user.id))

  const column = via === 'whatsapp' ? 'whatsapp_at' : 'phone_viewed_at'
  const { rows } = await query(
    `INSERT INTO leads (property_id, property_title, owner_id, buyer_id, buyer_name, buyer_phone, ${column})
     VALUES ($1, $2, $3, $4, $5, $6, now())
     ON CONFLICT (property_id, buyer_id)
     DO UPDATE SET ${column} = coalesce(leads.${column}, now()), updated_at = now()
     RETURNING *`,
    [property.id, property.title, owner.id, req.user.id, buyerName(req.user), buyerPhone(req.user)],
  )
  res.json(toState(rows[0], property, owner))
})

export const enquirySchema = z.object({
  message: z.string().trim().min(5, 'Please write a short message').max(1000, 'Please keep the message under 1000 characters'),
  name: z.string().trim().min(2, 'Please enter your name').max(120).optional(),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[0-9][0-9 -]{5,17}$/, 'Please enter a valid phone number')
    .optional(),
})

// POST /api/properties/:id/enquiries  { message, name?, phone? }
// Sending again changes the saved enquiry instead of adding a second one.
router.post('/:id/enquiries', requireAuth, requireVerified, async (req, res) => {
  const data = enquirySchema.parse(req.body)
  const { property, owner } = await findContactable(req)
  const before = await findLead(property.id, req.user.id)
  await checkDailyLimit(req.user, before)

  const name = data.name || buyerName(req.user)
  const phone = data.phone || buyerPhone(req.user)
  const { rows } = await query(
    `INSERT INTO leads (property_id, property_title, owner_id, buyer_id, buyer_name, buyer_phone, message, enquired_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, now())
     ON CONFLICT (property_id, buyer_id)
     DO UPDATE SET message = EXCLUDED.message, buyer_name = EXCLUDED.buyer_name, buyer_phone = EXCLUDED.buyer_phone,
                   enquired_at = now(), updated_at = now()
     RETURNING *`,
    [property.id, property.title, owner.id, req.user.id, name, phone, data.message],
  )

  // The owner hears about a new enquiry or a changed message, not about the same one sent twice
  const repeated = before?.enquired_at && before.message === data.message
  if (!repeated) {
    sendNewEnquiry({
      to: owner.email, ownerName: owner.first_name, title: property.title,
      buyerName: name, buyerPhone: phone, buyerEmail: req.user.email, message: data.message,
    }).catch((err) => console.error('Could not send the enquiry email:', err.message))
  }

  res.status(before?.enquired_at ? 200 : 201).json(toState(rows[0], property, owner))
})

// POST /api/properties/:id/callback  { time, phone? } — "please call me back".
// Asking again replaces the earlier request; the lister hears about it again only if something changed.
router.post('/:id/callback', requireAuth, requireVerified, async (req, res) => {
  const data = z
    .object({
      time: z.enum(Object.keys(CALLBACK_TIMES), { message: 'Please choose when to call' }).default('anytime'),
      phone: enquirySchema.shape.phone,
    })
    .parse(req.body || {})
  const { property, owner } = await findContactable(req)
  const before = await findLead(property.id, req.user.id)
  await checkDailyLimit(req.user, before)
  const phone = data.phone || buyerPhone(req.user)
  if (!phone) throw new ApiError(400, 'Please enter the phone number to call.', 'validation_error', { phone: 'Please enter the phone number to call.' })

  const { rows } = await query(
    `INSERT INTO leads (property_id, property_title, owner_id, buyer_id, buyer_name, buyer_phone, callback_at, callback_time)
     VALUES ($1, $2, $3, $4, $5, $6, now(), $7)
     ON CONFLICT (property_id, buyer_id)
     DO UPDATE SET buyer_phone = EXCLUDED.buyer_phone, callback_at = now(), callback_time = EXCLUDED.callback_time,
                   callback_done_at = NULL, updated_at = now()
     RETURNING *`,
    [property.id, property.title, owner.id, req.user.id, buyerName(req.user), phone, data.time],
  )
  const repeated = before?.callback_at && !before.callback_done_at && before.callback_time === data.time && before.buyer_phone === phone
  if (!repeated) {
    sendCallbackRequest({
      to: owner.email, ownerName: owner.first_name, title: property.title,
      buyerName: rows[0].buyer_name, buyerPhone: phone, time: CALLBACK_TIMES[data.time],
    }).catch((err) => console.error('Could not send the call back email:', err.message))
  }
  res.status(before?.callback_at ? 200 : 201).json(toState(rows[0], property, owner))
})

const reportSchema = z.object({
  reason: z.enum(['sold_or_rented', 'wrong_info', 'fake', 'duplicate', 'broker_as_owner', 'other'], { message: 'Please choose a reason' }),
  details: z.string().trim().max(500).optional(),
})

// POST /api/properties/:id/report  { reason, details? } — the team reviews reports in the admin panel
router.post('/:id/report', requireAuth, async (req, res) => {
  const data = reportSchema.parse(req.body)
  const { property } = await findContactable(req)
  await query(
    `INSERT INTO property_reports (property_id, reporter_id, reason, details)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (property_id, reporter_id)
     DO UPDATE SET reason = EXCLUDED.reason, details = EXCLUDED.details, status = 'open', created_at = now()`,
    [property.id, req.user.id, data.reason, data.details || null],
  )
  res.status(201).json({ message: 'Thank you. Our team will check this listing.' })
})

export default router
