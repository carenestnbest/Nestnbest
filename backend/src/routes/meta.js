// Lists the website needs on every page — public
import { Router } from 'express'
import { query } from '../db/pool.js'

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

export default router
