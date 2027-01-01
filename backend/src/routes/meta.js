// Lists the website needs on every page — public
import { Router } from 'express'
import { query } from '../db/pool.js'
import { rateLimit } from 'express-rate-limit'
import config from '../config.js'
import { lookupPincode } from '../services/pincode.js'

const router = Router()

// Numbers inside names sort as numbers: "Sector 18" before "Sector 100"
export const NATURAL_ORDER = `regexp_replace(lower(name), '\\d+', '', 'g'), coalesce(nullif(regexp_replace(name, '\\D', '', 'g'), ''), '0')::numeric, lower(name)`

// GET /api/meta/locations — active cities (launch cities first) with their localities
router.get('/locations', async (req, res) => {
  const [cities, localities] = await Promise.all([
    query('SELECT id, name, state, launch FROM cities WHERE active ORDER BY launch DESC, sort_order'),
    query(`SELECT city_id, name FROM localities ORDER BY ${NATURAL_ORDER}`),
  ])
  res.set('Cache-Control', 'public, max-age=60')
  res.json({
    cities: cities.rows.map((c) => ({
      name: c.name,
      state: c.state,
      launch: c.launch,
      localities: localities.rows.filter((l) => l.city_id === c.id).map((l) => l.name),
    })),
  })
})

// GET /api/meta/limits — the numbers the Help page quotes, as set in Admin → Settings
router.get('/limits', (req, res) => {
  res.set('Cache-Control', 'public, max-age=60')
  res.json({ days: config.listingDays, photos: config.maxImagesPerProperty })
})

// GET /api/meta/announcement — the message shown at the top of every page, or null when there is none
router.get('/announcement', async (req, res) => {
  const { rows } = await query(
    `SELECT message, link_url, link_label, tone, version FROM site_announcement
     WHERE active AND message <> '' AND (ends_at IS NULL OR ends_at > now())`,
  )
  const a = rows[0]
  // Not kept by browsers: a message switched on or off should show or go at the next page load
  res.set('Cache-Control', 'no-cache')
  res.json({ announcement: a ? { message: a.message, linkUrl: a.link_url, linkLabel: a.link_label, tone: a.tone, version: a.version } : null })
})

// An unknown PIN code is asked from an outside service, so one address may not ask too often
const pincodeLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => config.env === 'test',
  message: { error: { message: 'Too many PIN code lookups. Please type the city and state.', code: 'rate_limited' } },
})

// GET /api/meta/pincode/201301 — city, district and state for the post-property form
router.get('/pincode/:pincode', pincodeLimiter, async (req, res) => {
  res.json(await lookupPincode(String(req.params.pincode).trim()))
})

export default router
