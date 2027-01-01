// Area pages — one page per city and per locality, e.g. /property-in/noida/sector-62.
// They use the same search as the search page, so the numbers always agree with "View all".
import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { z } from 'zod'
import config from '../config.js'
import { optionalAuth, requireAuth } from '../middleware/auth.js'
import { query } from '../db/pool.js'
import { ApiError } from '../middleware/errors.js'
import { buildSearch, localityPattern, TYPES } from '../services/propertySearch.js'
import { areaPricesOf } from '../services/priceTrends.js'
import { loadImages, toCard } from './properties.js'
import { NATURAL_ORDER } from './meta.js'

const router = Router()

// "Sector 62" -> "sector-62"
export const areaSlug = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
export const areaPath = (city, locality) => `/property-in/${areaSlug(city)}${locality ? `/${areaSlug(locality)}` : ''}`

const TYPE_IDS = Object.keys(TYPES)

// Narrower pages for what people type into Google (F14.1): "2 BHK for rent in Sector 62 Noida".
// Each has an address ending in /for/<slug>, e.g. /property-in/noida/sector-62/for/2-bhk-for-rent.
const BHK = ['1', '2', '3', '4']
export const AREA_KINDS = [
  { slug: 'homes-for-sale', label: 'Homes for Sale', words: 'flats, houses and villas for sale', search: { type: 'buy' } },
  { slug: 'homes-for-rent', label: 'Homes for Rent', words: 'flats and houses for rent', search: { type: 'rent' } },
  ...BHK.map((n) => ({ slug: `${n}-bhk-for-sale`, label: `${n} BHK for Sale`, words: `${n} BHK flats and houses for sale`, search: { type: 'buy', bedrooms: n } })),
  ...BHK.map((n) => ({ slug: `${n}-bhk-for-rent`, label: `${n} BHK for Rent`, words: `${n} BHK flats and houses for rent`, search: { type: 'rent', bedrooms: n } })),
  { slug: 'plots-for-sale', label: 'Plots for Sale', words: 'plots and land for sale', search: { type: 'land', for: 'sale' } },
  { slug: 'commercial-for-sale', label: 'Commercial Property for Sale', words: 'shops, offices and other commercial property for sale', search: { type: 'commercial', for: 'sale' } },
  { slug: 'commercial-for-rent', label: 'Commercial Property for Rent', words: 'shops, offices and other commercial property for rent', search: { type: 'commercial', for: 'rent' } },
  { slug: 'pg', label: 'PG and Co-living', words: 'PG and co-living rooms', search: { type: 'pg' } },
]
export const findAreaKind = (slug) => AREA_KINDS.find((k) => k.slug === slug) || null
export const areaKindPath = (city, locality, kind) => `${areaPath(city, locality)}/for/${kind.slug}`

// How many live listings of each kind an area has; only the kinds that have some
export const areaKindCounts = async ({ city, locality }) => {
  const where = { city: city.name, ...(locality ? { locality } : {}) }
  const counts = await Promise.all(AREA_KINDS.map(async (kind) => {
    const search = buildSearch({ ...where, ...kind.search })
    return { kind, count: (await query(`SELECT count(*)::int AS count ${search.from}`, search.params)).rows[0].count }
  }))
  return counts.filter((c) => c.count > 0).map(({ kind, count }) => ({ slug: kind.slug, label: kind.label, count, path: areaKindPath(city.name, locality, kind) }))
}

// The city and (optionally) locality an address stands for; null when there is no such place
export const findArea = async (citySlug, localitySlug) => {
  const cities = await query('SELECT id, name, state FROM cities WHERE active')
  const city = cities.rows.find((c) => areaSlug(c.name) === citySlug)
  if (!city) return null
  if (!localitySlug) return { city, locality: null }
  const localities = await query('SELECT name FROM localities WHERE city_id = $1', [city.id])
  const locality = localities.rows.find((l) => areaSlug(l.name) === localitySlug)
  return locality ? { city, locality: locality.name } : null
}

// How many live listings each locality of a city has
const localityCounts = async (city, filters = {}) => {
  const names = await query(`SELECT name FROM localities WHERE city_id = $1 ORDER BY ${NATURAL_ORDER}`, [city.id])
  if (names.rows.length === 0) return []
  const search = buildSearch({ city: city.name, ...filters })
  const n = search.params.length
  const { rows } = await query(
    `SELECT a.name, (SELECT count(*)::int ${search.from} AND concat_ws(' ', p.locality, p.neighbourhood, p.city) ~* a.pattern) AS count
     FROM unnest($${n + 1}::text[], $${n + 2}::text[]) WITH ORDINALITY AS a(name, pattern, position) ORDER BY a.position`,
    [...search.params, names.rows.map((l) => l.name), names.rows.map((l) => localityPattern(l.name))],
  )
  return rows.map((r) => ({ name: r.name, count: r.count, path: areaPath(city.name, r.name) }))
}

// Numbers for one area, used by the page and by the title Google shows
export const areaSummary = async ({ city, locality }) => {
  const where = { city: city.name, ...(locality ? { locality } : {}) }
  const counts = {}
  await Promise.all(
    TYPE_IDS.map(async (type) => {
      const search = buildSearch({ ...where, type })
      counts[type] = (await query(`SELECT count(*)::int AS count ${search.from}`, search.params)).rows[0].count
    }),
  )
  const all = buildSearch(where)
  const total = (await query(`SELECT count(*)::int AS count ${all.from}`, all.params)).rows[0].count
  return { where, counts, total, all }
}

// For the sitemap: the address of every city and locality page that has live listings
export const areaPathsWithListings = async () => {
  const cities = await query('SELECT id, name, state FROM cities WHERE active ORDER BY sort_order')
  const paths = []
  for (const city of cities.rows) {
    const { total } = await areaSummary({ city, locality: null })
    if (total === 0) continue
    paths.push(areaPath(city.name))
    ;(await localityCounts(city)).filter((l) => l.count > 0).forEach((l) => paths.push(l.path))
    // The narrower pages (2 BHK for rent, plots for sale, ...) that have at least one listing
    for (const kind of AREA_KINDS) {
      const search = buildSearch({ city: city.name, ...kind.search })
      const inCity = (await query(`SELECT count(*)::int AS count ${search.from}`, search.params)).rows[0].count
      if (inCity === 0) continue
      paths.push(areaKindPath(city.name, null, kind))
      ;(await localityCounts(city, kind.search)).filter((l) => l.count > 0).forEach((l) => paths.push(areaKindPath(city.name, l.name, kind)))
    }
  }
  return paths
}

// GET /api/areas — launch cities with the localities that have something to show (for the home page)
router.get('/', async (req, res) => {
  const cities = await query('SELECT id, name, state FROM cities WHERE active AND launch ORDER BY sort_order')
  const result = []
  for (const city of cities.rows) {
    const localities = (await localityCounts(city)).filter((l) => l.count > 0).sort((a, b) => b.count - a.count).slice(0, 12)
    result.push({ name: city.name, path: areaPath(city.name), localities })
  }
  res.set('Cache-Control', 'public, max-age=300')
  res.json({ cities: result })
})

/* ---------- What people say about living in a locality ---------- */

const REVIEW_PAGE = 10
const STAFF = ['admin', 'moderator', 'support']
// "Meena K." — enough to look real, not enough to find the person
const authorName = (r) => `${r.first_name} ${r.last_name ? `${r.last_name[0]}.` : ''}`.trim()

// Average and count of the published reviews of one locality
export const areaRatingOf = async (city, locality) => {
  const { rows } = await query(
    `SELECT count(*)::int AS count, round(avg(rating), 1)::float AS average FROM area_reviews
     WHERE lower(city) = lower($1) AND lower(locality) = lower($2) AND status = 'published'`,
    [city, locality],
  )
  return { count: rows[0].count, average: rows[0].count ? rows[0].average : null }
}

const localityOr404 = async (req) => {
  const area = await findArea(String(req.params.city).slice(0, 80), String(req.params.locality).slice(0, 80))
  if (!area) throw new ApiError(404, 'We do not have a page for this place.', 'not_found')
  return { city: area.city.name, locality: area.locality }
}

const reviewLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false, skip: () => config.env === 'test',
  message: { error: { message: 'Too many reviews. Please try again in an hour.', code: 'rate_limited' } },
})
const words = (label) => z.string().trim().max(1000, `Please keep "${label}" within 1,000 letters`).default('')
const areaReviewSchema = z.object({
  rating: z.number({ error: 'Please choose 1 to 5 stars' }).int().min(1, 'Please choose 1 to 5 stars').max(5),
  connection: z.enum(['live', 'lived', 'work', 'visit'], { message: 'Please say how you know this place' }),
  good: words('What is good'),
  bad: words('What could be better'),
}).superRefine((data, ctx) => {
  if (data.good.length + data.bad.length < 20) ctx.addIssue({ code: 'custom', path: ['good'], message: 'Please write a few words (at least 20 letters) about the place' })
})

// GET /api/areas/noida/sector-62/reviews?page= — published reviews, the rating, and the visitor's own review
router.get('/:city/:locality/reviews', optionalAuth, async (req, res) => {
  const { city, locality } = await localityOr404(req)
  const page = /^[1-9]\d{0,3}$/.test(req.query.page || '') ? Number(req.query.page) : 1
  const { rows } = await query(
    `SELECT r.id, r.rating, r.connection, r.good, r.bad, r.created_at, u.first_name, u.last_name
     FROM area_reviews r JOIN users u ON u.id = r.author_id
     WHERE lower(r.city) = lower($1) AND lower(r.locality) = lower($2) AND r.status = 'published'
     ORDER BY r.created_at DESC, r.id LIMIT ${REVIEW_PAGE} OFFSET ${(page - 1) * REVIEW_PAGE}`,
    [city, locality],
  )
  let mine = null
  if (req.user) {
    const own = await query(
      'SELECT rating, connection, good, bad, status FROM area_reviews WHERE author_id = $1 AND lower(city) = lower($2) AND lower(locality) = lower($3)',
      [req.user.id, city, locality],
    )
    mine = own.rows[0] ? { ...own.rows[0], good: own.rows[0].good || '', bad: own.rows[0].bad || '' } : null
  }
  res.set('Cache-Control', 'no-store')
  res.json({
    rating: await areaRatingOf(city, locality),
    reviews: rows.map((r) => ({ id: r.id, rating: r.rating, connection: r.connection, good: r.good || '', bad: r.bad || '', at: r.created_at, author: authorName(r) })),
    page, pageSize: REVIEW_PAGE,
    mine,
    // 'ok', or why this visitor cannot write one
    canWrite: !req.user ? 'sign_in' : STAFF.includes(req.user.role) ? 'staff' : mine?.status === 'hidden' ? 'hidden' : 'ok',
  })
})

// POST /api/areas/noida/sector-62/reviews  { rating, connection, good, bad } — write a review, or replace my earlier one
router.post('/:city/:locality/reviews', requireAuth, reviewLimiter, async (req, res) => {
  const { city, locality } = await localityOr404(req)
  if (STAFF.includes(req.user.role)) throw new ApiError(403, 'Staff accounts cannot write reviews.', 'staff')
  const data = areaReviewSchema.parse(req.body)
  const before = await query('SELECT id, status FROM area_reviews WHERE author_id = $1 AND lower(city) = lower($2) AND lower(locality) = lower($3)', [req.user.id, city, locality])
  if (before.rows[0]?.status === 'hidden') throw new ApiError(403, 'Your review of this place was removed by our team.', 'review_hidden')
  if (before.rows[0]) {
    await query('UPDATE area_reviews SET rating = $1, connection = $2, good = $3, bad = $4, updated_at = now() WHERE id = $5', [data.rating, data.connection, data.good || null, data.bad || null, before.rows[0].id])
  } else {
    await query('INSERT INTO area_reviews (city, locality, author_id, rating, connection, good, bad) VALUES ($1, $2, $3, $4, $5, $6, $7)', [city, locality, req.user.id, data.rating, data.connection, data.good || null, data.bad || null])
  }
  res.status(before.rows[0] ? 200 : 201).json({ rating: await areaRatingOf(city, locality) })
})

// DELETE /api/areas/noida/sector-62/reviews — take back my own review
router.delete('/:city/:locality/reviews', requireAuth, async (req, res) => {
  const { city, locality } = await localityOr404(req)
  await query("DELETE FROM area_reviews WHERE author_id = $1 AND lower(city) = lower($2) AND lower(locality) = lower($3) AND status = 'published'", [req.user.id, city, locality])
  res.json({ rating: await areaRatingOf(city, locality) })
})

// GET /api/areas/noida  and  /api/areas/noida/sector-62, each optionally with ?kind=2-bhk-for-rent
router.get(['/:city', '/:city/:locality'], async (req, res) => {
  const area = await findArea(String(req.params.city).slice(0, 80), req.params.locality ? String(req.params.locality).slice(0, 80) : null)
  if (!area) throw new ApiError(404, 'We do not have a page for this place.', 'not_found')
  const { city, locality } = area
  const kind = req.query.kind === undefined ? null : findAreaKind(String(req.query.kind))
  if (req.query.kind !== undefined && !kind) throw new ApiError(404, 'We do not have a page for this.', 'not_found')
  const summary = await areaSummary(area)
  const { counts } = summary
  // On a narrower page the listings, the total and the "see all" link are for that kind only
  const where = kind ? { ...summary.where, ...kind.search } : summary.where
  const all = kind ? buildSearch(where) : summary.all
  const total = kind ? (await query(`SELECT count(*)::int AS count ${all.from}`, all.params)).rows[0].count : summary.total

  const found = await query(`SELECT p.* ${all.from} ORDER BY ${all.orderBy} LIMIT 9`, all.params)
  const images = await loadImages(found.rows.map((r) => r.id))
  const localities = await localityCounts(city, kind ? kind.search : {})
  const kinds = await areaKindCounts(area)

  res.set('Cache-Control', 'public, max-age=60')
  res.json({
    area: {
      city: city.name,
      state: city.state,
      locality,
      name: locality ? `${locality}, ${city.name}` : city.name,
      path: areaPath(city.name, locality),
      cityPath: areaPath(city.name),
      // What homes are asking here; null until there are enough listings. Not on the narrower pages.
      prices: kind ? null : await areaPricesOf({ city: city.name, locality }),
      // What people say about living here; only a locality has reviews
      rating: locality ? await areaRatingOf(city.name, locality) : null,
      // Set on a narrower page: what it is about, and the address of the whole-area page
      kind: kind ? { slug: kind.slug, label: kind.label, words: kind.words, path: areaKindPath(city.name, locality, kind), cityKindPath: areaKindPath(city.name, null, kind) } : null,
      // The narrower pages of this area that have listings, for links
      kinds,
      // What to put in the search page's address to see everything here
      search: new URLSearchParams(where).toString(),
      total,
      counts,
      properties: found.rows.map((r) => toCard(r, images.get(r.id))),
      // On a city page: every locality. On a locality page: the others that have listings.
      localities: (locality || kind ? localities.filter((l) => l.name !== locality && l.count > 0) : localities)
        .map((l) => (kind ? { ...l, path: areaKindPath(city.name, l.name, kind) } : l)),
    },
  })
})

export default router
