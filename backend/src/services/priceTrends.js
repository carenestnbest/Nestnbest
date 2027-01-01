// "Prices in Sector 62": what homes are asking in a city or locality, from the live listings on
// this site. Like the fair price meter, it says nothing until there are enough listings to go by.
import { query } from '../db/pool.js'
import { buildSearch } from './propertySearch.js'

// A number is shown only when at least this many listings stand behind it
export const PRICE_MIN_SAMPLE = 3
const MONTHS = 6

// null when there is nothing fair to say about this place yet
export const areaPricesOf = async ({ city, locality }) => {
  const where = { city, ...(locality ? { locality } : {}) }
  const sale = buildSearch({ ...where, type: 'buy' })
  const rent = buildSearch({ ...where, type: 'rent' })
  const month = `to_char(coalesce(p.published_at, p.created_at) AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM')`
  const [now, byMonth, rents] = await Promise.all([
    // Homes for sale: the middle asking price for one sq.ft
    query(`SELECT count(*)::int AS sample, percentile_cont(0.5) WITHIN GROUP (ORDER BY p.price_amount / p.area_sqft) AS median ${sale.from} AND p.area_sqft > 0 AND p.price_amount > 0`, sale.params),
    // The same, for the homes that were listed in each of the last six months
    query(
      `SELECT ${month} AS month, count(*)::int AS sample, percentile_cont(0.5) WITHIN GROUP (ORDER BY p.price_amount / p.area_sqft) AS median
       ${sale.from} AND p.area_sqft > 0 AND p.price_amount > 0
         AND coalesce(p.published_at, p.created_at) > date_trunc('month', now() AT TIME ZONE 'Asia/Kolkata') - interval '${MONTHS - 1} months'
       GROUP BY 1 HAVING count(*) >= ${PRICE_MIN_SAMPLE} ORDER BY 1`,
      sale.params,
    ),
    // Homes for rent: the middle monthly rent, for each number of bedrooms
    query(
      `SELECT p.bedrooms, count(*)::int AS sample, percentile_cont(0.5) WITHIN GROUP (ORDER BY p.price_amount) AS median
       ${rent.from} AND p.price_amount > 0 AND p.bedrooms ~ '^[1-5]$'
       GROUP BY p.bedrooms HAVING count(*) >= ${PRICE_MIN_SAMPLE} ORDER BY p.bedrooms`,
      rent.params,
    ),
  ])
  const saleNow = now.rows[0].sample >= PRICE_MIN_SAMPLE ? { perSqft: Math.round(Number(now.rows[0].median)), sample: now.rows[0].sample } : null
  const months = byMonth.rows.map((r) => ({ month: r.month, perSqft: Math.round(Number(r.median)), sample: r.sample }))
  const rent_ = rents.rows.map((r) => ({ bedrooms: Number(r.bedrooms), rent: Math.round(Number(r.median)), sample: r.sample }))
  if (!saleNow && rent_.length === 0) return null

  // "Up 6%" only when there are two months, some time apart, to compare
  let change = null
  if (months.length >= 2) {
    const [first, last] = [months[0], months[months.length - 1]]
    change = { percent: Math.round(((last.perSqft - first.perSqft) / first.perSqft) * 100), from: first.month, to: last.month }
  }
  return { sale: saleNow, months: months.length >= 2 ? months : [], change, rent: rent_, minSample: PRICE_MIN_SAMPLE }
}
