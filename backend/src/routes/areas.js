// Area pages — one page per city and per locality, e.g. /property-in/noida/sector-62.
// They use the same search as the search page, so the numbers always agree with "View all".
import { Router } from 'express'
import { query } from '../db/pool.js'
import { ApiError } from '../middleware/errors.js'
import { buildSearch, localityPattern, TYPES } from '../services/propertySearch.js'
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
