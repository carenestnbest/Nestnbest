// Builder projects — SRS module M10.
// A builder or consultant creates a project page, adds photos and attaches their own listings.
// Like listings, a project is reviewed by the team before the public sees it.
import { Router } from 'express'
import { z } from 'zod'
import { query, withTransaction } from '../db/pool.js'
import { ApiError } from '../middleware/errors.js'
import { optionalAuth, requireAuth, requireRole, requireVerified } from '../middleware/auth.js'
import fs from 'node:fs'
import multer from 'multer'
import { brochurePath, deleteBrochure, deleteFile, deletePropertyFolder, saveBrochure, savePropertyImage } from '../services/storage.js'
import { loadImages, toCard, uploadImages } from './properties.js'
import { buyerName, buyerPhone, checkDailyLimit, checkNotBlocked, enquirySchema } from './leads.js'
import { sendEmail, sendNewEnquiry } from '../services/notifier.js'

const router = Router()

const PROJECT_ROLES = ['builder', 'consultant', 'admin']
const STAFF_ROLES = ['admin', 'moderator']
export const STAGES = ['New Launch', 'Under Construction', 'Ready to Move']
const MAX_PHOTOS = 12
const PAGE_SIZE = 12
const uuid = z.uuid()

// Optional text: trimmed, '' becomes null
const text = (max) => z.string().trim().max(max).transform((v) => v || null).nullish()
const count = (max) => z.coerce.number().int().min(0).max(max).nullish().transform((v) => v || null)
const rupees = z.coerce.number().min(0).max(1e12).nullish().transform((v) => (v ? Math.round(v) : null))

const projectSchema = z
  .object({
    name: z.string().trim().min(3, 'Please enter the project name').max(120),
    builderName: z.string().trim().min(2, 'Please enter the builder or developer name').max(120),
    description: text(4000),
    city: z.string().trim().min(2, 'City is required').max(60),
    locality: text(120),
    address: text(300),
    pincode: z.string().trim().regex(/^[1-9][0-9]{5}$/, 'Enter a 6-digit PIN code').nullish().or(z.literal('')).transform((v) => v || null),
    stage: z.enum(STAGES, { message: 'Please choose the project stage' }),
    possession: text(60),
    reraId: text(60),
    totalTowers: count(500),
    totalUnits: count(100000),
    landArea: text(60),
    unitTypes: text(120),
    // Each kind of unit with its size in sq.ft and its price; empty rows from the form are dropped
    units: z
      .array(z.object({
        name: z.string().trim().max(40).default(''),
        area: z.coerce.number().min(0).max(1_000_000).nullish().transform((v) => (v ? Math.round(v) : null)),
        price: rupees,
      }))
      .max(30, 'A project can list up to 30 unit types')
      .default([])
      .transform((list) => list.filter((u) => u.name)),
    paymentPlan: text(1500),
    priceMin: rupees,
    priceMax: rupees,
    amenities: z.array(z.string().trim().min(1).max(60)).max(60).default([]),
  })
  .refine((d) => !d.priceMin || !d.priceMax || d.priceMax >= d.priceMin, { message: 'The highest price must not be below the starting price', path: ['priceMax'] })

const COLUMNS = {
  name: 'name', builderName: 'builder_name', description: 'description', city: 'city', locality: 'locality',
  address: 'address', pincode: 'pincode', stage: 'stage', possession: 'possession', reraId: 'rera_id',
  totalTowers: 'total_towers', totalUnits: 'total_units', landArea: 'land_area', unitTypes: 'unit_types',
  priceMin: 'price_min', priceMax: 'price_max', amenities: 'amenities', units: 'units', paymentPlan: 'payment_plan',
}
// The list of unit types is kept as JSON in one column
const stored = (data, key) => (key === 'units' ? JSON.stringify(data.units) : data[key])

const money = (n) => {
  const trim = (v) => String(Number(v.toFixed(2)))
  if (n >= 1e7) return `₹${trim(n / 1e7)} Cr`
  if (n >= 1e5) return `₹${trim(n / 1e5)} Lakh`
  return `₹${Number(n).toLocaleString('en-IN')}`
}
const priceText = (min, max) => {
  if (min && max && max > min) return `${money(min)} - ${money(max)}`
  if (min) return `${money(min)} onwards`
  if (max) return `Up to ${money(max)}`
  return 'Price on request'
}

export const toProject = (row, images = []) => ({
  id: row.id,
  ownerId: row.owner_id,
  name: row.name,
  builderName: row.builder_name,
  description: row.description,
  city: row.city,
  locality: row.locality,
  address: row.address,
  pincode: row.pincode,
  location: [row.locality, row.city].filter(Boolean).join(', '),
  stage: row.stage,
  possession: row.possession,
  reraId: row.rera_id,
  totalTowers: row.total_towers,
  totalUnits: row.total_units,
  landArea: row.land_area,
  unitTypes: row.unit_types,
  priceMin: row.price_min === null ? null : Number(row.price_min),
  priceMax: row.price_max === null ? null : Number(row.price_max),
  priceDisplay: priceText(Number(row.price_min), Number(row.price_max)),
  amenities: row.amenities,
  // The file itself is given only through GET /api/projects/:id/brochure, after sign-in
  hasBrochure: Boolean(row.brochure_file),
  brochureName: row.brochure_file ? row.brochure_name : null,
  units: (row.units || []).map((u) => ({ name: u.name, area: u.area || null, price: u.price || null, priceDisplay: u.price ? money(u.price) : 'Price on request' })),
  paymentPlan: row.payment_plan,
  status: row.status,
  rejectionReason: row.rejection_reason,
  publishedAt: row.published_at,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  listingCount: row.listing_count ?? undefined,
  images: images.map((i) => ({ id: i.id, url: i.url, thumbUrl: i.thumb_url || i.url })),
  coverImage: images[0]?.url || null,
  coverThumb: images[0]?.thumb_url || images[0]?.url || null,
})

export const loadProjectImages = async (ids) => {
  const byProject = new Map(ids.map((id) => [id, []]))
  if (ids.length === 0) return byProject
  const { rows } = await query('SELECT id, project_id, url, thumb_url FROM project_images WHERE project_id = ANY($1) ORDER BY sort_order, created_at', [ids])
  rows.forEach((r) => byProject.get(r.project_id).push(r))
  return byProject
}
const withImages = async (rows) => {
  const images = await loadProjectImages(rows.map((r) => r.id))
  return rows.map((r) => toProject(r, images.get(r.id)))
}

// Live listings attached to a project, counted for cards
const LIVE_LISTINGS = `(SELECT count(*)::int FROM properties x JOIN users xu ON xu.id = x.owner_id
                        WHERE x.project_id = p.id AND x.status = 'live' AND xu.status = 'active') AS listing_count`
const PUBLIC = `p.status = 'live' AND u.status = 'active'`

export const findProject = async (id) => {
  const { rows } = uuid.safeParse(id).success ? await query('SELECT * FROM projects WHERE id = $1', [id]) : { rows: [] }
  if (!rows[0]) throw new ApiError(404, 'Project not found.', 'not_found')
  return rows[0]
}
// The project's own lister, or an admin
const findOwnProject = async (req) => {
  const project = await findProject(req.params.id)
  if (project.owner_id !== req.user.id && req.user.role !== 'admin') throw new ApiError(404, 'Project not found.', 'not_found')
  return project
}

/* ---------- Lister ---------- */

// GET /api/projects/mine — with the lister's own listings, so they can be attached
router.get('/mine', requireAuth, requireRole(...PROJECT_ROLES), async (req, res) => {
  const [projects, listings] = await Promise.all([
    query(`SELECT p.*, ${LIVE_LISTINGS} FROM projects p WHERE p.owner_id = $1 ORDER BY p.created_at DESC`, [req.user.id]),
    query(`SELECT id, title, status, project_id FROM properties WHERE owner_id = $1 AND status NOT IN ('sold', 'rented') ORDER BY created_at DESC LIMIT 500`, [req.user.id]),
  ])
  res.json({
    projects: await withImages(projects.rows),
    listings: listings.rows.map((l) => ({ id: l.id, title: l.title, status: l.status, projectId: l.project_id })),
  })
})

// POST /api/projects — goes to "in review" until the team approves it
router.post('/', requireAuth, requireRole(...PROJECT_ROLES), requireVerified, async (req, res) => {
  const data = projectSchema.parse(req.body)
  const mine = await query('SELECT count(*)::int AS count FROM projects WHERE owner_id = $1', [req.user.id])
  if (mine.rows[0].count >= 50 && req.user.role !== 'admin') throw new ApiError(409, 'You can have up to 50 projects.', 'project_limit')
  const keys = Object.keys(COLUMNS)
  const { rows } = await query(
    `INSERT INTO projects (owner_id, ${keys.map((k) => COLUMNS[k]).join(', ')})
     VALUES ($1, ${keys.map((_, i) => `$${i + 2}`).join(', ')}) RETURNING *`,
    [req.user.id, ...keys.map((k) => stored(data, k))],
  )
  res.status(201).json({ project: toProject(rows[0]) })
})

// PUT /api/projects/:id — a live or rejected project goes back to review because its content changed
router.put('/:id', requireAuth, async (req, res) => {
  const project = await findOwnProject(req)
  const data = projectSchema.parse(req.body)
  const keys = Object.keys(COLUMNS)
  const byTeam = project.owner_id !== req.user.id
  const { rows } = await query(
    `UPDATE projects SET ${keys.map((k, i) => `${COLUMNS[k]} = $${i + 1}`).join(', ')}, updated_at = now(),
            status = $${keys.length + 2}, rejection_reason = CASE WHEN $${keys.length + 2} = 'in_review' THEN NULL ELSE rejection_reason END
     WHERE id = $${keys.length + 1} RETURNING *`,
    [...keys.map((k) => stored(data, k)), project.id, byTeam ? project.status : 'in_review'],
  )
  res.json({ project: (await withImages(rows))[0] })
})

// DELETE /api/projects/:id — its listings stay, they just no longer belong to a project
router.delete('/:id', requireAuth, async (req, res) => {
  const project = await findOwnProject(req)
  await query('DELETE FROM projects WHERE id = $1', [project.id])
  await deletePropertyFolder(project.id).catch(() => {})
  await deleteBrochure(project.id).catch(() => {})
  res.json({ message: 'Project deleted.' })
})

// PUT /api/projects/:id/listings  { propertyIds: [...] } — exactly these listings of mine belong to the project
router.put('/:id/listings', requireAuth, async (req, res) => {
  const project = await findOwnProject(req)
  const { propertyIds } = z.object({ propertyIds: z.array(uuid).max(500) }).parse(req.body)
  await withTransaction(async (client) => {
    await client.query('UPDATE properties SET project_id = NULL WHERE project_id = $1 AND NOT (id = ANY($2))', [project.id, propertyIds])
    // Only the project lister's own listings can be attached
    await client.query('UPDATE properties SET project_id = $1 WHERE id = ANY($2) AND owner_id = $3', [project.id, propertyIds, project.owner_id])
  })
  const { rows } = await query('SELECT id FROM properties WHERE project_id = $1', [project.id])
  res.json({ propertyIds: rows.map((r) => r.id) })
})

// POST /api/projects/:id/images — photos are cleaned and resized like listing photos
router.post('/:id/images', requireAuth, uploadImages, async (req, res) => {
  const project = await findOwnProject(req)
  const files = req.files || []
  if (files.length === 0) throw new ApiError(400, 'Please choose at least one photo.', 'no_files')
  const existing = await query('SELECT count(*)::int AS count, coalesce(max(sort_order), 0) AS last FROM project_images WHERE project_id = $1', [project.id])
  if (existing.rows[0].count + files.length > MAX_PHOTOS) throw new ApiError(400, `A project can have up to ${MAX_PHOTOS} photos.`, 'too_many_images')

  const saved = []
  try {
    for (const file of files) {
      const image = await savePropertyImage(project.id, file.buffer)
      if (!image) throw new ApiError(400, 'Only JPG, PNG or WebP photos can be uploaded. One of the files is not a photo or is damaged.', 'invalid_image')
      saved.push(image)
    }
    const images = []
    let order = existing.rows[0].last
    for (const image of saved) {
      order += 1
      const { rows } = await query(
        `INSERT INTO project_images (project_id, url, thumb_url, sort_order) VALUES ($1, $2, $3, $4) RETURNING id, url, thumb_url AS "thumbUrl"`,
        [project.id, image.url, image.thumbUrl, order],
      )
      images.push(rows[0])
    }
    res.status(201).json({ images })
  } catch (err) {
    await Promise.all(saved.flatMap((image) => [deleteFile(image.url), deleteFile(image.thumbUrl)]))
    throw err
  }
})

// DELETE /api/projects/:id/images/:imageId
router.delete('/:id/images/:imageId', requireAuth, async (req, res) => {
  const project = await findOwnProject(req)
  if (!uuid.safeParse(req.params.imageId).success) throw new ApiError(404, 'Photo not found.', 'not_found')
  const { rows } = await query('DELETE FROM project_images WHERE id = $1 AND project_id = $2 RETURNING url, thumb_url', [req.params.imageId, project.id])
  if (!rows[0]) throw new ApiError(404, 'Photo not found.', 'not_found')
  await Promise.all([deleteFile(rows[0].url), deleteFile(rows[0].thumb_url)])
  res.json({ message: 'Photo deleted.' })
})

/* ---------- Brochure (F5.8) ---------- */

const BROCHURE_MB = 10
const brochureUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: BROCHURE_MB * 1024 * 1024, files: 1 } })
const uploadBrochure = (req, res, next) => {
  brochureUpload.single('brochure')(req, res, (err) => {
    if (!err) return next()
    if (err.code === 'LIMIT_FILE_SIZE') return next(new ApiError(400, `The brochure must be ${BROCHURE_MB} MB or smaller.`, 'file_too_large'))
    next(new ApiError(400, 'The upload could not be read. Please try again.', 'upload_failed'))
  })
}

// POST /api/projects/:id/brochure — form field "brochure": one PDF. Replaces the one before.
router.post('/:id/brochure', requireAuth, uploadBrochure, async (req, res) => {
  const project = await findOwnProject(req)
  if (!req.file) throw new ApiError(400, 'Please choose the brochure file.', 'no_files')
  const name = await saveBrochure(project.id, req.file.buffer)
  if (!name) throw new ApiError(400, 'The brochure must be a PDF file.', 'invalid_file')
  // The name buyers get when they download it: the project's name, never the uploaded file's own name
  const shown = `${project.name.replace(/[^A-Za-z0-9 ]+/g, ' ').trim().replace(/\s+/g, '-').slice(0, 60) || 'Project'}-brochure.pdf`
  await query('UPDATE projects SET brochure_file = $1, brochure_name = $2 WHERE id = $3', [name, shown, project.id])
  res.status(201).json({ hasBrochure: true, brochureName: shown })
})

// DELETE /api/projects/:id/brochure
router.delete('/:id/brochure', requireAuth, async (req, res) => {
  const project = await findOwnProject(req)
  await query('UPDATE projects SET brochure_file = NULL, brochure_name = NULL WHERE id = $1', [project.id])
  await deleteBrochure(project.id).catch(() => {})
  res.json({ hasBrochure: false })
})

// GET /api/projects/:id/brochure — signed-in people only. The download is recorded as a lead for the builder.
router.get('/:id/brochure', requireAuth, requireVerified, async (req, res) => {
  const { project, owner, open } = await findOpenProject(req)
  const own = owner.id === req.user.id || STAFF_ROLES.includes(req.user.role)
  if (!open && !own) throw new ApiError(404, 'Project not found.', 'not_found')
  const file = brochurePath(project.id, project.brochure_file)
  if (!file || !fs.existsSync(file)) throw new ApiError(404, 'This project has no brochure.', 'not_found')

  if (!own) {
    await checkNotBlocked(owner.id, req.user.id)
    const before = await findProjectLead(project.id, req.user.id)
    await checkDailyLimit(req.user, before)
    await query(
      `INSERT INTO leads (project_id, property_title, owner_id, buyer_id, buyer_name, buyer_phone, brochure_at)
       VALUES ($1, $2, $3, $4, $5, $6, now())
       ON CONFLICT (project_id, buyer_id) WHERE project_id IS NOT NULL
       DO UPDATE SET brochure_at = now(), updated_at = now()`,
      [project.id, project.name, owner.id, req.user.id, buyerName(req.user), buyerPhone(req.user)],
    )
    // The builder hears about the first download by each person, not every repeat
    if (!before?.brochure_at) {
      const who = buyerName(req.user)
      sendEmail({
        to: owner.email,
        notify: { kind: 'leads', link: '/dashboard?tab=leads', title: `${who} downloaded your brochure`, body: project.name },
        subject: `${who} downloaded the brochure of ${project.name}`,
        text: `Hi ${owner.first_name},\n\n${who} downloaded the brochure of "${project.name}" on Nestnbest.\n\nPhone: ${buyerPhone(req.user) || 'not given'}\nEmail: ${req.user.email}\n\nThey are now in your Leads. A quick call while they are reading often helps.`,
      }).catch((err) => console.error('Could not tell the builder about a brochure download:', err.message))
    }
  }
  res.set({ 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' })
  res.download(file, project.brochure_name || 'brochure.pdf')
})

/* ---------- Construction updates (F5.6) ---------- */

const MAX_UPDATES = 60
const toUpdate = (r) => ({ id: r.id, note: r.note, progress: r.progress, image: r.image_url, thumb: r.thumb_url || r.image_url, at: r.created_at })
const updatesOf = async (projectId) =>
  (await query('SELECT * FROM project_updates WHERE project_id = $1 ORDER BY created_at DESC, id LIMIT $2', [projectId, MAX_UPDATES])).rows.map(toUpdate)

// POST /api/projects/:id/updates — form fields: note, progress (0 to 100, optional), images (one photo, optional).
// An update shows at once on a live project; the team can remove one that is wrong.
router.post('/:id/updates', requireAuth, uploadImages, async (req, res) => {
  const project = await findOwnProject(req)
  const data = z
    .object({
      note: z.string().trim().min(5, 'Please write a few words about the progress').max(600, 'Please keep the update under 600 characters'),
      progress: z.union([z.literal(''), z.coerce.number().int().min(0, 'Progress is between 0 and 100').max(100, 'Progress is between 0 and 100')]).optional().transform((v) => (v === '' || v === undefined ? null : v)),
    })
    .parse(req.body)
  const files = req.files || []
  if (files.length > 1) throw new ApiError(400, 'An update can carry one photo.', 'too_many_files')
  const count = await query('SELECT count(*)::int AS count FROM project_updates WHERE project_id = $1', [project.id])
  if (count.rows[0].count >= MAX_UPDATES) throw new ApiError(409, `A project can have up to ${MAX_UPDATES} updates. Delete an old one first.`, 'too_many_updates')

  let image = null
  if (files[0]) {
    image = await savePropertyImage(project.id, files[0].buffer)
    if (!image) throw new ApiError(400, 'Only a JPG, PNG or WebP photo can be uploaded. The file is not a photo or is damaged.', 'invalid_image')
  }
  try {
    const { rows } = await query(
      'INSERT INTO project_updates (project_id, note, progress, image_url, thumb_url) VALUES ($1, $2, $3, $4, $5) RETURNING *',
      [project.id, data.note, data.progress, image?.url || null, image?.thumbUrl || null],
    )
    res.status(201).json({ update: toUpdate(rows[0]) })
  } catch (err) {
    if (image) await Promise.all([deleteFile(image.url), deleteFile(image.thumbUrl)])
    throw err
  }
})

// DELETE /api/projects/:id/updates/:updateId — the lister, or any of the team
router.delete('/:id/updates/:updateId', requireAuth, async (req, res) => {
  const project = STAFF_ROLES.includes(req.user.role) ? await findProject(req.params.id) : await findOwnProject(req)
  if (!uuid.safeParse(req.params.updateId).success) throw new ApiError(404, 'Update not found.', 'not_found')
  const { rows } = await query('DELETE FROM project_updates WHERE id = $1 AND project_id = $2 RETURNING image_url, thumb_url', [req.params.updateId, project.id])
  if (!rows[0]) throw new ApiError(404, 'Update not found.', 'not_found')
  await Promise.all([rows[0].image_url && deleteFile(rows[0].image_url), rows[0].thumb_url && deleteFile(rows[0].thumb_url)])
  res.json({ message: 'Update deleted.' })
})

/* ---------- Public ---------- */

// GET /api/projects?city=Noida&stage=New Launch&q=&page=1 — live projects, newest first
router.get('/', async (req, res) => {
  const where = [PUBLIC]
  const params = []
  const add = (value) => `$${params.push(value)}`
  if (typeof req.query.city === 'string' && req.query.city.trim()) where.push(`lower(p.city) = lower(${add(req.query.city.trim().slice(0, 60))})`)
  if (STAGES.includes(req.query.stage)) where.push(`p.stage = ${add(req.query.stage)}`)
  if (typeof req.query.q === 'string' && req.query.q.trim()) {
    where.push(`concat_ws(' ', p.name, p.builder_name, p.locality, p.city) ILIKE ${add(`%${req.query.q.trim().slice(0, 80).replace(/[\\%_]/g, '\\$&')}%`)}`)
  }
  const page = /^[1-9]\d{0,3}$/.test(req.query.page || '') ? Number(req.query.page) : 1
  const from = `FROM projects p JOIN users u ON u.id = p.owner_id WHERE ${where.join(' AND ')}`
  const [total, found] = await Promise.all([
    query(`SELECT count(*)::int AS count ${from}`, params),
    query(`SELECT p.*, ${LIVE_LISTINGS} ${from} ORDER BY p.published_at DESC NULLS LAST, p.id LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`, params),
  ])
  const projects = (await withImages(found.rows)).map(({ ownerId, rejectionReason, ...project }) => project)
  res.json({ projects, total: total.rows[0].count, page, pageSize: PAGE_SIZE })
})

// Live projects of one lister, for their profile page
export const liveProjectsOf = async (ownerId) => {
  const { rows } = await query(
    `SELECT p.*, ${LIVE_LISTINGS} FROM projects p JOIN users u ON u.id = p.owner_id
     WHERE ${PUBLIC} AND p.owner_id = $1 ORDER BY p.published_at DESC NULLS LAST, p.id LIMIT 12`,
    [ownerId],
  )
  return (await withImages(rows)).map(({ ownerId: hidden, rejectionReason, ...project }) => project)
}

// GET /api/projects/:id — the public sees live projects; the lister and the team see any status
router.get('/:id', optionalAuth, async (req, res) => {
  const row = await findProject(req.params.id)
  const owner = (await query('SELECT status FROM users WHERE id = $1', [row.owner_id])).rows[0]
  const canSeeAll = req.user?.id === row.owner_id || STAFF_ROLES.includes(req.user?.role)
  if (!canSeeAll && (row.status !== 'live' || owner.status !== 'active')) throw new ApiError(404, 'Project not found.', 'not_found')

  const project = (await withImages([row]))[0]
  if (!canSeeAll) {
    delete project.ownerId
    delete project.rejectionReason
  }
  const listings = await query(
    `SELECT x.* FROM properties x JOIN users xu ON xu.id = x.owner_id
     WHERE x.project_id = $1 AND x.status = 'live' AND xu.status = 'active' ORDER BY x.price_amount, x.id LIMIT 60`,
    [row.id],
  )
  const images = await loadImages(listings.rows.map((r) => r.id))
  res.json({ project, listings: listings.rows.map((r) => toCard(r, images.get(r.id))), updates: await updatesOf(row.id) })
})

/* ---------- Enquiries on a project ---------- */

const findProjectLead = async (projectId, buyerId) =>
  (await query('SELECT * FROM leads WHERE project_id = $1 AND buyer_id = $2', [projectId, buyerId])).rows[0]

// A project other people can enquire about: live, by an active account
const findOpenProject = async (req) => {
  const project = await findProject(req.params.id)
  const owner = (await query('SELECT id, status, email, first_name FROM users WHERE id = $1', [project.owner_id])).rows[0]
  return { project, owner, open: project.status === 'live' && owner.status === 'active' }
}

// GET /api/projects/:id/enquiry — whether this user has already asked about the project
router.get('/:id/enquiry', requireAuth, async (req, res) => {
  const { project, owner, open } = await findOpenProject(req)
  if (owner.id === req.user.id) return res.json({ own: true, enquiredAt: null, message: null })
  if (!open) throw new ApiError(404, 'Project not found.', 'not_found')
  const lead = await findProjectLead(project.id, req.user.id)
  res.json({ enquiredAt: lead?.enquired_at || null, message: lead?.message || null })
})

// POST /api/projects/:id/enquiries  { message, name?, phone? } — goes to the builder's Leads.
// Sending again changes the saved enquiry instead of adding a second one.
router.post('/:id/enquiries', requireAuth, requireVerified, async (req, res) => {
  const data = enquirySchema.parse(req.body)
  const { project, owner, open } = await findOpenProject(req)
  if (!open) throw new ApiError(404, 'Project not found.', 'not_found')
  if (owner.id === req.user.id) throw new ApiError(400, 'This is your own project.', 'own_listing')
  await checkNotBlocked(owner.id, req.user.id)
  const before = await findProjectLead(project.id, req.user.id)
  await checkDailyLimit(req.user, before)

  const name = data.name || buyerName(req.user)
  const phone = data.phone || buyerPhone(req.user)
  const { rows } = await query(
    `INSERT INTO leads (project_id, property_title, owner_id, buyer_id, buyer_name, buyer_phone, message, enquired_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, now())
     ON CONFLICT (project_id, buyer_id) WHERE project_id IS NOT NULL
     DO UPDATE SET message = EXCLUDED.message, buyer_name = EXCLUDED.buyer_name, buyer_phone = EXCLUDED.buyer_phone,
                   enquired_at = now(), updated_at = now()
     RETURNING enquired_at, message`,
    [project.id, project.name, owner.id, req.user.id, name, phone, data.message],
  )
  if (!(before?.enquired_at && before.message === data.message)) {
    sendNewEnquiry({
      to: owner.email, ownerName: owner.first_name, title: project.name,
      buyerName: name, buyerPhone: phone, buyerEmail: req.user.email, message: data.message,
    }).catch((err) => console.error('Could not send the enquiry email:', err.message))
  }
  res.status(before ? 200 : 201).json({ enquiredAt: rows[0].enquired_at, message: rows[0].message })
})

export default router
