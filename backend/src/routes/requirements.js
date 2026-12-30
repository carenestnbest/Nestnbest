// Buyer requirements — SRS module M6.
// A buyer posts what they need; owners, builders and consultants see the open requests (without
// the buyer's contact details) and answer. The answer, with the lister's name and phone, goes to the buyer.
import { Router } from 'express'
import { z } from 'zod'
import config from '../config.js'
import { query } from '../db/pool.js'
import { ApiError } from '../middleware/errors.js'
import { requireAuth, requireRole, requireVerified } from '../middleware/auth.js'
import { sendEmail } from '../services/notifier.js'
import { rupeesText } from '../services/priceDrops.js'

const router = Router()
router.use(requireAuth)

const LISTERS = ['owner', 'builder', 'consultant']
const STAFF = ['admin', 'moderator', 'support']
const CATEGORIES = ['residential', 'commercial', 'industrial', 'land', 'pg']
const UNITS = { Thousand: 1_000, Lakh: 100_000, Crore: 10_000_000 }
const OPEN_DAYS = 60 // a request is shown to listers for this long
const MAX_OPEN = 5 // per buyer
const RESPONSES_PER_DAY = 20 // per lister
const PAGE_SIZE = 20

const OPEN = `r.status = 'open' AND r.created_at > now() - interval '${OPEN_DAYS} days'`
const slugOf = (title) => title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80)
const DETAIL_PATHS = { residential: 'property', commercial: 'commercial', industrial: 'industrial', land: 'land', pg: 'pg' }

// A live listing "fits" a request when it is in the same city, of the same kind and purpose,
// costs no more than 10% above the budget, and has at least the bedrooms asked for.
const FITS = `p.status = 'live' AND lower(trim(p.city)) = lower(trim(r.city)) AND p.listing_for = r.listing_for AND p.category = r.category
  AND p.price_amount <= r.budget_max * 1.1
  AND (r.bedrooms IS NULL OR coalesce(NULLIF(regexp_replace(coalesce(p.bedrooms, ''), '\D', '', 'g'), '')::int, 0) >= r.bedrooms)`
const MAX_ALERTS = 50 // listers told about one new request

const KIND_WORDS = { residential: 'flat, house or villa', commercial: 'office or shop', industrial: 'warehouse or factory', land: 'plot or land', pg: 'PG or co-living' }
const inWords = (r) =>
  `${r.bedrooms ? `${r.bedrooms}+ BHK ` : ''}${KIND_WORDS[r.category]} to ${r.listing_for === 'rent' ? 'rent' : 'buy'} in ${r.locality ? `${r.locality}, ` : ''}${r.city}`

// Tells the listers who have a fitting live listing that a buyer is looking for something like it
const alertListers = async (requirement) => {
  const { rows } = await query(
    `SELECT u.email, u.first_name, count(*)::int AS listings
     FROM requirements r JOIN properties p ON ${FITS} JOIN users u ON u.id = p.owner_id
     WHERE r.id = $1 AND u.status = 'active' AND u.id <> r.user_id AND u.role = ANY($2)
     GROUP BY u.id ORDER BY max(p.published_at) DESC NULLS LAST LIMIT ${MAX_ALERTS}`,
    [requirement.id, LISTERS],
  )
  const budget = `${rupeesText(requirement.budget_max)}${requirement.listing_for === 'rent' ? ' /month' : ''}`
  await Promise.all(
    rows.map((u) =>
      sendEmail({
        to: u.email,
        notify: { kind: 'requests', link: '/dashboard?tab=requests', title: 'A buyer is looking for a property like yours', body: `${inWords(requirement)}, up to ${budget}.` },
        subject: 'A buyer is looking for a property like yours',
        text: `Hi ${u.first_name},\n\nA buyer on Nestnbest is looking for a ${inWords(requirement)}, with a budget up to ${budget}.\n\nYou have ${u.listings} live ${u.listings === 1 ? 'listing' : 'listings'} that may fit. Answer the request and your name and phone number are sent to the buyer.\n\nSee the request: ${config.appUrl.replace(/\/$/, '')}/dashboard?tab=requests`,
      }).catch((err) => console.error('Could not tell a lister about a request:', err.message)),
    ),
  )
  return rows.length
}

// What everyone allowed to see a request gets
const toRequirement = (r) => ({
  id: r.id,
  listingFor: r.listing_for,
  category: r.category,
  city: r.city,
  locality: r.locality,
  bedrooms: r.bedrooms,
  budgetMax: Number(r.budget_max),
  budgetDisplay: `${rupeesText(r.budget_max)}${r.listing_for === 'rent' ? ' /month' : ''}`,
  note: r.note,
  status: r.status,
  // Listers no longer see it after 60 days, even if the buyer did not close it
  expired: r.status === 'open' && new Date(r.created_at).getTime() < Date.now() - OPEN_DAYS * 86_400_000,
  createdAt: r.created_at,
})

const findOwn = async (id, userId) => {
  if (!z.uuid().safeParse(id).success) throw new ApiError(404, 'Requirement not found.', 'not_found')
  const { rows } = await query('SELECT * FROM requirements r WHERE id = $1 AND user_id = $2', [id, userId])
  if (!rows[0]) throw new ApiError(404, 'Requirement not found.', 'not_found')
  return rows[0]
}

/* ---------- The buyer's side ---------- */

const requirementSchema = z.object({
  listingFor: z.enum(['sale', 'rent'], { message: 'Please choose buy or rent' }),
  category: z.enum(CATEGORIES, { message: 'Please choose the kind of property' }),
  city: z.string().trim().min(2, 'Please choose a city').max(60),
  locality: z.string().trim().max(150).optional().transform((v) => v || null),
  bedrooms: z.coerce.number().int().min(1).max(10).optional().nullable().transform((v) => v || null),
  budget: z.coerce.number({ message: 'Please enter your budget' }).positive('Please enter your budget').max(100_000),
  budgetUnit: z.enum(['Thousand', 'Lakh', 'Crore'], { message: 'Please choose Thousand, Lakh or Crore' }),
  note: z.string().trim().max(500, 'Please keep the note under 500 characters').optional().transform((v) => v || null),
})

// POST /api/requirements — say what you are looking for
router.post('/', requireVerified, async (req, res) => {
  if (STAFF.includes(req.user.role)) throw new ApiError(403, 'Staff accounts cannot post requirements.', 'forbidden')
  const data = requirementSchema.parse(req.body)
  const open = await query(`SELECT count(*)::int AS count FROM requirements r WHERE user_id = $1 AND ${OPEN}`, [req.user.id])
  if (open.rows[0].count >= MAX_OPEN) {
    throw new ApiError(409, `You can have ${MAX_OPEN} open requirements at a time. Close one you no longer need first.`, 'too_many')
  }
  const { rows } = await query(
    `INSERT INTO requirements (user_id, listing_for, category, city, locality, bedrooms, budget_max, note)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
    [req.user.id, data.listingFor, data.category, data.city, data.locality, ['residential', 'pg'].includes(data.category) ? data.bedrooms : null, data.budget * UNITS[data.budgetUnit], data.note],
  )
  alertListers(rows[0]).catch((err) => console.error('Could not send request alerts:', err.message))
  res.status(201).json({ requirement: { ...toRequirement(rows[0]), responses: [] } })
})

// GET /api/requirements/mine — my requirements with the answers I received
router.get('/mine', async (req, res) => {
  const { rows } = await query('SELECT * FROM requirements r WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50', [req.user.id])
  const answers = await query(
    `SELECT a.requirement_id, a.message, a.created_at, u.id AS lister_id, u.first_name, u.last_name, u.role, u.country_code, u.phone, u.status AS lister_status,
            p.id AS property_id, p.title AS property_title, p.category AS property_category, p.status AS property_status
     FROM requirement_responses a JOIN users u ON u.id = a.lister_id LEFT JOIN properties p ON p.id = a.property_id
     WHERE a.requirement_id = ANY($1) ORDER BY a.created_at DESC`,
    [rows.map((r) => r.id)],
  )
  const byRequirement = new Map()
  for (const a of answers.rows) {
    if (a.lister_status !== 'active') continue
    if (!byRequirement.has(a.requirement_id)) byRequirement.set(a.requirement_id, [])
    byRequirement.get(a.requirement_id).push({
      message: a.message,
      at: a.created_at,
      lister: {
        name: `${a.first_name} ${a.last_name}`,
        role: a.role,
        phone: `${a.country_code} ${a.phone}`,
        profileId: ['builder', 'consultant'].includes(a.role) ? a.lister_id : null,
      },
      // The listing they suggested, while it is still live
      property: a.property_id && a.property_status === 'live'
        ? { id: a.property_id, title: a.property_title, path: `/${DETAIL_PATHS[a.property_category] || 'property'}/${slugOf(a.property_title)}-${a.property_id}` }
        : null,
    })
  }
  res.json({ requirements: rows.map((r) => ({ ...toRequirement(r), responses: byRequirement.get(r.id) || [] })), maxOpen: MAX_OPEN })
})

// POST /api/requirements/:id/status  { status: 'open' | 'closed' }
router.post('/:id/status', async (req, res) => {
  const { status } = z.object({ status: z.enum(['open', 'closed']) }).parse(req.body)
  const before = await findOwn(req.params.id, req.user.id)
  // Opening again starts a fresh 60 days
  const { rows } = await query(
    `UPDATE requirements SET status = $1, created_at = CASE WHEN $1 = 'open' THEN now() ELSE created_at END WHERE id = $2 RETURNING *`,
    [status, before.id],
  )
  res.json({ requirement: toRequirement(rows[0]) })
})

// DELETE /api/requirements/:id — the buyer, or staff removing something unsuitable
router.delete('/:id', async (req, res) => {
  if (STAFF.includes(req.user.role)) {
    if (!z.uuid().safeParse(req.params.id).success) throw new ApiError(404, 'Requirement not found.', 'not_found')
    const gone = await query('DELETE FROM requirements r WHERE id = $1 RETURNING r.*', [req.params.id])
    if (!gone.rows[0]) throw new ApiError(404, 'Requirement not found.', 'not_found')
    await query("INSERT INTO admin_actions (admin_id, action, target_type, target_id, note) VALUES ($1, 'requirement.delete', 'user', $2, $3)", [req.user.id, gone.rows[0].user_id, inWords(gone.rows[0]).slice(0, 200)])
  } else {
    const before = await findOwn(req.params.id, req.user.id)
    await query('DELETE FROM requirements WHERE id = $1', [before.id])
  }
  res.json({ ok: true })
})

/* ---------- The lister's side ---------- */

// GET /api/requirements?city=&for=&category=&page= — open requests, newest first. No buyer contact details.
router.get('/', requireRole(...LISTERS, ...STAFF), async (req, res) => {
  const where = [OPEN, "u.status = 'active'", 'r.user_id <> $1']
  const params = [req.user.id]
  const add = (value) => `$${params.push(value)}`
  if (typeof req.query.city === 'string' && req.query.city.trim()) where.push(`lower(r.city) = lower(${add(req.query.city.trim().slice(0, 60))})`)
  if (['sale', 'rent'].includes(req.query.for)) where.push(`r.listing_for = ${add(req.query.for)}`)
  if (CATEGORIES.includes(req.query.category)) where.push(`r.category = ${add(req.query.category)}`)
  const page = /^[1-9]\d{0,3}$/.test(req.query.page || '') ? Number(req.query.page) : 1
  const from = `FROM requirements r JOIN users u ON u.id = r.user_id WHERE ${where.join(' AND ')}`
  const [total, found] = await Promise.all([
    query(`SELECT count(*)::int AS count ${from}`, params),
    query(
      `SELECT r.*, u.first_name,
              (SELECT a.created_at FROM requirement_responses a WHERE a.requirement_id = r.id AND a.lister_id = $1) AS answered_at,
              (SELECT count(*)::int FROM properties p WHERE p.owner_id = $1 AND ${FITS}) AS my_matches
       ${from} ORDER BY r.created_at DESC, r.id LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`,
      params,
    ),
  ])
  res.json({
    requirements: found.rows.map((r) => ({ ...toRequirement(r), buyerName: r.first_name, answeredAt: r.answered_at, myMatches: r.my_matches })),
    total: total.rows[0].count,
    page,
    pageSize: PAGE_SIZE,
  })
})

// POST /api/requirements/:id/respond  { message, propertyId? } — tell the buyer you have something for them
router.post('/:id/respond', requireRole(...LISTERS), requireVerified, async (req, res) => {
  const data = z
    .object({
      message: z.string().trim().min(10, 'Please write a short message to the buyer').max(600, 'Please keep the message under 600 characters'),
      propertyId: z.uuid().optional().nullable(),
    })
    .parse(req.body)
  if (!z.uuid().safeParse(req.params.id).success) throw new ApiError(404, 'This request is no longer open.', 'not_found')
  const { rows } = await query(
    `SELECT r.*, u.email, u.first_name FROM requirements r JOIN users u ON u.id = r.user_id
     WHERE r.id = $1 AND ${OPEN} AND u.status = 'active'`,
    [req.params.id],
  )
  const requirement = rows[0]
  if (!requirement) throw new ApiError(404, 'This request is no longer open.', 'not_found')
  if (requirement.user_id === req.user.id) throw new ApiError(400, 'This is your own request.', 'own_requirement')

  let property = null
  if (data.propertyId) {
    property = (await query("SELECT id, title, category FROM properties WHERE id = $1 AND owner_id = $2 AND status = 'live'", [data.propertyId, req.user.id])).rows[0]
    if (!property) throw new ApiError(400, 'Please choose one of your own live listings.', 'bad_property')
  }
  const today = await query("SELECT count(*)::int AS count FROM requirement_responses WHERE lister_id = $1 AND created_at > now() - interval '24 hours'", [req.user.id])
  if (today.rows[0].count >= RESPONSES_PER_DAY) {
    throw new ApiError(429, `You can answer ${RESPONSES_PER_DAY} requests in 24 hours. Please try again tomorrow.`, 'response_limit')
  }
  const saved = await query(
    `INSERT INTO requirement_responses (requirement_id, lister_id, property_id, message) VALUES ($1, $2, $3, $4)
     ON CONFLICT (requirement_id, lister_id) DO NOTHING RETURNING created_at`,
    [requirement.id, req.user.id, property?.id || null, data.message],
  )
  if (!saved.rows[0]) throw new ApiError(409, 'You have already answered this request.', 'already_answered')

  const me = (await query('SELECT first_name, last_name, country_code, phone FROM users WHERE id = $1', [req.user.id])).rows[0]
  const name = `${me.first_name} ${me.last_name}`
  const link = property ? `${config.appUrl.replace(/\/$/, '')}/${DETAIL_PATHS[property.category] || 'property'}/${slugOf(property.title)}-${property.id}` : null
  sendEmail({
    to: requirement.email,
    notify: { kind: 'requirements', link: '/account?tab=requirements', title: `${name} answered your requirement`, body: data.message },
    subject: `${name} has a property for your requirement`,
    text: `Hi ${requirement.first_name},\n\n${name} answered the requirement you posted on Nestnbest (${requirement.city}, up to ${rupeesText(requirement.budget_max)}).\n\nMessage: ${data.message}\n\nPhone: ${me.country_code} ${me.phone}${link ? `\nProperty: ${link}` : ''}\n\nSee all answers: ${config.appUrl.replace(/\/$/, '')}/account?tab=requirements`,
  }).catch((err) => console.error('Could not tell the buyer about an answer:', err.message))

  res.status(201).json({ answeredAt: saved.rows[0].created_at })
})

export default router
