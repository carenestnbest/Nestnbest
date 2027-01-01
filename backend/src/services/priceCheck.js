// The fair price meter (S4): is this listing priced below, in line with, or above similar listings?
//
// It compares the price per sq.ft with the middle (median) price per sq.ft of other live listings
// of the same kind and purpose in the same locality, or in the whole city when the locality has too
// few. It uses only listings on this site, so it says nothing until there are enough to compare
// with: a guess from two or three listings would mislead buyers.
import { query } from '../db/pool.js'

export const MIN_SAMPLE = 5
// Within this share of the median counts as "in line"
const BAND = 0.1

const medianOf = async (property, byLocality) => {
  const { rows } = await query(
    `SELECT count(*)::int AS sample, percentile_cont(0.5) WITHIN GROUP (ORDER BY p.price_amount / p.area_sqft) AS median
     FROM properties p JOIN users u ON u.id = p.owner_id
     WHERE p.status = 'live' AND u.status = 'active' AND p.id <> $1
       AND p.listing_for = $2 AND p.category = $3 AND p.area_sqft > 0 AND p.price_amount > 0
       AND lower(trim(p.city)) = lower(trim($4))
       ${byLocality ? `AND lower(trim(coalesce(p.locality, ''))) = lower(trim($5))` : ''}`,
    byLocality ? [property.id, property.listing_for, property.category, property.city, property.locality] : [property.id, property.listing_for, property.category, property.city],
  )
  return { sample: rows[0].sample, median: rows[0].median === null ? null : Number(rows[0].median) }
}

// null when there is nothing fair to say
export const priceCheckOf = async (property) => {
  const area = Number(property.area_sqft)
  const price = Number(property.price_amount)
  if (!(area > 0) || !(price > 0) || !property.city) return null
  const perSqft = price / area

  let place = property.locality
  let found = property.locality ? await medianOf(property, true) : { sample: 0, median: null }
  if (found.sample < MIN_SAMPLE) {
    place = property.city
    found = await medianOf(property, false)
  }
  if (found.sample < MIN_SAMPLE || !found.median) return null

  const difference = (perSqft - found.median) / found.median
  return {
    position: difference < -BAND ? 'below' : difference > BAND ? 'above' : 'inline',
    // -12 means 12% cheaper per sq.ft than the middle of the similar listings
    percent: Math.round(difference * 100),
    perSqft: Math.round(perSqft),
    typicalPerSqft: Math.round(found.median),
    sample: found.sample,
    place,
  }
}
