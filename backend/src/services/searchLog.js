// Remembers what was searched on the search page and how much was found, for Admin → Search report.
import { query } from '../db/pool.js'
import { TYPES } from './propertySearch.js'

const BOT = /bot|crawl|spider|slurp|preview|monitor|curl|wget|python|headless/i
const KEEP_DAYS = 100
const clean = (value, max) => {
  const text = String(Array.isArray(value) ? value[0] : value ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
  return text || null
}

// Only a person's first page of results on the search page: not the home page rows, not "next page"
export const isCountedSearch = (req) =>
  req.query.from === 'search' && (!req.query.page || req.query.page === '1') && !BOT.test(req.get('user-agent') || '')

export const logSearch = async (input, results) => {
  const type = clean(input.type, 20)
  await query(
    `INSERT INTO search_log (type, city, locality, bedrooms, words, results) VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      type && Object.hasOwn(TYPES, type) ? type : null,
      clean(input.city, 60),
      // Several localities can be chosen at once; each search is filed under the first
      clean(String(input.locality ?? '').split(',')[0], 80),
      clean(String(input.bedrooms ?? '').split(',').filter((b) => /^[1-9]$/.test(b)).sort().join(','), 20),
      clean(input.q, 80)?.toLowerCase() || null,
      results,
    ],
  )
  // Now and then, forget searches older than about three months
  if (Math.random() < 0.01) await query(`DELETE FROM search_log WHERE created_at < now() - make_interval(days => $1)`, [KEEP_DAYS])
}
