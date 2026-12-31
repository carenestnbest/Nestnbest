// Finds listings that look like the same property posted twice (F4.12, F12.7).
// "The same" here means: same purpose and kind, same city and locality, same number of bedrooms,
// and a price within 5%. It is a hint for a person to look at, never a reason to block by itself.
import { query } from '../db/pool.js'

const CLOSE = 0.05

// fields: { listingFor, category, city, locality, bedrooms, priceAmount }
// options: { excludeId, ownerId } — ownerId limits the search to that person's own listings
export const similarListings = async (fields, { excludeId = null, ownerId = null } = {}) => {
  const city = String(fields.city || '').trim()
  const locality = String(fields.locality || '').trim()
  const price = Number(fields.priceAmount)
  // Without a locality or a price two listings cannot be told apart well enough to warn anyone
  if (!city || !locality || !(price > 0)) return []
  const { rows } = await query(
    `SELECT p.id, p.title, p.status, p.owner_id, p.category, p.locality, p.city
     FROM properties p JOIN users u ON u.id = p.owner_id
     WHERE p.id IS DISTINCT FROM $1 AND p.status IN ('live', 'in_review') AND u.status = 'active'
       AND ($2::uuid IS NULL OR p.owner_id = $2)
       AND p.listing_for = $3 AND p.category = $4
       AND lower(trim(p.city)) = lower($5) AND lower(trim(coalesce(p.locality, ''))) = lower($6)
       AND coalesce(nullif(trim(p.bedrooms), ''), '-') = coalesce(nullif(trim($7), ''), '-')
       AND p.price_amount BETWEEN $8::numeric * ${1 - CLOSE} AND $8::numeric * ${1 + CLOSE}
     ORDER BY abs(p.price_amount - $8::numeric), p.created_at LIMIT 3`,
    [excludeId, ownerId, fields.listingFor, fields.category, city, locality, String(fields.bedrooms ?? ''), price],
  )
  return rows
}
