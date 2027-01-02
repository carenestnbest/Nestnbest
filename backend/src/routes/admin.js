// Admin panel API — SRS module M16
// Moderators and admins review listings. Only admins manage users.
import { Router } from 'express'
import { z } from 'zod'
import config from '../config.js'
import { query, withTransaction } from '../db/pool.js'
import { ApiError } from '../middleware/errors.js'
import { requireAuth, requireRole, toPublicUser, USER_COLUMNS } from '../middleware/auth.js'
import { sendCsv, plainPhone, EXPORT_LIMIT } from '../services/csv.js'
import { checkPriceDrop } from '../services/priceDrops.js'
import { turnOff } from '../services/twoStep.js'
import { renderEmail } from '../services/emailTemplate.js'
import { sendEmail, sendListingDecision, sendListingTakenDown } from '../services/notifier.js'
import { deletePropertyFolder } from '../services/storage.js'
import { similarListings } from '../services/duplicates.js'
import { NATURAL_ORDER } from './meta.js'
import { findProject, loadProjectImages, toProject } from './projects.js'
import { documentsOf, loadImages, toPublicProperty } from './properties.js'
import { areaPath } from './areas.js'
import { EMAIL_TEMPLATES, findTemplate, wordsIn } from '../services/emailWording.js'
import { SETTINGS, applySettings, currentSettings, settingDefaults } from '../services/settings.js'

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

// GET /api/admin/email-preview?kind=enquiry — shows what our emails look like, with made-up content.
// Open it in the browser while signed in as staff: http://localhost:5173/api/admin/email-preview
const EMAIL_SAMPLES = {
  enquiry: {
    subject: 'New enquiry for "3 BHK flat in Sector 62"', canSwitchOff: true,
    text: `Hi Ravi,\n\nMeena Kumar is interested in your listing "3 BHK flat in Sector 62".\n\nMessage: Is it still available? Can I visit on Sunday?\n\nPhone: +91 98XXXXXX10\nEmail: meena@example.com\n\nReply soon: buyers usually choose the first owner who answers.\n\nSee all your leads: ${config.appUrl}/dashboard?tab=leads`,
  },
  code: { subject: 'Your Nestnbest verification code', text: '482913 is your Nestnbest verification code. It is valid for 10 minutes. Do not share it with anyone.' },
  password: {
    subject: 'Reset your Nestnbest password',
    text: `Hi Ravi,\n\nUse this link to set a new password. It is valid for 30 minutes.\n\n${config.appUrl}/reset-password?token=example\n\nIf you did not ask for this, you can ignore this email.`,
  },
  approved: {
    subject: 'Your Nestnbest listing is live', canSwitchOff: true,
    text: `Hi Ravi,\n\nYour listing "3 BHK flat in Sector 62" has been approved and is now live on Nestnbest.\n\nYou can manage it from your dashboard: ${config.appUrl}/dashboard`,
  },
  price: {
    subject: 'Price reduced on a property you saved: Lake villa', canSwitchOff: true,
    text: `Hi Meena,\n\nThe price of "Lake villa", which you saved on Nestnbest, has come down by about 10%.\n\nNow: ₹1.8 Crore\nWas: ₹2 Crore\n\nSee it here: ${config.appUrl}/property/lake-villa-example\n\nYou are getting this because the property is in your shortlist. Remove it from your shortlist to stop these messages.`,
  },
}
router.get('/email-preview', (req, res) => {
  const kinds = Object.keys(EMAIL_SAMPLES)
  const kind = kinds.includes(req.query.kind) ? req.query.kind : kinds[0]
  const links = kinds.map((k) => `<a href="?kind=${k}" style="margin-right:14px;color:${k === kind ? '#193C06' : '#1E88E5'};font-weight:${k === kind ? 700 : 400};">${k}</a>`).join('')
  // This page is only our own HTML with made-up content, so its inline styles are allowed here
  res.set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; img-src data:")
  res.set('Cache-Control', 'no-store')
  res.type('html').send(
    renderEmail(EMAIL_SAMPLES[kind]).replace('<body style="', `<body data-preview style="`).replace(/(<body[^>]*>)/, `$1<p style="margin:0;padding:14px 18px;background:#fff;border-bottom:1px solid #e2e8f0;font-family:Arial,sans-serif;font-size:14px;">Email preview (made-up content): ${links}</p>`),
  )
})

// GET /api/admin/stats/daily — new users, new listings and new buyer contacts for each of the last 30 days (India time)
router.get('/stats/daily', async (req, res) => {
  const day = (column) => `(${column} AT TIME ZONE 'Asia/Kolkata')::date`
  const today = "(now() AT TIME ZONE 'Asia/Kolkata')::date"
  const { rows } = await query(
    `SELECT to_char(d.day, 'YYYY-MM-DD') AS date,
            (SELECT count(*)::int FROM users u WHERE ${day('u.created_at')} = d.day) AS users,
            (SELECT count(*)::int FROM properties p WHERE ${day('p.created_at')} = d.day) AS listings,
            (SELECT count(*)::int FROM leads l WHERE ${day('l.created_at')} = d.day) AS leads
     FROM (SELECT generate_series(${today} - 29, ${today}, interval '1 day')::date AS day) d ORDER BY d.day`,
  )
  const sum = (field) => rows.reduce((total, r) => total + r[field], 0)
  res.json({ period: 30, days: rows, totals: { users: sum('users'), listings: sum('listings'), leads: sum('leads') } })
})

// GET /api/admin/reports/search?days=30 — the path from search to visit, what people search for,
// and where a search finds little (so the team knows where to look for more listings)
router.get('/reports/search', async (req, res) => {
  const days = [7, 30, 90].includes(Number(req.query.days)) ? Number(req.query.days) : 30
  const since = `now() - make_interval(days => $1)`
  const group = `type, lower(city), lower(locality), bedrooms`
  const place = `type, min(city) AS city, min(locality) AS locality, bedrooms,
                 count(*)::int AS searches, round(avg(results))::int AS "avgResults",
                 count(*) FILTER (WHERE results = 0)::int AS "noResults"`
  const [funnel, top, gaps, words] = await Promise.all([
    query(
      `SELECT (SELECT count(*)::int FROM search_log WHERE created_at > ${since}) AS searches,
              (SELECT coalesce(sum(views), 0)::int FROM property_daily_views WHERE day > ((now() AT TIME ZONE 'Asia/Kolkata')::date - $1::int)) AS views,
              (SELECT count(*)::int FROM leads WHERE created_at > ${since}) AS contacts,
              (SELECT count(*)::int FROM visits WHERE created_at > ${since}) AS visits,
              -- Searches are only counted since this feature was switched on
              (SELECT min(created_at) FROM search_log) AS first_search`,
      [days],
    ),
    query(`SELECT ${place} FROM search_log WHERE created_at > ${since} AND (city IS NOT NULL OR locality IS NOT NULL) GROUP BY ${group} ORDER BY searches DESC, city, locality LIMIT 15`, [days]),
    // Searched at least twice, and on average fewer than three listings came back
    query(`SELECT ${place} FROM search_log WHERE created_at > ${since} GROUP BY ${group} HAVING count(*) >= 2 AND avg(results) < 3 ORDER BY searches DESC, "avgResults" LIMIT 15`, [days]),
    query(
      `SELECT words, count(*)::int AS searches, round(avg(results))::int AS "avgResults" FROM search_log
       WHERE created_at > ${since} AND words IS NOT NULL GROUP BY words ORDER BY searches DESC, words LIMIT 15`,
      [days],
    ),
  ])
  const { first_search: firstSearch, ...steps } = funnel.rows[0]
  // Set when searching was not yet counted for the whole period, so the page can say so
  const countedSince = firstSearch && new Date(firstSearch) > new Date(Date.now() - days * 86_400_000) ? firstSearch : null
  res.json({ days, funnel: steps, searchesCountedSince: countedSince, top: top.rows, gaps: gaps.rows, words: words.rows })
})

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
             (SELECT count(*)::int FROM leads) AS leads,
             (SELECT count(*)::int FROM property_reports WHERE status = 'open') AS open_reports,
             (SELECT count(*)::int FROM projects WHERE status = 'in_review') AS projects_in_review`),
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
    reports: { open: inbox.rows[0].open_reports },
    projects: { inReview: inbox.rows[0].projects_in_review },
  })
})

/* ---------- Listings ---------- */

// ---------------------------------------------------------------------------
// Files for Excel. Admin only, because they hold phone numbers and emails; each download is logged.
// ---------------------------------------------------------------------------
// Activity log: who did what in the admin panel (F16.10). Admin only.
// ---------------------------------------------------------------------------
const ACTIVITY_GROUPS = {
  listings: "a.target_type = 'property'",
  projects: "a.target_type = 'project'",
  users: "a.target_type = 'user' AND a.action NOT LIKE 'export.%' AND a.action NOT LIKE 'review.%' AND a.action NOT LIKE 'requirement.%' AND a.action NOT LIKE 'announcement.%' AND a.action NOT LIKE 'settings.%' AND a.action NOT LIKE 'email.%'",
  blog: "a.target_type = 'blog'",
  downloads: "a.action LIKE 'export.%'",
}

// GET /api/admin/activity?group=all&page=1
router.get('/activity', requireRole('admin'), async (req, res) => {
  const { group, page } = z
    .object({ group: z.enum(['all', ...Object.keys(ACTIVITY_GROUPS)]).default('all'), page: pageSchema })
    .parse(req.query)
  const whereSql = group === 'all' ? '' : `WHERE ${ACTIVITY_GROUPS[group]}`
  const total = await query(`SELECT count(*)::int AS count FROM admin_actions a ${whereSql}`)
  // The name of the thing acted on is looked up now; it is empty when that thing has since been deleted
  const { rows } = await query(
    `SELECT a.id, a.action, a.target_type, a.note, a.created_at,
            s.first_name AS staff_first_name, s.last_name AS staff_last_name, s.role AS staff_role,
            CASE a.target_type
              WHEN 'property' THEN (SELECT title FROM properties WHERE id = a.target_id)
              WHEN 'project' THEN (SELECT name FROM projects WHERE id = a.target_id)
              WHEN 'blog' THEN (SELECT title FROM blog_posts WHERE id = a.target_id)
              WHEN 'user' THEN (SELECT first_name || ' ' || last_name || ' (' || email || ')' FROM users WHERE id = a.target_id)
            END AS target_name
     FROM admin_actions a LEFT JOIN users s ON s.id = a.admin_id
     ${whereSql} ORDER BY a.created_at DESC, a.id LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`,
  )
  res.json({
    actions: rows.map((r) => ({
      id: r.id,
      action: r.action,
      targetType: r.target_type,
      // A download is about the whole list, not about one person
      targetName: r.action.startsWith('export.') || r.action.startsWith('announcement.') || r.action.startsWith('settings.') || r.action.startsWith('email.') ? null : r.target_name,
      note: r.note,
      at: r.created_at,
      by: r.staff_first_name ? { name: `${r.staff_first_name} ${r.staff_last_name}`, role: r.staff_role } : null,
    })),
    page,
    pageSize: PAGE_SIZE,
    total: total.rows[0].count,
  })
})

// ---------------------------------------------------------------------------
const yesNo = (value) => (value ? 'Yes' : 'No')
const fullName = (r, prefix = '') => [r[`${prefix}first_name`], r[`${prefix}last_name`]].filter(Boolean).join(' ')

// GET /api/admin/users/export.csv
router.get('/users/export.csv', requireRole('admin'), async (req, res) => {
  const { rows } = await query(
    `SELECT u.*, (SELECT count(*)::int FROM properties p WHERE p.owner_id = u.id) AS listing_count
     FROM users u ORDER BY u.created_at DESC LIMIT ${EXPORT_LIMIT}`,
  )
  await logAction({ query }, { adminId: req.user.id, action: 'export.users', targetType: 'user', targetId: req.user.id, note: `${rows.length} rows` })
  sendCsv(res, 'users', [
    { title: 'Name', value: (r) => fullName(r) },
    { title: 'Email', value: (r) => r.email },
    { title: 'Phone', value: (r) => plainPhone(r.country_code, r.phone) },
    { title: 'Role', value: (r) => r.role },
    { title: 'Status', value: (r) => r.status },
    { title: 'Email verified', value: (r) => yesNo(r.email_verified) },
    { title: 'Phone verified', value: (r) => yesNo(r.phone_verified) },
    { title: 'Listings', value: (r) => r.listing_count },
    { title: 'Joined', value: (r) => r.created_at },
    { title: 'Last login', value: (r) => r.last_login_at },
  ], rows)
})

// GET /api/admin/properties/export.csv
router.get('/properties/export.csv', requireRole('admin'), async (req, res) => {
  const { rows } = await query(
    `SELECT p.*, u.first_name AS owner_first_name, u.last_name AS owner_last_name, u.email AS owner_email,
            u.country_code AS owner_country_code, u.phone AS owner_phone,
            (SELECT count(*)::int FROM leads l WHERE l.property_id = p.id) AS lead_count
     FROM properties p JOIN users u ON u.id = p.owner_id ORDER BY p.created_at DESC LIMIT ${EXPORT_LIMIT}`,
  )
  await logAction({ query }, { adminId: req.user.id, action: 'export.properties', targetType: 'user', targetId: req.user.id, note: `${rows.length} rows` })
  sendCsv(res, 'listings', [
    { title: 'Title', value: (r) => r.title },
    { title: 'Status', value: (r) => r.status },
    { title: 'For', value: (r) => r.listing_for },
    { title: 'Category', value: (r) => r.category },
    { title: 'Type', value: (r) => r.sub_type },
    { title: 'City', value: (r) => r.city },
    { title: 'Locality', value: (r) => r.locality },
    { title: 'PIN code', value: (r) => r.pincode },
    { title: 'Price (Rs)', value: (r) => Math.round(Number(r.price_amount)) },
    { title: 'Views', value: (r) => r.views },
    { title: 'Leads', value: (r) => r.lead_count },
    { title: 'Owner', value: (r) => fullName(r, 'owner_') },
    { title: 'Owner email', value: (r) => r.owner_email },
    { title: 'Owner phone', value: (r) => plainPhone(r.owner_country_code, r.owner_phone) },
    { title: 'Posted', value: (r) => r.created_at },
    { title: 'Went live', value: (r) => r.published_at },
  ], rows)
})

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
  // In the review queue: is there already a listing on the site that looks like this one, from anyone?
  const lookalikes = new Map()
  if (status === 'in_review') {
    await Promise.all(rows.map(async (r) => {
      const found = await similarListings(
        { listingFor: r.listing_for, category: r.category, city: r.city, locality: r.locality, bedrooms: r.bedrooms, priceAmount: r.price_amount },
        { excludeId: r.id },
      )
      if (found[0]) lookalikes.set(r.id, { id: found[0].id, title: found[0].title, status: found[0].status, category: found[0].category, sameOwner: found[0].owner_id === r.owner_id })
    }))
  }

  // How many ownership papers each listing has, so the team sees which ones are waiting to be verified
  const paperRows = await query('SELECT property_id, count(*)::int AS count FROM property_documents WHERE property_id = ANY($1) GROUP BY property_id', [rows.map((r) => r.id)])
  const papers = new Map(paperRows.rows.map((r) => [r.property_id, r.count]))

  res.json({
    properties: rows.map((r) => ({ ...toPublicProperty(r, images.get(r.id)), owner: ownerOf(r), possibleDuplicate: lookalikes.get(r.id) || null, documentCount: papers.get(r.id) || 0 })),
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
  // Live again, perhaps at a lower price: tell the buyers who saved it
  if (approved) checkPriceDrop(before.id).catch((err) => console.error('Could not check for a price drop:', err.message))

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

const reasonSchema = z.string().trim().min(5, 'Please give a reason of at least 5 characters, so the owner knows why').max(500)

// Takes a live listing off the site: it becomes "rejected" with the reason, so the owner can fix and resubmit.
// Any open reports about it are closed.
const takeDown = async (client, { before, adminId, reason }) => {
  const { rows } = await client.query(
    `UPDATE properties SET status = 'rejected', rejection_reason = $1, reviewed_by = $2, reviewed_at = now(), updated_at = now()
     WHERE id = $3 AND status = 'live' RETURNING id`,
    [reason, adminId, before.id],
  )
  if (rows.length === 0) {
    throw new ApiError(409, `This listing is "${before.status.replace('_', ' ')}", not live, so it cannot be taken down.`, 'not_live')
  }
  await client.query(
    `UPDATE property_reports SET status = 'resolved', resolution = 'taken_down', resolved_by = $1, resolved_at = now()
     WHERE property_id = $2 AND status = 'open'`,
    [adminId, before.id],
  )
  await logAction(client, { adminId, action: 'property.take_down', targetType: 'property', targetId: before.id, note: reason })
}

const tellOwner = (before, reason, deleted = false) =>
  sendListingTakenDown({ to: before.owner_email, name: before.owner_first_name, title: before.title, reason, deleted })
    .catch((err) => console.error('Could not send the take-down email:', err.message))

// POST /api/admin/properties/:id/take-down  { reason }
router.post('/properties/:id/take-down', async (req, res) => {
  const { reason } = z.object({ reason: reasonSchema }).parse(req.body)
  const before = await findPropertyWithOwner(req.params.id)
  await withTransaction((client) => takeDown(client, { before, adminId: req.user.id, reason }))
  tellOwner(before, reason)
  const row = await findPropertyWithOwner(before.id)
  const images = await loadImages([row.id])
  res.json({ property: { ...toPublicProperty(row, images.get(row.id)), owner: ownerOf(row) } })
})

// POST /api/admin/properties/:id/feature  { days: 7 | 15 | 30 | 0 } — 0 takes the listing out of the featured row
// POST /api/admin/properties/:id/verify  { verified: true | false } — the "Verified" badge, given
// after the team has looked at the ownership papers the lister uploaded
router.post('/properties/:id/verify', async (req, res) => {
  const { verified } = z.object({ verified: z.boolean() }).parse(req.body)
  const before = await findPropertyWithOwner(req.params.id)
  if (verified) {
    const papers = await query('SELECT count(*)::int AS count FROM property_documents WHERE property_id = $1', [before.id])
    if (papers.rows[0].count === 0) throw new ApiError(409, 'This listing has no ownership papers to check yet.', 'no_documents')
  }
  await withTransaction(async (client) => {
    await client.query(`UPDATE properties SET verified_at = ${verified ? 'now()' : 'NULL'}, verified_by = $2 WHERE id = $1`, [before.id, verified ? req.user.id : null])
    await logAction(client, { adminId: req.user.id, action: verified ? 'property.verify' : 'property.unverify', targetType: 'property', targetId: before.id })
  })
  if (verified && !before.verified_at) {
    sendEmail({
      to: before.owner_email,
      notify: { kind: 'listings', link: '/dashboard', title: `"${before.title}" is now Verified`, body: 'Our team checked your ownership papers. Buyers now see a Verified badge on it.' },
      wording: ['listing.verified', { name: before.owner_first_name, title: before.title }],
    }).catch((err) => console.error('Could not tell the lister about the verification:', err.message))
  }
  const row = await findPropertyWithOwner(before.id)
  const images = await loadImages([row.id])
  res.json({ property: { ...toPublicProperty(row, images.get(row.id)), owner: ownerOf(row), documents: await documentsOf(row.id) } })
})

router.post('/properties/:id/feature', async (req, res) => {
  const { days } = z.object({ days: z.union([z.literal(0), z.literal(7), z.literal(15), z.literal(30)]) }).parse(req.body)
  const before = await findPropertyWithOwner(req.params.id)
  if (days > 0 && before.status !== 'live') throw new ApiError(409, 'Only a live listing can be featured.', 'not_live')
  await withTransaction(async (client) => {
    await client.query(
      `UPDATE properties SET featured_until = ${days > 0 ? `now() + make_interval(days => $2)` : 'NULL'} WHERE id = $1`,
      days > 0 ? [before.id, days] : [before.id],
    )
    await logAction(client, {
      adminId: req.user.id, action: days > 0 ? 'property.feature' : 'property.unfeature', targetType: 'property', targetId: before.id,
      note: days > 0 ? `${days} days` : null,
    })
  })
  const row = await findPropertyWithOwner(before.id)
  const images = await loadImages([row.id])
  res.json({ property: { ...toPublicProperty(row, images.get(row.id)), owner: ownerOf(row) } })
})

// POST /api/admin/properties/:id/delete  { reason } — admins only; removes the listing and its photos for good
router.post('/properties/:id/delete', requireRole('admin'), async (req, res) => {
  const { reason } = z.object({ reason: reasonSchema }).parse(req.body)
  const before = await findPropertyWithOwner(req.params.id)
  await withTransaction(async (client) => {
    await client.query('DELETE FROM properties WHERE id = $1', [before.id])
    await logAction(client, { adminId: req.user.id, action: 'property.delete', targetType: 'property', targetId: before.id, note: `${before.title}: ${reason}` })
  })
  await deletePropertyFolder(before.id).catch(() => {})
  tellOwner(before, reason, true)
  res.json({ message: 'Listing deleted.' })
})

/* ---------- Builder projects ---------- */

// GET /api/admin/projects?status=in_review&page=1
router.get('/projects', async (req, res) => {
  const { status, page } = z.object({ status: z.enum(['in_review', 'live', 'rejected', 'all']).default('in_review'), page: pageSchema }).parse(req.query)
  const where = status === 'all' ? '' : 'WHERE p.status = $1'
  const params = status === 'all' ? [] : [status]
  const total = await query(`SELECT count(*)::int AS count FROM projects p ${where}`, params)
  const { rows } = await query(
    `SELECT p.*, u.first_name AS owner_first_name, u.last_name AS owner_last_name, u.email AS owner_email, u.role AS owner_role,
            (SELECT count(*)::int FROM properties x WHERE x.project_id = p.id) AS listing_count
     FROM projects p JOIN users u ON u.id = p.owner_id ${where}
     ORDER BY ${status === 'in_review' ? 'p.updated_at ASC' : 'p.updated_at DESC'} LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`,
    params,
  )
  const images = await loadProjectImages(rows.map((r) => r.id))
  res.json({
    projects: rows.map((r) => ({
      ...toProject(r, images.get(r.id)),
      owner: { name: `${r.owner_first_name} ${r.owner_last_name}`, email: r.owner_email, role: r.owner_role },
    })),
    page,
    pageSize: PAGE_SIZE,
    total: total.rows[0].count,
  })
})

// POST /api/admin/projects/:id/decision  { action: 'approve' } | { action: 'reject' | 'take_down', reason }
router.post('/projects/:id/decision', async (req, res) => {
  const data = z
    .discriminatedUnion('action', [
      z.object({ action: z.literal('approve') }),
      z.object({ action: z.enum(['reject', 'take_down']), reason: reasonSchema }),
    ])
    .parse(req.body)
  const before = await findProject(req.params.id)
  const from = data.action === 'take_down' ? 'live' : 'in_review'
  if (before.status !== from) {
    throw new ApiError(409, `This project is "${before.status.replace('_', ' ')}", so that is not possible.`, 'invalid_status_change')
  }
  const approved = data.action === 'approve'
  await withTransaction(async (client) => {
    await client.query(
      `UPDATE projects SET status = $1, rejection_reason = $2, updated_at = now(),
              published_at = CASE WHEN $1 = 'live' THEN now() ELSE published_at END WHERE id = $3`,
      [approved ? 'live' : 'rejected', approved ? null : data.reason, before.id],
    )
    await logAction(client, { adminId: req.user.id, action: `project.${data.action}`, targetType: 'project', targetId: before.id, note: data.reason })
  })
  const owner = (await query('SELECT email, first_name FROM users WHERE id = $1', [before.owner_id])).rows[0]
  sendListingDecision({ to: owner.email, name: owner.first_name, title: before.name, approved, reason: data.reason, link: '/dashboard?tab=projects' })
    .catch((err) => console.error('Could not send the project decision email:', err.message))
  res.json({ project: toProject(await findProject(before.id)) })
})

/* ---------- Reports from users ---------- */

// GET /api/admin/requirements?page=1 — what buyers have asked for, newest first, with who asked and how many answers came
router.get('/requirements', async (req, res) => {
  const { page } = z.object({ page: pageSchema }).parse(req.query)
  const total = await query('SELECT count(*)::int AS count FROM requirements')
  const { rows } = await query(
    `SELECT r.*, u.first_name, u.last_name, u.email, u.status AS user_status,
            (SELECT count(*)::int FROM requirement_responses a WHERE a.requirement_id = r.id) AS answers
     FROM requirements r JOIN users u ON u.id = r.user_id
     ORDER BY r.created_at DESC, r.id LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`,
  )
  res.json({
    requirements: rows.map((r) => ({
      id: r.id, listingFor: r.listing_for, category: r.category, city: r.city, locality: r.locality, bedrooms: r.bedrooms,
      budgetMax: Number(r.budget_max), note: r.note, createdAt: r.created_at, answers: r.answers,
      // Open, closed by the buyer, or older than the 60 days it is shown for
      state: r.status === 'closed' ? 'closed' : new Date(r.created_at).getTime() < Date.now() - 60 * 86_400_000 ? 'ended' : 'open',
      buyer: { name: `${r.first_name} ${r.last_name}`, email: r.email, suspended: r.user_status !== 'active' },
    })),
    page, pageSize: PAGE_SIZE, total: total.rows[0].count,
  })
})

// GET /api/admin/reviews?status=published|hidden&page=1 — reviews of builders and consultants, newest first
router.get('/reviews', async (req, res) => {
  const { status, page } = z.object({ status: z.enum(['published', 'hidden']).default('published'), page: pageSchema }).parse(req.query)
  const total = await query('SELECT count(*)::int AS count FROM lister_reviews WHERE status = $1', [status])
  const { rows } = await query(
    `SELECT r.id, r.rating, r.comment, r.status, r.created_at, r.lister_id,
            l.first_name AS lister_first, l.last_name AS lister_last, l.company_name,
            a.first_name AS author_first, a.last_name AS author_last, a.email AS author_email
     FROM lister_reviews r JOIN users l ON l.id = r.lister_id JOIN users a ON a.id = r.author_id
     WHERE r.status = $1 ORDER BY r.created_at DESC, r.id LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`,
    [status],
  )
  res.json({
    reviews: rows.map((r) => ({
      id: r.id, rating: r.rating, comment: r.comment, status: r.status, at: r.created_at,
      lister: { id: r.lister_id, name: `${r.lister_first} ${r.lister_last}`, companyName: r.company_name },
      author: { name: `${r.author_first} ${r.author_last}`, email: r.author_email },
    })),
    page, pageSize: PAGE_SIZE, total: total.rows[0].count,
  })
})

// POST /api/admin/reviews/:id/status  { status: 'hidden' | 'published' } — take a review off the site, or put it back
router.post('/reviews/:id/status', async (req, res) => {
  const { status } = z.object({ status: z.enum(['hidden', 'published']) }).parse(req.body)
  if (!uuid.safeParse(req.params.id).success) throw new ApiError(404, 'Review not found.', 'not_found')
  const { rows } = await query('UPDATE lister_reviews SET status = $1 WHERE id = $2 RETURNING id, lister_id, comment', [status, req.params.id])
  if (!rows[0]) throw new ApiError(404, 'Review not found.', 'not_found')
  await logAction({ query }, { adminId: req.user.id, action: status === 'hidden' ? 'review.hide' : 'review.show', targetType: 'user', targetId: rows[0].lister_id, note: rows[0].comment.slice(0, 120) })
  res.json({ ok: true })
})

// GET /api/admin/area-reviews?status=published|hidden&page=1 — what people wrote about localities, newest first
router.get('/area-reviews', async (req, res) => {
  const { status, page } = z.object({ status: z.enum(['published', 'hidden']).default('published'), page: pageSchema }).parse(req.query)
  const total = await query('SELECT count(*)::int AS count FROM area_reviews WHERE status = $1', [status])
  const { rows } = await query(
    `SELECT r.id, r.city, r.locality, r.rating, r.connection, r.good, r.bad, r.status, r.created_at,
            a.first_name, a.last_name, a.email
     FROM area_reviews r JOIN users a ON a.id = r.author_id
     WHERE r.status = $1 ORDER BY r.created_at DESC, r.id LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`,
    [status],
  )
  res.json({
    reviews: rows.map((r) => ({
      id: r.id, rating: r.rating, connection: r.connection, good: r.good || '', bad: r.bad || '', status: r.status, at: r.created_at,
      area: { name: `${r.locality}, ${r.city}`, path: areaPath(r.city, r.locality) },
      author: { name: `${r.first_name} ${r.last_name}`, email: r.email },
    })),
    page, pageSize: PAGE_SIZE, total: total.rows[0].count,
  })
})

// POST /api/admin/area-reviews/:id/status  { status: 'hidden' | 'published' }
router.post('/area-reviews/:id/status', async (req, res) => {
  const { status } = z.object({ status: z.enum(['hidden', 'published']) }).parse(req.body)
  if (!uuid.safeParse(req.params.id).success) throw new ApiError(404, 'Review not found.', 'not_found')
  const { rows } = await query('UPDATE area_reviews SET status = $1 WHERE id = $2 RETURNING id, author_id, city, locality, good, bad', [status, req.params.id])
  if (!rows[0]) throw new ApiError(404, 'Review not found.', 'not_found')
  await logAction({ query }, {
    adminId: req.user.id, action: status === 'hidden' ? 'review.hide' : 'review.show', targetType: 'user', targetId: rows[0].author_id,
    note: `${rows[0].locality}, ${rows[0].city}: ${rows[0].good || rows[0].bad || ''}`.slice(0, 120),
  })
  res.json({ ok: true })
})

// GET /api/admin/reports?status=open&page=1 — oldest first while open, newest first once resolved
router.get('/reports', async (req, res) => {
  const { status, page } = z.object({ status: z.enum(['open', 'resolved']).default('open'), page: pageSchema }).parse(req.query)
  const total = await query('SELECT count(*)::int AS count FROM property_reports WHERE status = $1', [status])
  const { rows } = await query(
    `SELECT r.id, r.reason, r.details, r.status, r.resolution, r.created_at, r.resolved_at,
            p.id AS property_id, p.title, p.status AS property_status, p.category, p.listing_for, p.city, p.locality,
            u.first_name, u.last_name, u.email,
            (SELECT count(*)::int FROM property_reports o WHERE o.property_id = r.property_id) AS reports_on_listing
     FROM property_reports r JOIN properties p ON p.id = r.property_id JOIN users u ON u.id = r.reporter_id
     WHERE r.status = $1
     ORDER BY ${status === 'open' ? 'r.created_at ASC' : 'r.resolved_at DESC'}
     LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`,
    [status],
  )
  res.json({
    reports: rows.map((r) => ({
      id: r.id,
      reason: r.reason,
      details: r.details,
      status: r.status,
      resolution: r.resolution,
      createdAt: r.created_at,
      resolvedAt: r.resolved_at,
      reportsOnListing: r.reports_on_listing,
      reporter: { name: `${r.first_name} ${r.last_name}`, email: r.email },
      property: {
        id: r.property_id, title: r.title, status: r.property_status, category: r.category, listingFor: r.listing_for,
        location: [r.locality, r.city].filter(Boolean).join(', '),
      },
    })),
    page,
    pageSize: PAGE_SIZE,
    total: total.rows[0].count,
  })
})

// POST /api/admin/reports/:id/resolve  { action: 'dismiss' } or { action: 'take_down', reason }
router.post('/reports/:id/resolve', async (req, res) => {
  if (!uuid.safeParse(req.params.id).success) throw new ApiError(404, 'Report not found.', 'not_found')
  const data = z
    .discriminatedUnion('action', [
      z.object({ action: z.literal('dismiss') }),
      z.object({ action: z.literal('take_down'), reason: reasonSchema }),
    ])
    .parse(req.body)
  const report = (await query('SELECT id, property_id, status FROM property_reports WHERE id = $1', [req.params.id])).rows[0]
  if (!report) throw new ApiError(404, 'Report not found.', 'not_found')
  if (report.status !== 'open') throw new ApiError(409, 'This report has already been handled.', 'already_resolved')

  if (data.action === 'dismiss') {
    await query(
      `UPDATE property_reports SET status = 'resolved', resolution = 'dismissed', resolved_by = $1, resolved_at = now() WHERE id = $2`,
      [req.user.id, report.id],
    )
    return res.json({ message: 'Report dismissed.' })
  }
  const before = await findPropertyWithOwner(report.property_id)
  await withTransaction((client) => takeDown(client, { before, adminId: req.user.id, reason: data.reason }))
  tellOwner(before, data.reason)
  res.json({ message: 'Listing taken down.' })
})

/* ---------- Announcement at the top of every page (admins only) ---------- */

const toAnnouncement = (a) => ({
  message: a?.message || '',
  linkUrl: a?.link_url || '',
  linkLabel: a?.link_label || '',
  tone: a?.tone || 'info',
  active: !!a?.active,
  endsAt: a?.ends_at || null,
  updatedAt: a?.updated_at || null,
  // What visitors see right now
  showing: !!a && a.active && a.message !== '' && (!a.ends_at || new Date(a.ends_at) > new Date()),
})
const announcementSchema = z.object({
  message: z.string().trim().max(160, 'Please keep the message within 160 letters').default(''),
  // Only an address on this site or a full https address: nothing that could run code or hide where it goes
  linkUrl: z.string().trim().max(300).regex(/^(\/(?!\/)[^\s]*|https:\/\/[^\s]+)$/, 'Start the link with / (a page on this site) or https://').or(z.literal('')).default(''),
  linkLabel: z.string().trim().max(30, 'Please keep the button text within 30 letters').default(''),
  tone: z.enum(['info', 'good', 'warning']).default('info'),
  active: z.boolean().default(false),
  endsAt: z.iso.datetime({ offset: true }).nullable().default(null),
}).superRefine((data, ctx) => {
  if (data.active && !data.message) ctx.addIssue({ code: 'custom', path: ['message'], message: 'Please write the message first' })
  if (data.linkUrl && !data.linkLabel) ctx.addIssue({ code: 'custom', path: ['linkLabel'], message: 'Please write the text for the button' })
  if (data.endsAt && data.active && new Date(data.endsAt) <= new Date()) ctx.addIssue({ code: 'custom', path: ['endsAt'], message: 'Please choose a time in the future' })
})

// GET /api/admin/announcement
router.get('/announcement', requireRole('admin'), async (req, res) => {
  const { rows } = await query('SELECT * FROM site_announcement')
  res.json({ announcement: toAnnouncement(rows[0]) })
})

// PUT /api/admin/announcement  { message, linkUrl, linkLabel, tone, active, endsAt }
router.put('/announcement', requireRole('admin'), async (req, res) => {
  const data = announcementSchema.parse(req.body)
  const before = (await query('SELECT * FROM site_announcement')).rows[0]
  // People who closed the old message should see a new or changed one
  const changed = !before || before.message !== data.message || (before.link_url || '') !== data.linkUrl || (!before.active && data.active)
  const { rows } = await query(
    `INSERT INTO site_announcement (id, message, link_url, link_label, tone, active, ends_at, version, updated_at, updated_by)
     VALUES (true, $1, $2, $3, $4, $5, $6, 1, now(), $7)
     ON CONFLICT (id) DO UPDATE SET message = $1, link_url = $2, link_label = $3, tone = $4, active = $5, ends_at = $6,
       version = site_announcement.version + $8, updated_at = now(), updated_by = $7
     RETURNING *`,
    [data.message, data.linkUrl || null, data.linkUrl ? data.linkLabel : null, data.tone, data.active, data.endsAt, req.user.id, changed ? 1 : 0],
  )
  await logAction({ query }, {
    adminId: req.user.id, action: data.active ? 'announcement.on' : 'announcement.off', targetType: 'user', targetId: req.user.id,
    note: data.message.slice(0, 160),
  })
  res.json({ announcement: toAnnouncement(rows[0]), message: data.active ? 'The announcement is now showing on the website.' : 'Saved. The announcement is switched off.' })
})

/* ---------- Site settings (admins only) ---------- */

const settingsSchema = z.object(Object.fromEntries(SETTINGS.map((s) => [s.key, s.type === 'boolean'
  ? z.boolean()
  : z.number({ error: 'Please enter a number' }).int('Please enter a whole number').min(s.min, `Please enter ${s.min} or more`).max(s.max, `Please enter ${s.max} or less`)])))
const settingsView = async () => {
  const { rows } = await query(
    `SELECT s.key, s.updated_at, u.first_name, u.last_name FROM site_settings s LEFT JOIN users u ON u.id = s.updated_by ORDER BY s.updated_at DESC LIMIT 1`,
  )
  return {
    settings: currentSettings(),
    defaults: settingDefaults(),
    limits: Object.fromEntries(SETTINGS.filter((s) => s.type === 'number').map((s) => [s.key, { min: s.min, max: s.max }])),
    updatedAt: rows[0]?.updated_at || null,
    updatedBy: rows[0]?.first_name ? `${rows[0].first_name} ${rows[0].last_name || ''}`.trim() : null,
  }
}

// GET /api/admin/settings
router.get('/settings', requireRole('admin'), async (req, res) => {
  await applySettings()
  res.json(await settingsView())
})

// PUT /api/admin/settings  { listingDays, listingsPerDay, contactsPerDay, maxImagesPerProperty, watermarkPhotos }
router.put('/settings', requireRole('admin'), async (req, res) => {
  const data = settingsSchema.parse(req.body)
  const before = currentSettings()
  const changed = SETTINGS.filter((s) => before[s.key] !== data[s.key])
  for (const s of changed) {
    await query(
      `INSERT INTO site_settings (key, value, updated_at, updated_by) VALUES ($1, $2::jsonb, now(), $3)
       ON CONFLICT (key) DO UPDATE SET value = $2::jsonb, updated_at = now(), updated_by = $3`,
      [s.key, JSON.stringify(data[s.key]), req.user.id],
    )
  }
  await applySettings()
  if (changed.length > 0) {
    await logAction({ query }, {
      adminId: req.user.id, action: 'settings.update', targetType: 'user', targetId: req.user.id,
      note: changed.map((s) => `${s.key}: ${before[s.key]} to ${data[s.key]}`).join(', ').slice(0, 300),
    })
  }
  res.json({ ...(await settingsView()), message: changed.length > 0 ? 'Saved. The new settings are in use now.' : 'Nothing was changed.' })
})

/* ---------- Wording of the emails (admins only) ---------- */

// The heading an email is listed under in Admin → Emails, from the first part of its key
const EMAIL_GROUPS = { listing: 'Listings', enquiry: 'Leads and messages', message: 'Leads and messages', brochure: 'Leads and messages', visit: 'Visits', price: 'Alerts and requests', search: 'Alerts and requests', request: 'Alerts and requests', review: 'Reviews', password: 'Account' }

const templateView = (template, saved) => ({
  key: template.key,
  group: EMAIL_GROUPS[template.key.split('.')[0]] || 'Other',
  name: template.name,
  when: template.when,
  subject: saved?.subject ?? template.subject,
  body: saved?.body ?? template.body,
  original: { subject: template.subject, body: template.body },
  changed: Boolean(saved),
  updatedAt: saved?.updated_at || null,
  // The words in curly brackets that can be used, what each stands for, and which must stay
  fields: Object.entries(template.fields).map(([word, meaning]) => ({ word, meaning, required: (template.required || []).includes(word) })),
  // Made-up values for the preview
  sample: { dashboard: `${config.appUrl}/dashboard`, contact: `${config.appUrl}/contact`, ...template.sample },
})
const savedTemplates = async () => Object.fromEntries((await query('SELECT * FROM email_templates')).rows.map((r) => [r.key, r]))
const templateOr404 = (key) => {
  const template = findTemplate(key)
  if (!template) throw new ApiError(404, 'We do not have this email.', 'not_found')
  return template
}
const wordingSchema = z.object({
  subject: z.string().trim().min(5, 'Please write the subject').max(150, 'Please keep the subject within 150 letters').refine((v) => !/[\r\n]/.test(v), 'The subject must be one line'),
  body: z.string().trim().min(20, 'Please write the email').max(2000, 'Please keep the email within 2,000 letters'),
})

// GET /api/admin/email-templates
router.get('/email-templates', requireRole('admin'), async (req, res) => {
  const saved = await savedTemplates()
  res.json({ templates: EMAIL_TEMPLATES.map((t) => templateView(t, saved[t.key])) })
})

// PUT /api/admin/email-templates/:key  { subject, body }
router.put('/email-templates/:key', requireRole('admin'), async (req, res) => {
  const template = templateOr404(req.params.key)
  const data = wordingSchema.parse(req.body)
  const fields = []
  for (const [field, text] of [['subject', data.subject], ['body', data.body]]) {
    const unknown = wordsIn(text).filter((w) => !(w in template.fields))
    if (unknown.length > 0) fields.push({ field, message: `We cannot fill in {${unknown[0]}}. Please use only the words listed below the email.` })
  }
  const missing = (template.required || []).filter((w) => !wordsIn(data.body).includes(w))
  if (missing.length > 0 && !fields.some((f) => f.field === 'body')) fields.push({ field: 'body', message: `The email must keep {${missing[0]}}, or the person will not get what they need.` })
  if (fields.length > 0) throw new ApiError(400, 'Please check the wording.', 'validation_error', fields)
  const { rows } = await query(
    `INSERT INTO email_templates (key, subject, body, updated_at, updated_by) VALUES ($1, $2, $3, now(), $4)
     ON CONFLICT (key) DO UPDATE SET subject = $2, body = $3, updated_at = now(), updated_by = $4 RETURNING *`,
    [template.key, data.subject, data.body, req.user.id],
  )
  await logAction({ query }, { adminId: req.user.id, action: 'email.update', targetType: 'user', targetId: req.user.id, note: template.name })
  res.json({ template: templateView(template, rows[0]), message: 'Saved. New emails will use this wording.' })
})

// DELETE /api/admin/email-templates/:key — back to the original wording
router.delete('/email-templates/:key', requireRole('admin'), async (req, res) => {
  const template = templateOr404(req.params.key)
  const { rowCount } = await query('DELETE FROM email_templates WHERE key = $1', [template.key])
  if (rowCount > 0) await logAction({ query }, { adminId: req.user.id, action: 'email.reset', targetType: 'user', targetId: req.user.id, note: template.name })
  res.json({ template: templateView(template, null), message: 'The original wording is back.' })
})

/* ---------- Cities and localities (admins only) ---------- */

const cityName = z.string().trim().min(2, 'Please enter the name').max(60)
const duplicate = (err, message) => {
  if (err.code === '23505') throw new ApiError(409, message, 'duplicate')
  throw err
}
const findCity = async (id) => {
  if (!uuid.safeParse(id).success) throw new ApiError(404, 'City not found.', 'not_found')
  const { rows } = await query('SELECT id, name, state, launch, active FROM cities WHERE id = $1', [id])
  if (!rows[0]) throw new ApiError(404, 'City not found.', 'not_found')
  return rows[0]
}

// GET /api/admin/locations — every city, switched off ones too, with localities and live listing counts
router.get('/locations', requireRole('admin'), async (req, res) => {
  const [cities, localities] = await Promise.all([
    query(`SELECT c.id, c.name, c.state, c.launch, c.active,
                  (SELECT count(*)::int FROM properties p WHERE p.status = 'live' AND lower(p.city) = lower(c.name)) AS live_listings
           FROM cities c ORDER BY c.launch DESC, c.sort_order`),
    query(`SELECT id, city_id, name FROM localities ORDER BY ${NATURAL_ORDER}`),
  ])
  res.json({
    cities: cities.rows.map((c) => ({
      id: c.id, name: c.name, state: c.state, launch: c.launch, active: c.active, liveListings: c.live_listings,
      localities: localities.rows.filter((l) => l.city_id === c.id).map((l) => ({ id: l.id, name: l.name })),
    })),
  })
})

// POST /api/admin/cities  { name, state?, launch? }
router.post('/cities', requireRole('admin'), async (req, res) => {
  const data = z.object({ name: cityName, state: z.string().trim().max(60).default(''), launch: z.boolean().default(false) }).parse(req.body)
  const { rows } = await query('INSERT INTO cities (name, state, launch) VALUES ($1, $2, $3) RETURNING id', [data.name, data.state, data.launch])
    .catch((err) => duplicate(err, `"${data.name}" is already in the list.`))
  res.status(201).json({ city: { ...(await findCity(rows[0].id)), localities: [], liveListings: 0 } })
})

// PATCH /api/admin/cities/:id  { name?, state?, launch?, active? }
router.patch('/cities/:id', requireRole('admin'), async (req, res) => {
  const city = await findCity(req.params.id)
  const data = z
    .object({ name: cityName, state: z.string().trim().max(60), launch: z.boolean(), active: z.boolean() })
    .partial()
    .parse(req.body)
  const next = { ...city, ...data }
  await query('UPDATE cities SET name = $1, state = $2, launch = $3, active = $4 WHERE id = $5', [next.name, next.state, next.launch, next.active, city.id])
    .catch((err) => duplicate(err, `"${next.name}" is already in the list.`))
  res.json({ city: await findCity(city.id) })
})

// DELETE /api/admin/cities/:id — removes the city and its localities from the lists; listings are not touched
router.delete('/cities/:id', requireRole('admin'), async (req, res) => {
  const city = await findCity(req.params.id)
  await query('DELETE FROM cities WHERE id = $1', [city.id])
  res.json({ message: 'City removed.' })
})

// POST /api/admin/cities/:id/localities  { names: ['Sector 151', 'Sector 152'] } — names already there are skipped
router.post('/cities/:id/localities', requireRole('admin'), async (req, res) => {
  const city = await findCity(req.params.id)
  const { names } = z.object({ names: z.array(cityName).min(1, 'Please enter at least one locality').max(100) }).parse(req.body)
  const { rows } = await query(
    `INSERT INTO localities (city_id, name) SELECT $1, n FROM unnest($2::text[]) AS n
     ON CONFLICT DO NOTHING RETURNING id, name`,
    [city.id, names.filter((n, i) => names.findIndex((o) => o.toLowerCase() === n.toLowerCase()) === i)],
  )
  res.status(201).json({ added: rows })
})

// DELETE /api/admin/localities/:id
router.delete('/localities/:id', requireRole('admin'), async (req, res) => {
  if (!uuid.safeParse(req.params.id).success) throw new ApiError(404, 'Locality not found.', 'not_found')
  const { rowCount } = await query('DELETE FROM localities WHERE id = $1', [req.params.id])
  if (!rowCount) throw new ApiError(404, 'Locality not found.', 'not_found')
  res.json({ message: 'Locality removed.' })
})

/* ---------- Messages from the contact page ---------- */

// GET /api/admin/messages?status=new&page=1
router.get('/messages', async (req, res) => {
  const { status, page } = z.object({ status: z.enum(['new', 'handled', 'all']).default('new'), page: pageSchema }).parse(req.query)
  const where = status === 'all' ? '' : 'WHERE status = $1'
  const params = status === 'all' ? [] : [status]
  const total = await query(`SELECT count(*)::int AS count FROM contact_messages ${where}`, params)
  const { rows } = await query(
    `SELECT id, kind, subject, name, email, phone, message, rating, page, status, created_at AS "createdAt"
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

// The account an admin is about to change: never their own, never another admin's
const findChangeableUser = async (req) => {
  if (!uuid.safeParse(req.params.id).success) throw new ApiError(404, 'User not found.', 'not_found')
  if (req.params.id === req.user.id) throw new ApiError(400, 'You cannot change your own account here.', 'cannot_change_self')
  const { rows } = await query(`SELECT ${USER_COLUMNS} FROM users WHERE id = $1`, [req.params.id])
  if (!rows[0]) throw new ApiError(404, 'User not found.', 'not_found')
  if (rows[0].role === 'admin') throw new ApiError(403, 'Another admin account cannot be changed from the panel.', 'cannot_change_admin')
  return rows[0]
}

// POST /api/admin/users/:id/two-step-off — for a person who lost their phone and their backup codes
router.post('/users/:id/two-step-off', requireRole('admin'), async (req, res) => {
  if (!uuid.safeParse(req.params.id).success) throw new ApiError(404, 'User not found.', 'not_found')
  // Your own two-step login is switched off from your account, where your password and a code are asked
  if (req.params.id === req.user.id) throw new ApiError(400, 'Turn off your own two-step login from Account → Profile.', 'own_account')
  const { rows } = await query('SELECT id, email, totp_enabled_at FROM users WHERE id = $1', [req.params.id])
  if (!rows[0]) throw new ApiError(404, 'User not found.', 'not_found')
  if (!rows[0].totp_enabled_at) throw new ApiError(409, 'Two-step login is not on for this user.', 'two_step_off')
  await turnOff(rows[0].id)
  await logAction({ query }, { adminId: req.user.id, action: 'user.two_step_off', targetType: 'user', targetId: rows[0].id })
  res.json({ ok: true })
})

// POST /api/admin/users/:id/role  { role } — for example, make someone a moderator. Takes effect at once.
router.post('/users/:id/role', requireRole('admin'), async (req, res) => {
  const { role } = z.object({ role: z.enum(USER_ROLES, { message: 'Please choose a role' }) }).parse(req.body)
  const before = await findChangeableUser(req)
  const user = await withTransaction(async (client) => {
    const { rows } = await client.query(`UPDATE users SET role = $1, updated_at = now() WHERE id = $2 RETURNING ${USER_COLUMNS}`, [role, before.id])
    await logAction(client, { adminId: req.user.id, action: 'user.role', targetType: 'user', targetId: before.id, note: `${before.role} -> ${role}` })
    return rows[0]
  })
  res.json({ user: { ...toPublicUser(user), status: user.status } })
})

// POST /api/admin/users/:id/delete  { reason } — removes the account for good, with its listings, photos,
// projects, shortlist, enquiries and visits. Suspending is the gentler choice and can be undone.
router.post('/users/:id/delete', requireRole('admin'), async (req, res) => {
  const { reason } = z.object({ reason: reasonSchema }).parse(req.body)
  const before = await findChangeableUser(req)
  const folders = await query('SELECT id FROM properties WHERE owner_id = $1 UNION SELECT id FROM projects WHERE owner_id = $1', [before.id])
  await withTransaction(async (client) => {
    await client.query('DELETE FROM users WHERE id = $1', [before.id])
    await logAction(client, { adminId: req.user.id, action: 'user.delete', targetType: 'user', targetId: before.id, note: `${before.email}: ${reason}` })
  })
  await Promise.all(folders.rows.map((r) => deletePropertyFolder(r.id).catch(() => {})))
  res.json({ message: 'User deleted.' })
})

export default router
