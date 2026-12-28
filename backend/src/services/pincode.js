// Finds the city, district and state of an Indian PIN code.
// Known PIN codes come from our own table; a new one is asked from India Post's public
// service once and then remembered, so the form keeps working if that service is slow or down.
import { query } from '../db/pool.js'
import { ApiError } from '../middleware/errors.js'

const INDIA_POST = 'https://api.postalpincode.in/pincode/'

// Replaced in tests so they never call the real service
let fetcher = (url, options) => fetch(url, options)
export const setPincodeFetcher = (fn) => { fetcher = fn }

const toResult = (row) => ({ pincode: row.pincode, city: row.city, district: row.district, state: row.state, localities: row.localities })

const clean = (text) => String(text || '').trim().replace(/\s+/g, ' ')

// India Post knows districts, not cities. The district is the city for most places (Ghaziabad,
// Gurgaon, Mumbai...). Where it is not, the city is left empty for the owner to type.
const cityOf = (district, state) => {
  if (/^delhi$/i.test(state)) return 'Delhi'
  if (/gautam bud+ha? nagar/i.test(district)) return ''
  return district
}

const askIndiaPost = async (pincode) => {
  let body
  try {
    const res = await fetcher(INDIA_POST + pincode, { signal: AbortSignal.timeout(5000) })
    if (!res.ok) throw new Error(`status ${res.status}`)
    body = await res.json()
  } catch {
    throw new ApiError(503, 'The PIN code could not be looked up right now. Please type the city and state.', 'lookup_unavailable')
  }
  const offices = Array.isArray(body) && Array.isArray(body[0]?.PostOffice) ? body[0].PostOffice : []
  if (offices.length === 0) return null
  const district = clean(offices[0].District)
  const state = clean(offices[0].State)
  const localities = [...new Set(offices.map((o) => clean(o.Name).replace(/ (S\.?O|B\.?O|H\.?O|G\.?P\.?O)\.?$/i, '')).filter(Boolean))].slice(0, 30)
  return { pincode, city: cityOf(district, state), district, state, localities }
}

export const lookupPincode = async (pincode) => {
  if (!/^[1-9][0-9]{5}$/.test(pincode)) throw new ApiError(400, 'Enter a 6-digit PIN code.', 'invalid_pincode')
  const known = await query('SELECT pincode, city, district, state, localities FROM pincodes WHERE pincode = $1', [pincode])
  if (known.rows[0]) return toResult(known.rows[0])

  const found = await askIndiaPost(pincode)
  if (!found) throw new ApiError(404, 'We do not know this PIN code. Please check it, or type the city and state.', 'pincode_not_found')
  await query(
    `INSERT INTO pincodes (pincode, city, district, state, localities) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (pincode) DO NOTHING`,
    [found.pincode, found.city, found.district, found.state, found.localities],
  )
  return found
}
