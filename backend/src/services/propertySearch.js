// Turns the search page's address, e.g. ?type=buy&city=Noida&bedrooms=2,3&price=0-5000000,
// into SQL. Values nobody could choose on the page are ignored, so an old or mistyped link
// still opens. Every value goes to the database as a parameter, never inside the SQL text.

export const PAGE_SIZE = 12

export const TYPES = {
  buy: `p.category = 'residential' AND p.listing_for = 'sale'`,
  rent: `p.category = 'residential' AND p.listing_for = 'rent'`,
  pg: `p.category = 'pg'`,
  commercial: `p.category = 'commercial'`,
  industrial: `p.category = 'industrial'`,
  // Plots posted under residential, commercial or industrial belong here too
  land: `(p.category = 'land' OR p.sub_type IN ('Residential Plots', 'Commercial Plots', 'Industrial Plots', 'Industrial Land'))`,
}

const FEATURED_FIRST = 'coalesce(p.featured_until > now(), false) DESC'
const SORTS = {
  newest: 'coalesce(p.published_at, p.created_at) DESC',
  price_asc: 'p.price_amount ASC',
  price_desc: 'p.price_amount DESC',
  area_asc: 'p.area_sqft ASC NULLS LAST',
  area_desc: 'p.area_sqft DESC NULLS LAST',
  popular: 'p.views DESC',
}

// The post form offers some amenities under two names
const AMENITY_NAMES = {
  Gym: ['Gym', 'Gym/Fitness Center'],
  Lift: ['Lift/Elevator'],
  'Park/Garden': ['Park/Garden'],
  Security: ['24/7 Security'],
}

// Different names people use for the same place
const CITY_NAMES = {
  'greater noida': ['greater noida', 'gr noida', 'gr. noida', 'greater noida west', 'noida extension'],
  gurgaon: ['gurgaon', 'gurugram'],
  gurugram: ['gurgaon', 'gurugram'],
}
const NOIDA_EXTENSION = /noida\s+ext(ensio?n)?\b\.?|g(reate)?r\.?\s+noida\s+west/i
const NOIDA_EXTENSION_NAMES = ['%noida ext%', '%greater noida west%', '%gr noida west%', '%gr. noida west%']

// A locality is matched as whole words, so "Sector 6" does not also find "Sector 62"
export const localityPattern = (name) => {
  if (NOIDA_EXTENSION.test(name)) return 'noida ext|greater noida west|gr\\.? noida west'
  const text = name.trim().replace(/\s+/g, ' ')
  const safe = text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+')
  return `${/^\w/.test(text) ? '\\m' : ''}${safe}${/\w$/.test(text) ? '\\M' : ''}`
}

const TEXT = `concat_ws(' ', p.title, p.sub_type, p.locality, p.neighbourhood, p.city, p.district,
  p.pincode, p.project_name, p.society_name, p.builder_name)`

// '3', '10+' and '5th Floor' as numbers
const numberIn = (sql) => `nullif(left(regexp_replace(coalesce(${sql}, ''), '\\D', '', 'g'), 4), '')::int`

const likeSafe = (text) => text.replace(/[\\%_]/g, '\\$&')

const listOf = (value) => {
  const text = Array.isArray(value) ? value.join(',') : typeof value === 'string' ? value : ''
  return [...new Set(text.slice(0, 1000).split(',').map((v) => v.trim()).filter(Boolean))].slice(0, 30)
}

// '500000-1000000' or '1000000-' (no upper limit)
const rangesOf = (value) =>
  listOf(value)
    .map((r) => /^(\d{1,12})-(\d{1,12})?$/.exec(r))
    .filter(Boolean)
    .map((m) => ({ min: Number(m[1]), max: m[2] === undefined ? null : Number(m[2]) }))

export const buildSearch = (input) => {
  const params = []
  const add = (value) => `$${params.push(value)}`
  // Only live listings of accounts that are not suspended are public
  const where = [`p.status = 'live'`, `u.status = 'active'`]

  if (Object.hasOwn(TYPES, input.type)) where.push(TYPES[input.type])
  if (['sale', 'rent'].includes(input.for)) where.push(`p.listing_for = ${add(input.for)}`)

  // Simple "is one of" filters
  const oneOf = (name, sql) => {
    const values = listOf(input[name])
    if (values.length) where.push(`${sql} = ANY(${add(values)})`)
  }
  oneOf('category', 'p.sub_type')
  oneOf('status', 'p.construction_status')
  oneOf('saleType', 'p.sale_type')
  oneOf('postedBy', 'p.posted_by')
  oneOf('possession', 'p.possession')
  oneOf('furnishing', 'p.furnishing')
  oneOf('facing', 'p.facing')
  oneOf('water', `p.details->>'waterConnection'`)

  // Number filters where the last choice means "or more", e.g. 5+
  const count = (name, sql) => {
    const values = listOf(input[name]).filter((v) => /^\d{1,2}\+?$/.test(v))
    if (!values.length) return
    const exact = values.filter((v) => !v.endsWith('+')).map(Number)
    const atLeast = values.filter((v) => v.endsWith('+')).map((v) => parseInt(v, 10))
    const parts = []
    if (exact.length) parts.push(`${sql} = ANY(${add(exact)}::int[])`)
    if (atLeast.length) parts.push(`${sql} >= ${add(Math.min(...atLeast))}`)
    where.push(`(${parts.join(' OR ')})`)
  }
  count('bedrooms', numberIn('p.bedrooms'))
  count('bathrooms', numberIn('p.bathrooms'))
  count('parking', numberIn(`p.details->>'numberOfParking'`))
  count('floor', `CASE WHEN p.floor_number ILIKE 'ground%' THEN 0 ELSE ${numberIn('p.floor_number')} END`)

  const range = (name, sql) => {
    const ranges = rangesOf(input[name])
    if (!ranges.length) return
    where.push(`(${ranges
      .map((r) => `(${sql} >= ${add(r.min)}${r.max === null ? '' : ` AND ${sql} <= ${add(r.max)}`})`)
      .join(' OR ')})`)
  }
  range('price', 'p.price_amount')
  range('area', 'p.area_sqft')

  /* Rent filters (F2.4). The lister gives these on the post form; they are kept in "details".
     A listing that does not say (most older ones) is not hidden: only a stated mismatch is. */
  // Who the home is offered to: Family, Bachelors, Company
  const tenants = listOf(input.tenant).filter((t) => ['Family', 'Bachelors', 'Company'].includes(t))
  if (tenants.length) {
    where.push(`(jsonb_typeof(p.details->'preferredTenants') IS DISTINCT FROM 'array' OR jsonb_array_length(p.details->'preferredTenants') = 0 OR p.details->'preferredTenants' ?| ${add(tenants)}::text[])`)
  }
  // Free to move in within so many days from today (0 = now)
  if (/^\d{1,3}$/.test(input.availableBy || '')) {
    // Dates are kept as YYYY-MM-DD, so comparing them as text is safe even if one is not a real date
    where.push(`(coalesce(p.details->>'availableFrom', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' OR p.details->>'availableFrom' <= to_char((now() AT TIME ZONE 'Asia/Kolkata')::date + ${add(Number(input.availableBy))}::int, 'YYYY-MM-DD'))`)
  }
  // The shortest stay the lister accepts is no longer than so many months
  if (/^\d{1,3}$/.test(input.lease || '')) {
    where.push(`(CASE WHEN coalesce(p.details->>'minimumLease', '') ~ '^[0-9]{1,3}$' THEN (p.details->>'minimumLease')::int ELSE 0 END) <= ${add(Number(input.lease))}`)
  }
  // Security deposit up to an amount. Here the amount must be known: a deposit written as
  // "2 months" or left empty is not counted as small.
  if (/^\d{4,9}$/.test(input.deposit || '')) {
    const rupees = `nullif(left(regexp_replace(coalesce(p.security_deposit, ''), '[^0-9]', '', 'g'), 9), '')::bigint`
    where.push(`(${rupees} >= 1000 AND ${rupees} <= ${add(Number(input.deposit))})`)
  }

  // Every chosen amenity must be there
  listOf(input.amenities).forEach((a) => where.push(`p.amenities && ${add(AMENITY_NAMES[a] || [a])}::text[]`))
  const parkingTypes = listOf(input.parkingType)
  if (parkingTypes.length) where.push(`p.details->'parkingType' ?| ${add(parkingTypes)}::text[]`)

  const cities = listOf(input.city).map((c) => c.toLowerCase())
  if (cities.length) {
    where.push(`lower(trim(p.city)) = ANY(${add(cities.flatMap((c) => CITY_NAMES[c] || [c]))})`)
  }
  const localities = listOf(input.locality)
  if (localities.length) {
    where.push(`concat_ws(' ', p.locality, p.neighbourhood, p.city) ~* ANY(${add(localities.map(localityPattern))})`)
  }

  // Free text: every word must appear somewhere in the title or address
  let text = typeof input.q === 'string' ? input.q.slice(0, 100) : ''
  if (NOIDA_EXTENSION.test(text)) {
    where.push(`${TEXT} ILIKE ANY(${add(NOIDA_EXTENSION_NAMES)})`)
    text = text.replace(NOIDA_EXTENSION, ' ')
  }
  text.split(/[\s,]+/).filter(Boolean).slice(0, 8).forEach((word) => {
    // "6" must not find "Sector 62"
    if (/^\d+$/.test(word)) where.push(`${TEXT} ~ ${add(`\\m${word}\\M`)}`)
    else where.push(`${TEXT} ILIKE ${add(`%${likeSafe(word)}%`)}`)
  })

  const days = /^\d{1,3}$/.test(input.since || '') ? Number(input.since) : 0
  if (days > 0) where.push(`coalesce(p.published_at, p.created_at) >= now() - make_interval(days => ${add(days)})`)
  if (input.rera === '1') where.push(`p.rera_id IS NOT NULL`)
  if (input.featured === '1') where.push(`p.featured_until > now()`)
  if (input.verified === '1') where.push(`p.verified_at IS NOT NULL`)
  // The owner-direct zone (S16): listings posted from a private owner's account. It goes by the kind of
  // account, not by the "posted by" answer on the form, so an agent cannot place a listing here.
  if (input.direct === '1') where.push(`u.role = 'owner'`)
  // Everything from one lister (used by their profile page)
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.owner || '')) where.push(`p.owner_id = ${add(input.owner)}`)
  if (input.photos === '1') where.push(`EXISTS (SELECT 1 FROM property_images i WHERE i.property_id = p.id)`)

  const page = /^[1-9]\d{0,3}$/.test(input.page || '') ? Number(input.page) : 1
  return {
    from: `FROM properties p JOIN users u ON u.id = p.owner_id WHERE ${where.join(' AND ')}`,
    params,
    // The id keeps the order steady between pages when two listings are equal
    // When the visitor has not chosen an order, featured listings come first
    orderBy: `${Object.hasOwn(SORTS, input.sort) ? SORTS[input.sort] : `${FEATURED_FIRST}, ${SORTS.newest}`}, p.id`,
    page,
    limit: `LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`,
  }
}
