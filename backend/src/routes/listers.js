// Public profile pages of builders and consultants: /api/listers/:id
// Private owners have no profile page (their listings show a first name only).
import { PUBLIC_MIN, responseOf } from '../services/responseTime.js'
import { Router } from 'express'
import { z } from 'zod'
import { query } from '../db/pool.js'
import { ApiError } from '../middleware/errors.js'
import { buildSearch, PAGE_SIZE } from '../services/propertySearch.js'
import { loadImages, toCard } from './properties.js'
import { liveProjectsOf } from './projects.js'
import { ratingOf } from './reviews.js'

const router = Router()
const PROFILE_ROLES = ['builder', 'consultant']

// The person behind a profile page; null when there is none to show
export const findLister = async (id) => {
  if (!z.uuid().safeParse(id).success) return null
  const { rows } = await query(
    'SELECT id, first_name, last_name, role, created_at, email_verified, phone_verified, company_name, about, rera_number, logo_url FROM users WHERE id = $1 AND status = $2 AND role = ANY($3)',
    [id, 'active', PROFILE_ROLES],
  )
  return rows[0] || null
}

// GET /api/listers/:id?page= — name, a few facts, live listings (12 a page) and live projects
router.get('/:id', async (req, res) => {
  const lister = await findLister(req.params.id)
  if (!lister) throw new ApiError(404, 'This profile is not available.', 'not_found')

  const search = buildSearch({ owner: lister.id, sort: 'newest', page: typeof req.query.page === 'string' ? req.query.page : '1' })
  const [total, found, places] = await Promise.all([
    query(`SELECT count(*)::int AS count ${search.from}`, search.params),
    query(`SELECT p.* ${search.from} ORDER BY ${search.orderBy} ${search.limit}`, search.params),
    query(
      `SELECT array_remove(array_agg(DISTINCT p.city), NULL) AS cities, array_remove(array_agg(DISTINCT p.category), NULL) AS categories ${search.from}`,
      search.params,
    ),
  ])
  const images = await loadImages(found.rows.map((r) => r.id))

  const reply = await responseOf(lister.id)
  res.set('Cache-Control', 'public, max-age=60')
  res.json({
    lister: {
      id: lister.id,
      name: `${lister.first_name} ${lister.last_name}`,
      role: lister.role,
      memberSince: lister.created_at,
      // What the lister wrote about their business; none of it is checked by Nestnbest
      rating: await ratingOf(lister.id),
      // "within a day": how fast this lister usually deals with a new enquiry; null until there is enough to go by
      answers: reply.answered >= PUBLIC_MIN ? reply.words : null,
      companyName: lister.company_name, about: lister.about, reraNumber: lister.rera_number, logo: lister.logo_url,
      // The person confirmed an email address or a phone number with a one-time code
      verified: lister.email_verified || lister.phone_verified,
      cities: (places.rows[0].cities || []).slice(0, 6),
      categories: places.rows[0].categories || [],
    },
    properties: found.rows.map((r) => toCard(r, images.get(r.id))),
    total: total.rows[0].count,
    page: search.page,
    pageSize: PAGE_SIZE,
    projects: search.page === 1 ? await liveProjectsOf(lister.id) : [],
  })
})

export default router
