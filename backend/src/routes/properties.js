// Post and manage property listings — SRS module M4
import { BULK_MAX_ROWS, bulkTemplate, readBulkFile } from '../services/bulkListings.js'
import { isCountedSearch, logSearch } from '../services/searchLog.js'
import { Router } from 'express'
import multer from 'multer'
import { z } from 'zod'
import config from '../config.js'
import { query, withTransaction } from '../db/pool.js'
import { ApiError } from '../middleware/errors.js'
import { optionalAuth, requireAuth, requireRole, requireVerified } from '../middleware/auth.js'
import fs from 'node:fs'
import { deleteDocument, deleteFile, deletePropertyFolder, documentPath, saveDocument, savePropertyImage } from '../services/storage.js'
import { buildSearch, PAGE_SIZE } from '../services/propertySearch.js'
import { isNewView } from '../services/views.js'
import { checkPriceDrop, priceDropOf, priceHistoryOf } from '../services/priceDrops.js'
import { similarListings } from '../services/duplicates.js'
import { priceCheckOf } from '../services/priceCheck.js'

// Average and count of a lister's published reviews (kept here so this file does not depend on the reviews routes)
const listerRating = async (listerId) => {
  const { rows } = await query("SELECT count(*)::int AS count, round(avg(rating), 1)::float AS average FROM lister_reviews WHERE lister_id = $1 AND status = 'published'", [listerId])
  return { count: rows[0].count, average: rows[0].count ? rows[0].average : null }
}

const router = Router()

const LISTER_ROLES = ['owner', 'builder', 'consultant', 'admin']
const STAFF_ROLES = ['admin', 'moderator', 'support']
const IMAGE_CATEGORIES = ['bedroom', 'bathroom', 'livingRoom', 'kitchen', 'balcony', 'parking', 'other', 'floorPlan']

// The 11-letter id inside a YouTube address (watch, youtu.be, shorts, embed, live); null for anything else
export const youtubeId = (value) => {
  let url
  try { url = new URL(String(value || '').trim()) } catch { return null }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
  const host = url.hostname.replace(/^(www|m)\./, '')
  const id = host === 'youtu.be' ? url.pathname.slice(1)
    : host === 'youtube.com' ? (url.pathname === '/watch' ? url.searchParams.get('v') : (/^\/(shorts|embed|live)\/([^/?]+)/.exec(url.pathname) || [])[2])
      : null
  return /^[A-Za-z0-9_-]{11}$/.test(id || '') ? id : null
}

// A 360° tour link from a site we can show inside the page, in its clean form; null for anything else.
//   https://kuula.co/share/7l3Yq/collection/7PsTH  (a Kuula "post" link is turned into its "share" form)
//   https://my.matterport.com/show/?m=NHcj2tbncSU
export const tourLink = (value) => {
  let url
  try { url = new URL(String(value || '').trim()) } catch { return null }
  if (url.protocol !== 'https:') return null
  const host = url.hostname.replace(/^www\./, '')
  if (host === 'kuula.co') {
    const path = /^\/(?:share|post)\/((?:[A-Za-z0-9]+\/)?(?:collection\/)?[A-Za-z0-9]+)\/?$/.exec(url.pathname)
    return path ? `https://kuula.co/share/${path[1]}` : null
  }
  if (host === 'my.matterport.com' && /^\/show\/?$/.test(url.pathname)) {
    const id = url.searchParams.get('m') || ''
    return /^[A-Za-z0-9]{11,25}$/.test(id) ? `https://my.matterport.com/show/?m=${id}` : null
  }
  return null
}
const PRICE_MULTIPLIERS = { Thousand: 1_000, Lakh: 100_000, Crore: 10_000_000 }

/* ---------- Input rules ---------- */

// Optional short text: trims, and turns '' into null
const text = (max = 200) =>
  z
    .union([z.string(), z.number()])
    .transform((v) => String(v).trim())
    .pipe(z.string().max(max))
    .transform((v) => (v === '' ? null : v))
    .nullish()

// Optional positive number: accepts '' / null (-> null) or a number / numeric text
const positiveNumber = (label) =>
  z
    .union([z.string(), z.number()])
    .nullish()
    .transform((v, ctx) => {
      if (v === null || v === undefined || String(v).trim() === '') return null
      const n = Number(v)
      if (!Number.isFinite(n) || n <= 0) {
        ctx.addIssue({ code: 'custom', message: `${label} must be a number greater than 0` })
        return z.NEVER
      }
      return n
    })

// "greater  noida" and "NOIDA" are saved as "Greater Noida" and "Noida", so search groups them together
const city = text(100).transform((v) => (v ? v.replace(/\s+/g, ' ').toLowerCase().replace(/(^|[\s(-])\S/g, (c) => c.toUpperCase()) : v))

const propertyFields = {
  listingFor: z.enum(['sale', 'rent'], { message: 'Please choose sale or rent' }),
  category: z.enum(['residential', 'commercial', 'land', 'industrial', 'pg'], { message: 'Please choose a property type' }),
  subType: z.string().trim().min(1, 'Property subtype is required').max(100),
  title: text(150),
  description: text(5000),

  country: text(60),
  pincode: z.string().trim().regex(/^[0-9A-Za-z -]{3,10}$/, 'Please enter a valid PIN code'),
  state: text(), district: text(), city, locality: text(), neighbourhood: text(),
  projectName: text(), builderName: text(), societyName: text(), towerBlock: text(),
  floorNumber: text(40), totalFloors: text(40), reraId: text(60),
  // Stored in one clean form, whatever kind of YouTube address was pasted
  videoUrl: z.string().trim().max(300).nullish()
    .refine((v) => !v || youtubeId(v), 'Please paste a YouTube link, for example https://youtu.be/abc123XYZ_0')
    .transform((v) => (v ? `https://www.youtube.com/watch?v=${youtubeId(v)}` : null)),
  // A 360° tour: only from the sites the page can show (Kuula, Matterport), saved in its clean form
  tourUrl: z.string().trim().max(300).nullish()
    .refine((v) => !v || tourLink(v), 'Please paste a tour link from Kuula (https://kuula.co/share/...) or Matterport (https://my.matterport.com/show/?m=...)')
    .transform((v) => (v ? tourLink(v) : null)),

  bedrooms: text(10), bathrooms: text(10), balconies: text(10),
  furnishing: text(60), facing: text(40), possession: text(100),
  ownershipType: text(60), constructionStatus: text(60), postedBy: text(40), saleType: text(100),
  amenities: z.array(z.string().trim().max(60)).max(60).default([]),

  price: positiveNumber('Price').refine((v) => v !== null, 'Price is required'),
  priceUnit: z.enum(['Thousand', 'Lakh', 'Crore'], { message: 'Please choose a price unit' }),
  priceNegotiable: z.boolean().default(false),
  securityDeposit: text(40),
  superArea: positiveNumber('Super area'),
  builtUpArea: positiveNumber('Built-up area'),
  areaUnit: z.string().trim().max(20).default('sq.ft'),

  // Any other answers from the form, kept as they are
  details: z
    .record(z.string(), z.unknown())
    .default({})
    .refine((d) => JSON.stringify(d).length <= 20_000, 'Too much extra detail was sent'),

  contactName: text(120), contactPhone: text(20), contactEmail: text(160), contactTime: text(60),
}

const checkAreas = (data, ctx) => {
  if (data.superArea === null && data.builtUpArea === null) {
    ctx.addIssue({ code: 'custom', path: ['superArea'], message: 'Please enter the super area or the built-up area' })
  }
  if (data.superArea && data.builtUpArea && data.builtUpArea > data.superArea) {
    ctx.addIssue({ code: 'custom', path: ['builtUpArea'], message: 'Built-up area cannot be more than super area' })
  }
}

const createSchema = z
  .object({ ...propertyFields, saveAsDraft: z.boolean().default(false) })
  .superRefine(checkAreas)

const uuidSchema = z.uuid()

/* ---------- Helpers ---------- */

const buildTitle = (d) => {
  if (d.title) return d.title
  const bhk = d.category === 'residential' && d.bedrooms ? `${d.bedrooms} BHK ` : ''
  const place = [d.locality, d.city].filter(Boolean).join(', ') || d.pincode
  return `${bhk}${d.subType} for ${d.listingFor === 'rent' ? 'Rent' : 'Sale'} in ${place}`.slice(0, 150)
}

const formatPrice = (row) => {
  const value = Number(row.price_value)
  return `₹${Number.isInteger(value) ? value : value.toFixed(2)} ${row.price_unit}${row.listing_for === 'rent' ? ' /month' : ''}`
}

// Shape of a listing sent to the frontend
export const toPublicProperty = (row, images = []) => ({
  id: row.id,
  ownerId: row.owner_id,
  listingFor: row.listing_for,
  category: row.category,
  subType: row.sub_type,
  title: row.title,
  description: row.description,
  country: row.country, pincode: row.pincode, state: row.state, district: row.district, city: row.city,
  locality: row.locality, neighbourhood: row.neighbourhood, projectName: row.project_name,
  builderName: row.builder_name, societyName: row.society_name, towerBlock: row.tower_block,
  floorNumber: row.floor_number, totalFloors: row.total_floors, reraId: row.rera_id,
  videoUrl: row.video_url, videoId: youtubeId(row.video_url),
  // A 360° walk-through on Kuula or Matterport; checked again on the way out
  tourUrl: tourLink(row.tour_url),
  location: [row.locality, row.city].filter(Boolean).join(', ') || row.pincode,
  projectId: row.project_id,
  bedrooms: row.bedrooms, bathrooms: row.bathrooms, balconies: row.balconies,
  furnishing: row.furnishing, facing: row.facing, possession: row.possession,
  ownershipType: row.ownership_type, constructionStatus: row.construction_status,
  postedBy: row.posted_by, saleType: row.sale_type,
  amenities: row.amenities,
  // When a live listing will expire unless it is renewed
  expiresAt: row.status === 'live' && row.published_at
    ? new Date(new Date(row.published_at).getTime() + config.listingDays * 86_400_000)
    : null,
  price: Number(row.price_value),
  priceUnit: row.price_unit,
  priceAmount: Number(row.price_amount),
  // Put in front by the team until this moment (see Admin → Listings → Manage)
  featured: row.status === 'live' && Boolean(row.featured_until) && new Date(row.featured_until) > new Date(),
  // The team has checked this listing's ownership papers
  verified: Boolean(row.verified_at),
  // When the place can be visited: null = any day, 8 am to 8 pm (F8.2)
  visitHours: row.visit_hours || null,
  featuredUntil: row.featured_until || null,
  priceDisplay: formatPrice(row),
  // { wasDisplay, percent, at } for 30 days after the price came down; otherwise null
  priceDrop: row.status === 'live' ? priceDropOf(row) : null,
  priceNegotiable: row.price_negotiable,
  securityDeposit: row.security_deposit,
  superArea: row.super_area === null ? null : Number(row.super_area),
  builtUpArea: row.built_up_area === null ? null : Number(row.built_up_area),
  areaUnit: row.area_unit,
  details: row.details,
  contactName: row.contact_name, contactPhone: row.contact_phone,
  contactEmail: row.contact_email, contactTime: row.contact_time,
  status: row.status,
  rejectionReason: row.rejection_reason,
  views: row.views,
  publishedAt: row.published_at,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  // thumbUrl is the small copy for cards; photos uploaded before it existed use the large one
  images: images.map((img) => ({ id: img.id, category: img.category, url: img.url, thumbUrl: img.thumb_url || img.url })),
  coverImage: images[0]?.url || null,
  coverThumb: images[0]?.thumb_url || images[0]?.url || null,
})

// Database column for each input field
const COLUMNS = {
  listingFor: 'listing_for', category: 'category', subType: 'sub_type', title: 'title', description: 'description',
  country: 'country', pincode: 'pincode', state: 'state', district: 'district', city: 'city', locality: 'locality',
  neighbourhood: 'neighbourhood', projectName: 'project_name', builderName: 'builder_name',
  societyName: 'society_name', towerBlock: 'tower_block', floorNumber: 'floor_number', totalFloors: 'total_floors',
  reraId: 'rera_id', videoUrl: 'video_url', tourUrl: 'tour_url', bedrooms: 'bedrooms', bathrooms: 'bathrooms', balconies: 'balconies', furnishing: 'furnishing',
  facing: 'facing', possession: 'possession', ownershipType: 'ownership_type',
  constructionStatus: 'construction_status', postedBy: 'posted_by', saleType: 'sale_type', amenities: 'amenities',
  priceNegotiable: 'price_negotiable', securityDeposit: 'security_deposit', superArea: 'super_area',
  builtUpArea: 'built_up_area', areaUnit: 'area_unit', details: 'details', contactName: 'contact_name',
  contactPhone: 'contact_phone', contactEmail: 'contact_email', contactTime: 'contact_time',
}

// Turns validated input into { column: value } ready for SQL
const toRow = (data) => {
  const row = {}
  for (const [field, column] of Object.entries(COLUMNS)) {
    if (data[field] !== undefined) row[column] = field === 'details' ? JSON.stringify(data[field]) : data[field]
  }
  row.country = row.country || 'India'
  row.title = buildTitle(data)
  row.price_value = data.price
  row.price_unit = data.priceUnit
  row.price_amount = data.price * PRICE_MULTIPLIERS[data.priceUnit]
  return row
}

export const loadImages = async (propertyIds) => {
  if (propertyIds.length === 0) return new Map()
  const { rows } = await query(
    `SELECT id, property_id, category, url, thumb_url FROM property_images
     WHERE property_id = ANY($1) ORDER BY (category = 'floorPlan'), sort_order, created_at`, // floor plans last, so a photo is the cover
    [propertyIds],
  )
  const byProperty = new Map()
  for (const img of rows) {
    if (!byProperty.has(img.property_id)) byProperty.set(img.property_id, [])
    byProperty.get(img.property_id).push(img)
  }
  return byProperty
}

export const findProperty = async (id) => {
  if (!uuidSchema.safeParse(id).success) throw new ApiError(404, 'Property not found.', 'not_found')
  const { rows } = await query('SELECT * FROM properties WHERE id = $1', [id])
  if (!rows[0]) throw new ApiError(404, 'Property not found.', 'not_found')
  return rows[0]
}

// Loads a listing and checks the signed-in user owns it (admins may manage any listing)
const findOwnProperty = async (req) => {
  const property = await findProperty(req.params.id)
  if (property.owner_id !== req.user.id && req.user.role !== 'admin') {
    throw new ApiError(404, 'Property not found.', 'not_found')
  }
  return property
}

/* ---------- Visiting hours (F8.2) ---------- */

export const VISIT_DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']
const halfHour = z.string().regex(/^(0[89]|1[0-9]|20):(00|30)$/, 'Please choose a time between 8:00 am and 8:00 pm')
const visitHoursSchema = z
  .object({
    days: z.array(z.enum(VISIT_DAYS)).min(1, 'Please choose at least one day').max(7),
    from: halfHour,
    to: halfHour,
  })
  .refine((h) => h.to <= '20:00' && h.from < h.to, { message: 'The closing time must be after the opening time', path: ['to'] })

// PUT /api/properties/:id/visit-hours  { days, from, to } or { any: true }
// The lister's own arrangement, not part of what a moderator approves: the listing stays as it is.
router.put('/:id/visit-hours', requireAuth, async (req, res) => {
  const property = await findOwnProperty(req)
  let hours = null
  if (!req.body?.any) {
    const data = visitHoursSchema.parse(req.body)
    const days = VISIT_DAYS.filter((d) => data.days.includes(d))
    // Every day for the whole day is the same as no limit
    hours = days.length === 7 && data.from === '08:00' && data.to === '20:00' ? null : { days, from: data.from, to: data.to }
  }
  await query('UPDATE properties SET visit_hours = $1 WHERE id = $2', [hours ? JSON.stringify(hours) : null, property.id])
  res.json({ visitHours: hours })
})

/* ---------- Ownership papers (F12.3, F12.4) ---------- */

const DOCUMENT_KINDS = ['Sale deed or allotment letter', 'Property tax receipt', 'Electricity or water bill', 'Builder buyer agreement', 'Other']
const MAX_DOCUMENTS = 5
const documentUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: config.maxImageSizeMb * 1024 * 1024, files: 1 } })
const uploadDocument = (req, res, next) => {
  documentUpload.single('document')(req, res, (err) => {
    if (!err) return next()
    if (err.code === 'LIMIT_FILE_SIZE') return next(new ApiError(400, `Each paper must be ${config.maxImageSizeMb} MB or smaller.`, 'file_too_large'))
    next(new ApiError(400, 'The upload could not be read. Please try again.', 'upload_failed'))
  })
}
// The lister of the listing, or anyone on the team
const findForPapers = async (req) => {
  const property = await findProperty(req.params.id)
  if (property.owner_id !== req.user.id && !STAFF_ROLES.includes(req.user.role)) throw new ApiError(404, 'Property not found.', 'not_found')
  return property
}
const toDocument = (r) => ({ id: r.id, kind: r.kind, name: r.shown_name, uploadedAt: r.created_at })
export const documentsOf = async (propertyId) =>
  (await query('SELECT * FROM property_documents WHERE property_id = $1 ORDER BY created_at, id', [propertyId])).rows.map(toDocument)

// GET /api/properties/:id/documents — the papers and whether the listing is verified (lister and team only)
router.get('/:id/documents', requireAuth, async (req, res) => {
  const property = await findForPapers(req)
  res.set('Cache-Control', 'private, no-store')
  res.json({ documents: await documentsOf(property.id), verified: Boolean(property.verified_at), verifiedAt: property.verified_at, kinds: DOCUMENT_KINDS })
})

// POST /api/properties/:id/documents — form fields: document (one PDF, JPG, PNG or WebP), kind
router.post('/:id/documents', requireAuth, uploadDocument, async (req, res) => {
  const property = await findOwnProperty(req)
  if (!req.file) throw new ApiError(400, 'Please choose the file.', 'no_files')
  const kind = DOCUMENT_KINDS.includes(req.body.kind) ? req.body.kind : 'Other'
  const count = await query('SELECT count(*)::int AS count FROM property_documents WHERE property_id = $1', [property.id])
  if (count.rows[0].count >= MAX_DOCUMENTS) throw new ApiError(400, `A listing can have up to ${MAX_DOCUMENTS} papers. Remove one first.`, 'too_many_files')
  const saved = await saveDocument(property.id, req.file.buffer)
  if (!saved) throw new ApiError(400, 'Please upload a PDF, or a JPG, PNG or WebP photo of the paper.', 'invalid_file')
  // Downloads get a plain name made here, never the name the file was uploaded with
  const shown = `${kind.replace(/[^A-Za-z0-9]+/g, '-')}-${count.rows[0].count + 1}.${saved.type}`
  const { rows } = await query(
    'INSERT INTO property_documents (property_id, kind, file_name, shown_name) VALUES ($1, $2, $3, $4) RETURNING *',
    [property.id, kind, saved.name, shown],
  )
  res.status(201).json({ document: toDocument(rows[0]) })
})

// GET /api/properties/:id/documents/:documentId/file — opens one paper, always as a download
router.get('/:id/documents/:documentId/file', requireAuth, async (req, res) => {
  const property = await findForPapers(req)
  const found = z.uuid().safeParse(req.params.documentId).success
    ? (await query('SELECT * FROM property_documents WHERE id = $1 AND property_id = $2', [req.params.documentId, property.id])).rows[0]
    : null
  const file = found && documentPath(property.id, found.file_name)
  if (!file || !fs.existsSync(file)) throw new ApiError(404, 'That paper is not available.', 'not_found')
  res.set({ 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' })
  res.download(file, found.shown_name)
})

// DELETE /api/properties/:id/documents/:documentId — the lister removes a paper
router.delete('/:id/documents/:documentId', requireAuth, async (req, res) => {
  const property = await findOwnProperty(req)
  if (!z.uuid().safeParse(req.params.documentId).success) throw new ApiError(404, 'That paper is not available.', 'not_found')
  const { rows } = await query('DELETE FROM property_documents WHERE id = $1 AND property_id = $2 RETURNING file_name', [req.params.documentId, property.id])
  if (!rows[0]) throw new ApiError(404, 'That paper is not available.', 'not_found')
  await deleteDocument(property.id, rows[0].file_name)
  res.json({ message: 'Removed.' })
})

/* ---------- Routes ---------- */

// POST /api/properties — create a listing. It goes to "in review" until a moderator approves it.
// POST /api/properties/duplicate-check { listingFor, category, city, locality, bedrooms, price, priceUnit, excludeId }
// Asked by the post form before submitting: the person's own listings that look like this one.
router.post('/duplicate-check', requireAuth, requireRole(...LISTER_ROLES), async (req, res) => {
  const data = z.object({
    listingFor: z.enum(['sale', 'rent']), category: z.string().max(40), city: z.string().max(200).default(''), locality: z.string().max(200).nullish(),
    bedrooms: z.union([z.string(), z.number()]).nullish(), price: z.coerce.number().positive(), priceUnit: z.enum(['Thousand', 'Lakh', 'Crore']),
    excludeId: z.uuid().nullish(),
  }).safeParse(req.body)
  // An unfinished form simply has nothing to compare yet
  if (!data.success) return res.json({ duplicates: [] })
  const d = data.data
  const found = await similarListings(
    { listingFor: d.listingFor, category: d.category, city: d.city, locality: d.locality, bedrooms: d.bedrooms, priceAmount: d.price * PRICE_MULTIPLIERS[d.priceUnit] },
    { excludeId: d.excludeId || null, ownerId: req.user.id },
  )
  res.json({ duplicates: found.map((p) => ({ id: p.id, title: p.title, status: p.status, category: p.category })) })
})

router.post('/', requireAuth, requireRole(...LISTER_ROLES), requireVerified, async (req, res) => {
  if (req.user.role !== 'admin') {
    const recent = await query(`SELECT count(*)::int AS count FROM properties WHERE owner_id = $1 AND created_at > now() - interval '24 hours'`, [req.user.id])
    if (recent.rows[0].count >= config.listingsPerDay) {
      throw new ApiError(429, `You can post up to ${config.listingsPerDay} listings in 24 hours. Please try again tomorrow.`, 'listing_limit')
    }
  }
  const data = createSchema.parse(req.body)
  const row = toRow(data)
  row.owner_id = req.user.id
  row.status = data.saveAsDraft ? 'draft' : 'in_review'

  const columns = Object.keys(row)
  const { rows } = await query(
    `INSERT INTO properties (${columns.join(', ')})
     VALUES (${columns.map((_, i) => `$${i + 1}`).join(', ')})
     RETURNING *`,
    columns.map((c) => row[c]),
  )
  res.status(201).json({ property: toPublicProperty(rows[0]) })
})

/* ---------- Many listings from one spreadsheet file (builders and consultants) ---------- */
const BULK_ROLES = ['builder', 'consultant', 'admin']
// The most listings one account may add in 24 hours when it uploads files
const BULK_PER_DAY = 100

// GET /api/properties/bulk/template.csv — the empty file to fill in
router.get('/bulk/template.csv', requireAuth, requireRole(...BULK_ROLES), (req, res) => {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8')
  res.setHeader('Content-Disposition', 'attachment; filename="nestnbest-listings-template.csv"')
  res.setHeader('Cache-Control', 'no-store')
  res.send(bulkTemplate())
})

// POST /api/properties/bulk  { csv, create } — checks every line of the file. With create: true the
// lines that are ready are added as drafts: the lister adds photos and submits each one for review.
router.post('/bulk', requireAuth, requireRole(...BULK_ROLES), requireVerified, async (req, res) => {
  const { csv, create } = z.object({ csv: z.string().min(1, 'Please choose a file').max(400_000, 'The file is too big'), create: z.boolean().default(false) }).parse(req.body)
  const file = readBulkFile(csv, createSchema, buildTitle)
  if (file.error) throw new ApiError(400, file.error, 'bad_file')
  const ready = file.rows.filter((r) => r.data)

  let created = 0
  if (create && ready.length > 0) {
    if (req.user.role !== 'admin') {
      const recent = await query(`SELECT count(*)::int AS count FROM properties WHERE owner_id = $1 AND created_at > now() - interval '24 hours'`, [req.user.id])
      if (recent.rows[0].count + ready.length > BULK_PER_DAY) {
        throw new ApiError(429, `You can add up to ${BULK_PER_DAY} listings in 24 hours. You have added ${recent.rows[0].count} so far.`, 'listing_limit')
      }
    }
    // All or none: a problem half-way leaves nothing behind
    await withTransaction(async (client) => {
      for (const item of ready) {
        const row = toRow(item.data)
        row.owner_id = req.user.id
        row.status = 'draft'
        const columns = Object.keys(row)
        await client.query(`INSERT INTO properties (${columns.join(', ')}) VALUES (${columns.map((_, i) => `$${i + 1}`).join(', ')})`, columns.map((c) => row[c]))
      }
    })
    created = ready.length
  }
  res.status(created > 0 ? 201 : 200).json({
    rows: file.rows.map(({ line, title, problems }) => ({ line, title, problems })),
    ready: ready.length,
    withProblems: file.rows.length - ready.length,
    created,
    maxRows: BULK_MAX_ROWS,
  })
})

// GET /api/properties/mine — the signed-in lister's own listings, newest first
router.get('/mine', requireAuth, async (req, res) => {
  const { rows } = await query('SELECT * FROM properties WHERE owner_id = $1 ORDER BY created_at DESC', [req.user.id])
  const images = await loadImages(rows.map((r) => r.id))
  // How many buyers got in touch about each listing
  const leads = await query('SELECT property_id, count(*)::int AS count FROM leads WHERE owner_id = $1 GROUP BY property_id', [req.user.id])
  const leadCount = new Map(leads.rows.map((r) => [r.property_id, r.count]))
  const properties = rows.map((r) => ({ ...toPublicProperty(r, images.get(r.id)), enquiries: leadCount.get(r.id) || 0 }))

  const count = (...statuses) => rows.filter((r) => statuses.includes(r.status)).length
  res.json({
    properties,
    stats: {
      total: rows.length,
      live: count('live'),
      inReview: count('in_review'),
      draft: count('draft'),
      rejected: count('rejected'),
      closed: count('sold', 'rented'),
      paused: count('paused'),
      views: rows.reduce((sum, r) => sum + r.views, 0),
      enquiries: leads.rows.reduce((sum, r) => sum + r.count, 0),
    },
  })
})

// What a search result card shows
export const toCard = (row, images = []) => {
  const p = toPublicProperty(row, images)
  return {
    id: p.id, title: p.title, listingFor: p.listingFor, category: p.category, subType: p.subType,
    location: p.location, city: p.city, priceDisplay: p.priceDisplay, priceAmount: p.priceAmount, priceDrop: p.priceDrop, featured: p.featured, verified: p.verified,
    priceNegotiable: p.priceNegotiable, bedrooms: p.bedrooms, bathrooms: p.bathrooms, furnishing: p.furnishing,
    superArea: p.superArea, builtUpArea: p.builtUpArea, areaUnit: p.areaUnit,
    constructionStatus: p.constructionStatus, postedBy: p.postedBy, hasRera: Boolean(p.reraId),
    publishedAt: p.publishedAt || p.createdAt, photoCount: images.length, coverImage: p.coverThumb,
  }
}

// GET /api/properties?type=buy&city=Noida&... — public search over live listings
router.get('/', async (req, res) => {
  const search = buildSearch(req.query)
  const [total, found] = await Promise.all([
    query(`SELECT count(*)::int AS count ${search.from}`, search.params),
    query(`SELECT p.* ${search.from} ORDER BY ${search.orderBy} ${search.limit}`, search.params),
  ])
  // Remembered for the search report; never holds up or breaks the search itself
  if (isCountedSearch(req)) logSearch(req.query, total.rows[0].count).catch((err) => console.error('Could not note a search:', err.message))
  const images = await loadImages(found.rows.map((r) => r.id))
  res.json({
    properties: found.rows.map((r) => toCard(r, images.get(r.id))),
    total: total.rows[0].count,
    page: search.page,
    pageSize: PAGE_SIZE,
  })
})

// What the public may see of a listing: no contact details, owner, moderation notes or view count
const PRIVATE_FIELDS = ['contactName', 'contactPhone', 'contactEmail', 'contactTime', 'ownerId', 'rejectionReason', 'views', 'expiresAt']

// GET /api/properties/compare?ids=a,b,c — up to 3 live listings in full, in the order asked, for the compare page
router.get('/compare', async (req, res) => {
  const ids = [...new Set(String(req.query.ids || '').split(','))].filter((id) => uuidSchema.safeParse(id).success).slice(0, 3)
  if (ids.length === 0) return res.json({ properties: [] })
  const { rows } = await query(
    `SELECT p.* FROM properties p JOIN users u ON u.id = p.owner_id
     WHERE p.id = ANY($1) AND p.status = 'live' AND u.status = 'active'`,
    [ids],
  )
  const images = await loadImages(rows.map((r) => r.id))
  const properties = ids.map((id) => rows.find((r) => r.id === id)).filter(Boolean).map((row) => {
    const p = toPublicProperty(row, images.get(row.id))
    for (const key of PRIVATE_FIELDS) delete p[key]
    return { ...p, photoCount: p.images.length, images: undefined }
  })
  res.json({ properties })
})

// GET /api/properties/saved?ids=a,b,c — the listings a visitor saved on their own device
// (before signing in), as cards in the order asked. Only live listings; at most 30.
router.get('/saved', async (req, res) => {
  const ids = [...new Set(String(req.query.ids || '').slice(0, 2000).split(','))].filter((id) => uuidSchema.safeParse(id).success).slice(0, 30)
  if (ids.length === 0) return res.json({ properties: [] })
  const { rows } = await query(
    `SELECT p.* FROM properties p JOIN users u ON u.id = p.owner_id
     WHERE p.id = ANY($1) AND p.status = 'live' AND u.status = 'active'`,
    [ids],
  )
  const images = await loadImages(rows.map((r) => r.id))
  res.json({ properties: ids.map((id) => rows.find((r) => r.id === id)).filter(Boolean).map((row) => toCard(row, images.get(row.id))) })
})

// GET /api/properties/cities — cities that have live listings, with how many
router.get('/cities', async (req, res) => {
  const { rows } = await query(
    `SELECT min(trim(p.city)) AS name, count(*)::int AS count
     FROM properties p JOIN users u ON u.id = p.owner_id
     WHERE p.status = 'live' AND u.status = 'active' AND trim(p.city) <> ''
     GROUP BY lower(trim(p.city)) ORDER BY count DESC, name LIMIT 100`,
  )
  res.json({ cities: rows })
})

// GET /api/properties/popular?type=buy — the localities with the most live listings of that kind,
// offered under the search box as one-click searches (F2.11)
router.get('/popular', async (req, res) => {
  const search = buildSearch({ type: typeof req.query.type === 'string' ? req.query.type : '' })
  const { rows } = await query(
    `SELECT min(trim(p.city)) AS city, min(trim(p.locality)) AS locality, count(*)::int AS count
     ${search.from} AND trim(coalesce(p.locality, '')) <> '' AND trim(coalesce(p.city, '')) <> ''
     GROUP BY lower(trim(p.city)), lower(trim(p.locality)) ORDER BY count DESC, locality LIMIT 8`,
    search.params,
  )
  res.set('Cache-Control', 'public, max-age=300')
  res.json({ popular: rows })
})

// GET /api/properties/experts — builders and consultants with live listings, for the home page
router.get('/experts', async (req, res) => {
  const { rows } = await query(
    `SELECT u.id, u.first_name, u.last_name, u.role, u.created_at, u.company_name, u.logo_url, count(*)::int AS listings,
            (SELECT round(avg(r.rating), 1)::float FROM lister_reviews r WHERE r.lister_id = u.id AND r.status = 'published') AS rating_average,
            (SELECT count(*)::int FROM lister_reviews r WHERE r.lister_id = u.id AND r.status = 'published') AS rating_count,
            array_remove(array_agg(DISTINCT p.city), NULL) AS cities, array_agg(DISTINCT p.category) AS categories
     FROM users u JOIN properties p ON p.owner_id = u.id AND p.status = 'live'
     WHERE u.status = 'active' AND u.role IN ('builder', 'consultant')
     GROUP BY u.id ORDER BY listings DESC, u.created_at LIMIT 12`,
  )
  res.json({
    experts: rows.map((r) => ({
      id: r.id, name: `${r.first_name} ${r.last_name}`, role: r.role, listings: r.listings, companyName: r.company_name, logo: r.logo_url,
      rating: { count: r.rating_count, average: r.rating_count ? r.rating_average : null },
      cities: r.cities.slice(0, 3), categories: r.categories, memberSince: r.created_at,
    })),
  })
})

// GET /api/properties/:id/similar — up to 3 live listings of the same kind, nearest in place and price
// Today's date in India, whatever time zone the server runs in
const TODAY_IST = "(now() AT TIME ZONE 'Asia/Kolkata')::date"
const istDay = (column) => `(${column} AT TIME ZONE 'Asia/Kolkata')::date`
const STATS_DAYS = 30

// GET /api/properties/:id/stats — the last 30 days of one listing, for its owner (or staff)
router.get('/:id/stats', requireAuth, async (req, res) => {
  const property = await findProperty(req.params.id)
  if (property.owner_id !== req.user.id && !STAFF_ROLES.includes(req.user.role)) {
    throw new ApiError(404, 'Property not found.', 'not_found')
  }
  const from = `${TODAY_IST} - ${STATS_DAYS - 1}`
  const { rows: days } = await query(
    `SELECT to_char(d.day, 'YYYY-MM-DD') AS date,
            COALESCE(v.views, 0)::int AS views,
            (SELECT count(*)::int FROM leads l WHERE l.property_id = $1 AND ${istDay('l.created_at')} = d.day) AS contacts
       FROM (SELECT generate_series(${from}, ${TODAY_IST}, interval '1 day')::date AS day) d
       LEFT JOIN property_daily_views v ON v.property_id = $1 AND v.day = d.day
      ORDER BY d.day`,
    [property.id],
  )
  const within = (column) => `count(*) FILTER (WHERE ${istDay(column)} >= ${from})::int`
  const { rows: [leads] } = await query(
    `SELECT ${within('created_at')} AS contacts, ${within('enquired_at')} AS enquiries,
            ${within('phone_viewed_at')} AS "phoneViews", ${within('whatsapp_at')} AS whatsapp
       FROM leads WHERE property_id = $1`,
    [property.id],
  )
  const { rows: [visits] } = await query(`SELECT ${within('created_at')} AS count FROM visits WHERE property_id = $1`, [property.id])
  const { rows: [saved] } = await query('SELECT count(*)::int AS count FROM shortlists WHERE property_id = $1', [property.id])
  const { rows: [since] } = await query(`SELECT to_char(min(day), 'YYYY-MM-DD') AS day FROM property_daily_views WHERE property_id = $1`, [property.id])

  res.json({
    stats: {
      period: STATS_DAYS,
      days,
      totals: {
        views: days.reduce((sum, d) => sum + d.views, 0),
        ...leads,
        visits: visits.count,
        shortlisted: saved.count, // buyers who have it saved right now
        allTimeViews: property.views,
      },
      // Daily counting began with this update; null until the first view is counted
      countedSince: since.day,
    },
  })
})

router.get('/:id/similar', async (req, res) => {
  const property = await findProperty(req.params.id)
  if (property.status !== 'live') return res.json({ properties: [] })
  const { rows } = await query(
    `SELECT p.* FROM properties p JOIN users u ON u.id = p.owner_id
     WHERE p.status = 'live' AND u.status = 'active' AND p.id <> $1 AND p.category = $2 AND p.listing_for = $3
     ORDER BY (lower(coalesce(p.city, '')) = lower(coalesce($4::text, ''))) DESC,
              (lower(coalesce(p.locality, '')) = lower(coalesce($5::text, ''))) DESC,
              abs(p.price_amount - $6), p.id
     LIMIT 3`,
    [property.id, property.category, property.listing_for, property.city, property.locality, property.price_amount],
  )
  const images = await loadImages(rows.map((r) => r.id))
  res.json({ properties: rows.map((r) => toCard(r, images.get(r.id))) })
})

// GET /api/properties/:id — owner and staff see any status and everything; the public sees
// live listings only, without the owner's phone number and email
router.get('/:id', optionalAuth, async (req, res) => {
  const property = await findProperty(req.params.id)
  const canSeeAll = req.user?.id === property.owner_id || STAFF_ROLES.includes(req.user?.role)
  const owner = (await query('SELECT status, first_name, last_name, role, created_at, company_name, logo_url FROM users WHERE id = $1', [property.owner_id])).rows[0]
  if (!canSeeAll) {
    if (property.status !== 'live' || owner.status !== 'active') {
      throw new ApiError(404, 'Property not found.', 'not_found')
    }
    if (isNewView(property.id, req.ip)) {
      await query('UPDATE properties SET views = views + 1 WHERE id = $1', [property.id])
      // The same view, counted against today's date for the owner's statistics
      await query(
        `INSERT INTO property_daily_views (property_id, day, views) VALUES ($1, ${TODAY_IST}, 1)
         ON CONFLICT (property_id, day) DO UPDATE SET views = property_daily_views.views + 1`,
        [property.id],
      )
    }
    // Remembered for the buyer's "Recently viewed" list; only the latest 30 are kept
    if (req.user) {
      await query(
        `INSERT INTO recent_views (user_id, property_id) VALUES ($1, $2)
         ON CONFLICT (user_id, property_id) DO UPDATE SET viewed_at = now()`,
        [req.user.id, property.id],
      )
      await query(
        `DELETE FROM recent_views WHERE user_id = $1 AND property_id NOT IN
           (SELECT property_id FROM recent_views WHERE user_id = $1 ORDER BY viewed_at DESC LIMIT 30)`,
        [req.user.id],
      )
    }
  }
  const images = await loadImages([property.id])
  const result = toPublicProperty(property, images.get(property.id))
  result.priceHistory = await priceHistoryOf(property)
  result.priceCheck = property.status === 'live' ? await priceCheckOf(property) : null
  // How many visitors said the property matched its photos and details (S6)
  result.visitFeedback = (await query(
    `SELECT count(*)::int AS count, count(*) FILTER (WHERE feedback_match = 'yes')::int AS yes,
            count(*) FILTER (WHERE feedback_match = 'partly')::int AS partly, count(*) FILTER (WHERE feedback_match = 'no')::int AS no
     FROM visits WHERE property_id = $1 AND feedback_at IS NOT NULL`,
    [property.id],
  )).rows[0]
  // The project this listing belongs to, once that project is live
  if (property.project_id) {
    const project = (await query(`SELECT id, name FROM projects WHERE id = $1 AND status = 'live'`, [property.project_id])).rows[0]
    result.project = project || null
  }
  result.lister = {
    // Businesses are shown by full name, private owners by first name only
    name: ['builder', 'consultant'].includes(owner.role) ? `${owner.first_name} ${owner.last_name}` : owner.first_name,
    role: owner.role,
    memberSince: owner.created_at,
    // Builders and consultants have a public profile page; private owners do not
    profileId: ['builder', 'consultant'].includes(owner.role) ? property.owner_id : null,
    companyName: ['builder', 'consultant'].includes(owner.role) ? owner.company_name : null,
    logo: ['builder', 'consultant'].includes(owner.role) ? owner.logo_url : null,
    rating: ['builder', 'consultant'].includes(owner.role) ? await listerRating(property.owner_id) : null,
  }
  if (!canSeeAll) {
    for (const key of ['contactName', 'contactPhone', 'contactEmail', 'contactTime', 'ownerId', 'rejectionReason', 'views']) delete result[key]
  }
  res.json({ property: result })
})

// PUT /api/properties/:id — replace the listing's details.
// A live or rejected listing goes back to "in review" because its content changed.
router.put('/:id', requireAuth, async (req, res) => {
  const property = await findOwnProperty(req)
  if (['sold', 'rented'].includes(property.status)) {
    throw new ApiError(409, 'A sold or rented listing cannot be edited.', 'listing_closed')
  }
  const data = createSchema.parse(req.body)
  const row = toRow(data)
  // A team member correcting someone else's listing does not send it back to review
  const byTeam = property.owner_id !== req.user.id
  if (byTeam) {
    row.status = property.status
  } else {
    row.status = data.saveAsDraft ? 'draft' : 'in_review'
    row.rejection_reason = null
  }
  // A sale price and a monthly rent cannot be compared, so the remembered price is forgotten
  if (row.listing_for !== property.listing_for) {
    row.shown_price = null
    row.previous_price = null
    row.price_dropped_at = null
  }

  const columns = Object.keys(row)
  const { rows } = await query(
    `UPDATE properties SET ${columns.map((c, i) => `${c} = $${i + 1}`).join(', ')}, updated_at = now()
     WHERE id = $${columns.length + 1} RETURNING *`,
    [...columns.map((c) => row[c]), property.id],
  )
  // ...and so is the list of earlier prices
  if (row.listing_for !== property.listing_for) await query('DELETE FROM property_price_history WHERE property_id = $1', [property.id])
  if (byTeam) {
    await query(
      `INSERT INTO admin_actions (admin_id, action, target_type, target_id, note) VALUES ($1, 'property.edit', 'property', $2, NULL)`,
      [req.user.id, property.id],
    )
    // The listing stayed live, so a lower price is announced straight away
    checkPriceDrop(property.id).catch((err) => console.error('Could not check for a price drop:', err.message))
  }
  const images = await loadImages([property.id])
  res.json({ property: toPublicProperty(rows[0], images.get(property.id)) })
})

// POST /api/properties/:id/status — the owner's own status changes
//   submit: draft -> in_review      mark_sold / mark_rented: live -> sold / rented
//   relist: sold / rented -> in_review
//   renew: expired -> live for another LISTING_DAYS days, without a new review
//   pause: live -> paused (hidden from buyers; leads, photos and views are kept)
//   resume: paused -> live, without a new review. The listing's days kept counting while it was
//           paused; if they ran out meanwhile, resuming starts a fresh period, like a renewal.
router.post('/:id/status', requireAuth, async (req, res) => {
  const property = await findOwnProperty(req)
  const { action } = z.object({ action: z.enum(['submit', 'mark_sold', 'mark_rented', 'relist', 'renew', 'pause', 'resume']) }).parse(req.body)

  const allowed = {
    submit: { from: ['draft'], to: 'in_review' },
    mark_sold: { from: ['live'], to: 'sold' },
    mark_rented: { from: ['live'], to: 'rented' },
    relist: { from: ['sold', 'rented', 'expired'], to: 'in_review' },
    renew: { from: ['expired'], to: 'live' },
    pause: { from: ['live'], to: 'paused' },
    resume: { from: ['paused'], to: 'live' },
  }[action]
  if (!allowed.from.includes(property.status)) {
    throw new ApiError(409, `This listing is "${property.status.replace('_', ' ')}", so that change is not possible.`, 'invalid_status_change')
  }

  const { rows } = await query(
    `UPDATE properties SET status = $1, updated_at = now(),
            published_at = CASE WHEN $3::boolean OR ($4::boolean AND published_at < now() - make_interval(days => $5::int)) THEN now() ELSE published_at END
     WHERE id = $2 RETURNING *`,
    [allowed.to, property.id, action === 'renew', action === 'resume', config.listingDays],
  )
  const images = await loadImages([property.id])
  res.json({ property: toPublicProperty(rows[0], images.get(property.id)) })
})

// DELETE /api/properties/:id — removes the listing and its photos
router.delete('/:id', requireAuth, async (req, res) => {
  const property = await findOwnProperty(req)
  await query('DELETE FROM properties WHERE id = $1', [property.id])
  await deletePropertyFolder(property.id)
  res.json({ message: 'Listing deleted.' })
})

/* ---------- Photos ---------- */

// Photos are part of what a moderator approves: changing them on a live listing sends it back to review
const checkPhotosEditable = (property) => {
  if (['sold', 'rented'].includes(property.status)) {
    throw new ApiError(409, 'A sold or rented listing cannot be edited.', 'listing_closed')
  }
}
// (not when a team member changes the photos of someone else's listing)
const reviewAgainIfLive = (db, property, user) =>
  property.owner_id !== user.id
    ? null
    : db.query(`UPDATE properties SET status = 'in_review', updated_at = now() WHERE id = $1 AND status = 'live'`, [property.id])

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.maxImageSizeMb * 1024 * 1024, files: 10 },
})

// Turns multer's errors into clear messages
export const uploadImages = (req, res, next) => {
  upload.array('images', 10)(req, res, (err) => {
    if (!err) return next()
    if (err.code === 'LIMIT_FILE_SIZE') return next(new ApiError(400, `Each photo must be ${config.maxImageSizeMb} MB or smaller.`, 'file_too_large'))
    if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') return next(new ApiError(400, 'You can upload up to 10 photos at a time.', 'too_many_files'))
    next(new ApiError(400, 'The upload could not be read. Please try again.', 'upload_failed'))
  })
}

// POST /api/properties/:id/images — multipart form: images (files), category (text)
router.post('/:id/images', requireAuth, uploadImages, async (req, res) => {
  const property = await findOwnProperty(req)
  checkPhotosEditable(property)
  const category = IMAGE_CATEGORIES.includes(req.body.category) ? req.body.category : 'other'
  const files = req.files || []
  if (files.length === 0) throw new ApiError(400, 'Please choose at least one photo.', 'no_files')

  const existing = await query('SELECT count(*)::int AS count, coalesce(max(sort_order), 0) AS last FROM property_images WHERE property_id = $1', [property.id])
  if (existing.rows[0].count + files.length > config.maxImagesPerProperty) {
    throw new ApiError(400, `A listing can have up to ${config.maxImagesPerProperty} photos.`, 'too_many_images')
  }

  const saved = []
  try {
    for (const file of files) {
      const image = await savePropertyImage(property.id, file.buffer)
      if (!image) throw new ApiError(400, 'Only JPG, PNG or WebP photos can be uploaded. One of the files is not a photo or is damaged.', 'invalid_image')
      saved.push(image)
    }
    const images = await withTransaction(async (client) => {
      const rows = []
      let order = existing.rows[0].last
      for (const image of saved) {
        order += 1
        const result = await client.query(
          `INSERT INTO property_images (property_id, category, url, thumb_url, sort_order) VALUES ($1, $2, $3, $4, $5)
           RETURNING id, category, url, thumb_url AS "thumbUrl"`,
          [property.id, category, image.url, image.thumbUrl, order],
        )
        rows.push(result.rows[0])
      }
      await reviewAgainIfLive(client, property, req.user)
      return rows
    })
    res.status(201).json({ images })
  } catch (err) {
    // Do not leave half-uploaded files behind
    await Promise.all(saved.flatMap((image) => [deleteFile(image.url), deleteFile(image.thumbUrl)]))
    throw err
  }
})

// DELETE /api/properties/:id/images/:imageId
router.delete('/:id/images/:imageId', requireAuth, async (req, res) => {
  const property = await findOwnProperty(req)
  checkPhotosEditable(property)
  if (!uuidSchema.safeParse(req.params.imageId).success) throw new ApiError(404, 'Photo not found.', 'not_found')
  const { rows } = await query('DELETE FROM property_images WHERE id = $1 AND property_id = $2 RETURNING url, thumb_url', [req.params.imageId, property.id])
  if (!rows[0]) throw new ApiError(404, 'Photo not found.', 'not_found')
  await reviewAgainIfLive({ query }, property, req.user)
  await Promise.all([deleteFile(rows[0].url), deleteFile(rows[0].thumb_url)])
  res.json({ message: 'Photo deleted.' })
})

export default router
