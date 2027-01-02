// Everything the search page, home search bar and menus share.
//
// A search lives completely in the page address, for example
//   /filter?type=buy&city=Noida&bedrooms=2,3&price=5000000-10000000
// The same text is sent to the API, so any search can be shared or bookmarked.
import { getLocations } from './locations'

export const TYPES = [
  { id: 'buy', label: 'Buy' },
  { id: 'rent', label: 'Rent' },
  { id: 'pg', label: 'PG / Co-living' },
  { id: 'commercial', label: 'Commercial' },
  { id: 'land', label: 'Land / Plot' },
  { id: 'industrial', label: 'Industrial' },
]

// These lists must use the same words as the post property form
const RESIDENTIAL = [
  'Flats / Apartments', 'Independent Houses', 'Villas', 'Builder Floors', 'Studio Apartments',
  'Duplex Homes', 'Penthouse', 'Farm Houses',
]
export const CATEGORIES = {
  buy: [...RESIDENTIAL, 'Residential Plots'],
  rent: RESIDENTIAL,
  pg: ['Boys PG', 'Girls PG', 'Co-Living Spaces', 'Single Room', 'Shared Room', 'Student Accommodation', 'Working Professionals'],
  commercial: [
    'Office Space', 'Commercial Shops', 'Showrooms', 'Retail Spaces', 'Commercial Buildings', 'Co-working Spaces',
    'Food Court / Restaurant Space', 'Hotels & Resorts', 'Commercial Complexes', 'Commercial Plots', 'Hospital',
  ],
  land: [
    'Residential Plots', 'Commercial Plots', 'Agricultural Land', 'Farm Land', 'Industrial Plots', 'Industrial Land',
    'Orchard', 'Plantation', 'Dairy Farm', 'Poultry Farm', 'Fish Farm', 'Horticulture Land', 'Vineyard',
  ],
  industrial: [
    'Industrial Plots', 'Factory / Manufacturing Units', 'Industrial Sheds', 'Warehouses', 'Logistics & Distribution Centers',
    'Cold Storage', 'Industrial Buildings', 'Godowns', 'Workshop Units', 'Industrial Land',
  ],
}

/* ---------- Prices and areas ---------- */

const L = 100_000
const CR = 10_000_000
const trimNumber = (n) => String(Number(n.toFixed(2)))
export const formatMoney = (n) => {
  if (n >= CR) return `₹${trimNumber(n / CR)} Cr`
  if (n >= L) return `₹${trimNumber(n / L)} L`
  if (n >= 1000) return `₹${trimNumber(n / 1000)}K`
  return `₹${n}`
}
const rangeLabel = (value, format) => {
  const [min, max] = value.split('-')
  if (!max) return `Above ${format(Number(min))}`
  if (Number(min) <= 1) return `Under ${format(Number(max))}`
  return `${format(Number(min))} - ${format(Number(max))}`
}
const ranges = (...steps) => [...steps.map((s, i) => `${i ? steps[i - 1] : 0}-${s}`), `${steps[steps.length - 1]}-`]

const SALE_PRICES = ranges(25 * L, 50 * L, 75 * L, CR, 1.5 * CR, 2 * CR, 5 * CR)
const RENT_PRICES = ranges(10_000, 20_000, 30_000, 50_000, L)
const BIG_PRICES = ranges(50 * L, CR, 2 * CR, 5 * CR, 10 * CR)
const PRICES = { buy: SALE_PRICES, rent: RENT_PRICES, pg: ranges(5000, 8000, 12_000, 20_000), land: BIG_PRICES }
const AREAS = ranges(500, 1000, 1500, 2000, 3000, 5000, 10_000)
export const formatPriceRange = (value) => rangeLabel(value, formatMoney)
export const formatAreaRange = (value) => rangeLabel(value, (n) => `${n.toLocaleString('en-IN')} sq.ft`)

/* ---------- Filters ---------- */

const option = (value, label = value) => ({ value, label })
const options = (...values) => values.map((v) => option(v))
const HOMES = ['buy', 'rent', '']
const BUILDINGS = ['buy', 'rent', 'commercial', 'industrial', '']

// Each entry becomes one section on the search page. "types" limits it to the property types it
// makes sense for ('' = no type chosen), "single" allows one choice only.
export const FILTERS = [
  { name: 'for', title: 'Sale or Rent', types: ['commercial', 'industrial', 'land', ''], single: true, open: true, options: [option('sale', 'For sale'), option('rent', 'For rent')] },
  { name: 'category', title: 'Property Category', open: true, options: (type) => options(...(CATEGORIES[type] || [])) },
  {
    name: 'price', title: 'Price Range', open: true, label: formatPriceRange,
    options: (type, rentOrSale) => (rentOrSale === 'rent' && type !== 'pg' ? RENT_PRICES : PRICES[type] || BIG_PRICES).map((v) => option(v, formatPriceRange(v))),
  },
  { name: 'bedrooms', title: 'Bedrooms', types: HOMES, open: true, label: (v) => `${v} BHK`, options: ['1', '2', '3', '4', '5+'].map((v) => option(v, `${v} BHK`)) },
  { name: 'area', title: 'Area', types: ['buy', 'rent', 'commercial', 'industrial', 'land', ''], label: formatAreaRange, options: AREAS.map((v) => option(v, formatAreaRange(v))) },
  // Rent only (F2.4): what the lister said on the post form
  { name: 'tenant', title: 'Preferred Tenant', types: ['rent'], options: options('Family', 'Bachelors', 'Company') },
  { name: 'availableBy', title: 'Available From', types: ['rent'], single: true, label: (v) => (v === '0' ? 'Available now' : `Available within ${v} days`), options: [option('0', 'Now'), option('15', 'Within 15 days'), option('30', 'Within 30 days'), option('60', 'Within 60 days')] },
  { name: 'deposit', title: 'Security Deposit', types: ['rent'], single: true, label: (v) => `Deposit up to ₹${Number(v).toLocaleString('en-IN')}`, options: ['25000', '50000', '100000', '200000', '500000'].map((v) => option(v, `Up to ₹${Number(v).toLocaleString('en-IN')}`)) },
  { name: 'lease', title: 'Minimum Stay', types: ['rent'], single: true, label: (v) => `Stay of ${v} months or less accepted`, options: [option('6', '6 months or less'), option('11', '11 months or less'), option('12', '12 months or less'), option('24', '24 months or less')] },
  { name: 'furnishing', title: 'Furnishing', types: ['buy', 'rent', 'pg', 'commercial', ''], options: options('Fully Furnished', 'Semi-Furnished', 'Unfurnished') },
  {
    name: 'status', title: 'Construction Status', types: ['buy', 'commercial', 'industrial', ''],
    options: options(
      'Under Expression of Interest (EOI)', 'New Launch', 'Under Construction', 'NOC Applied',
      'NOC Obtained / Under Physical Handover', 'Ready to Move (Registry Pending)', 'Ready to Move (Registry)', 'Resale/Secondary Sale',
    ),
  },
  { name: 'possession', title: 'Possession', types: BUILDINGS, options: options('Ready to Move', 'Within 6 Months', 'Within 1 Year', 'Within 2 Years', 'Within 3 Years', 'More Than 3 Years', 'Under Construction') },
  { name: 'postedBy', title: 'Posted By', options: options('Owner', 'Agent', 'Builder') },
  { name: 'since', title: 'Posted Since', single: true, options: [option('1', 'Last 24 hours'), option('3', 'Last 3 days'), option('7', 'Last 7 days'), option('15', 'Last 15 days'), option('30', 'Last 30 days'), option('90', 'Last 3 months')] },
  {
    name: 'amenities', title: 'Amenities', types: ['buy', 'rent', 'pg', 'commercial', ''],
    options: options('Power Backup', 'Water Supply', 'Security', 'Parking', 'Lift', 'Gym', 'Swimming Pool', 'Club House', 'Park/Garden', 'CCTV', 'WiFi', 'Fire Safety'),
  },
  { name: 'bathrooms', title: 'Bathrooms', types: HOMES, label: (v) => `${v} bath`, options: options('1', '2', '3', '4', '5+') },
  { name: 'floor', title: 'Floor', types: BUILDINGS, options: [option('0', 'Ground floor'), option('1', '1st floor'), option('2', '2nd floor'), option('3', '3rd floor'), option('4', '4th floor'), option('5', '5th floor'), option('6+', '6th floor and above')] },
  { name: 'facing', title: 'Facing', types: ['buy', 'rent', 'land', 'commercial', ''], options: options('North', 'South', 'East', 'West', 'North-East', 'North-West', 'South-East', 'South-West') },
  { name: 'saleType', title: 'Sale Type', types: ['buy', 'commercial', ''], options: [option('Primary Sale / New Booking (No Brokerage)', 'New booking (no brokerage)'), option('Secondary Sale (Resale)', 'Resale')] },
  { name: 'parking', title: 'Parking Spaces', types: BUILDINGS, label: (v) => `${v} parking`, options: options('1', '2', '3', '4', '5+') },
  { name: 'parkingType', title: 'Parking Type', types: BUILDINGS, options: options('Covered Parking - Basement', 'Covered Parking - Podium', 'Covered Parking - Mechanical', 'Open Parking', 'No Parking') },
  { name: 'water', title: 'Water Supply', types: ['buy', 'rent', ''], options: options('Municipal Corporation', 'Tanker', 'Private') },
]

export const SORTS = [
  { value: 'newest', label: 'Featured, then newest' },
  { value: 'price_asc', label: 'Price: Low to High' },
  { value: 'price_desc', label: 'Price: High to Low' },
  { value: 'area_asc', label: 'Area: Low to High' },
  { value: 'area_desc', label: 'Area: High to Low' },
  { value: 'popular', label: 'Most Viewed' },
]

const FILTER_NAMES = FILTERS.map((f) => f.name)
export const listOf = (params, name) => (params.get(name) || '').split(',').filter(Boolean)
export const filtersFor = (type) =>
  FILTERS.filter((f) => !f.types || f.types.includes(type)).filter((f) => f.name !== 'category' || CATEGORIES[type])

// Changing the property type keeps the place and the filters that still apply
export const withType = (params, type) => {
  const next = new URLSearchParams(params)
  if (type) next.set('type', type)
  else next.delete('type')
  next.delete('page')
  const kept = filtersFor(type).map((f) => f.name).filter((n) => !['category', 'price'].includes(n))
  FILTER_NAMES.forEach((name) => { if (!kept.includes(name)) next.delete(name) })
  return next
}

/* ---------- Words used on other pages -> search values ---------- */

// The home page and menus use friendlier or older names for some choices
const ALIASES = {
  'apartments / flats': 'Flats / Apartments', penthouses: 'Penthouse', farmhouses: 'Farm Houses', 'farm house land': 'Farm Land',
  'retail shops': 'Commercial Shops', shops: 'Commercial Shops', showroom: 'Showrooms', 'retail space': 'Retail Spaces',
  'co-working space': 'Co-working Spaces', 'restaurant space': 'Food Court / Restaurant Space', hotel: 'Hotels & Resorts',
  'hotel space': 'Hotels & Resorts', 'hotels & hospitality': 'Hotels & Resorts',
  warehouse: 'Warehouses', factory: 'Factory / Manufacturing Units', 'industrial building': 'Industrial Buildings', 'industrial space': 'Industrial Sheds',
  'co-living spaces': 'Co-Living Spaces', 'single rooms': 'Single Room', 'private rooms': 'Single Room', 'shared rooms': 'Shared Room',
  furnished: 'Fully Furnished', 'furnished flats': 'Fully Furnished', 'semi-furnished flats': 'Semi-Furnished', 'unfurnished flats': 'Unfurnished',
  'noc obtained': 'NOC Obtained / Under Physical Handover', 'under physical handover': 'NOC Obtained / Under Physical Handover',
  'ready to move/registry': 'Ready to Move (Registry)', immediately: 'Ready to Move', 'after 1 year': 'Within 2 Years',
}
const optionValues = (name, type) => {
  const filter = FILTERS.find((f) => f.name === name)
  return (typeof filter.options === 'function' ? filter.options(type) : filter.options).map((o) => o.value)
}
// Keeps only the words that are real choices of that filter
const choices = (name, words, type) => {
  const values = optionValues(name, type)
  return [...new Set((words || [])
    .map((w) => String(w).trim())
    .map((w) => values.find((v) => v.toLowerCase() === (ALIASES[w.toLowerCase()] || w).toLowerCase()))
    .filter(Boolean))]
}
const roomCount = (words) => [...new Set((words || []).flatMap((w) => {
  if (/\brk\b/i.test(w)) return []
  const m = /(\d+)\s*(\+)?/.exec(w)
  if (!m) return []
  if (m[2] && Number(m[1]) === 4) return ['5+'] // "4+ BHK" on the home page means more than 4
  return Number(m[1]) >= 5 ? ['5+'] : [m[1]]
}))]

const UNITS = [[/^(cr|crores?)$/i, CR], [/^(l|lacs?|lakhs?)$/i, L], [/^(k|thousands?)$/i, 1000]]
const MONEY = /(\d+(?:\.\d+)?)\s*(crores?|cr|lakhs?|lacs?|l|thousands?|k)\b/i
const parseMoney = (text) => {
  const m = MONEY.exec(text || '')
  return m ? Math.round(Number(m[1]) * UNITS.find(([re]) => re.test(m[2]))[1]) : null
}
const areaRange = (label) => {
  const n = (label.replace(/,/g, '').match(/\d+/g) || []).map(Number)
  if (!n.length) return null
  if (/below/i.test(label)) return `0-${n[0]}`
  return n[1] ? `${n[0]}-${n[1]}` : `${n[0]}-`
}
const DAYS = { hours: 1, days: 1, months: 30, year: 365 }
const sinceDays = (label) => {
  const m = /(\d+)\s*(hours|days|months|year)/i.exec(label || '')
  if (!m) return ''
  return m[2].toLowerCase() === 'hours' ? '1' : String(Number(m[1]) * DAYS[m[2].toLowerCase()])
}

const put = (params, name, values) => {
  const text = Array.isArray(values) ? values.join(',') : values
  if (text) params.set(name, text)
}

// Reads a sentence such as "3 BHK flat for rent in Noida under 40k with parking"
export const parseSentence = (sentence) => {
  const text = ` ${sentence.toLowerCase()} `
  const out = {}
  const rooms = text.match(/(\d+)\s*\+?\s*(bhk|bed)/g)
  if (rooms) out.bedrooms = roomCount(rooms)
  if (/\b(pg|co-?living|hostel)\b/.test(text)) out.type = 'pg'
  else if (/\b(plot|land)\b/.test(text)) out.type = 'land'
  else if (/\b(office|shop|showroom|commercial|co-?working)\b/.test(text)) out.type = 'commercial'
  else if (/\b(warehouse|factory|godown|industrial)\b/.test(text)) out.type = 'industrial'
  else if (/\b(rent|lease)\b/.test(text)) out.type = 'rent'
  if (out.type === 'commercial' && /\b(rent|lease)\b/.test(text)) out.for = 'rent'
  if (/\bshops?\b/.test(text)) out.category = ['Commercial Shops']
  if (/\boffice\b/.test(text)) out.category = ['Office Space']
  if (/\bvilla/.test(text)) out.category = ['Villas']

  const money = [...text.matchAll(new RegExp(MONEY, 'gi'))].map((m) => parseMoney(m[0]))
  if (money.length >= 2) out.price = `${Math.min(...money)}-${Math.max(...money)}`
  else if (money.length === 1) out.price = /\b(above|over|more than|from|min)\b/.test(text) ? `${money[0]}-` : `0-${money[0]}`

  if (/greater noida west|noida ext/.test(text)) out.locality = 'Noida Extension'
  else if (/greater noida/.test(text)) out.city = 'Greater Noida'
  else out.city = getLocations().cities.map((c) => c.name).find((c) => text.includes(c.toLowerCase()))
  const sector = /\bsector\s*-?\s*(\d+)/.exec(text)
  if (sector) out.q = `Sector ${sector[1]}`

  if (/semi[- ]?furnished/.test(text)) out.furnishing = ['Semi-Furnished']
  else if (/unfurnished/.test(text)) out.furnishing = ['Unfurnished']
  else if (/furnished/.test(text)) out.furnishing = ['Fully Furnished']
  out.amenities = [['parking', 'Parking'], ['gym', 'Gym'], ['pool', 'Swimming Pool'], ['lift', 'Lift'], ['security', 'Security'], ['power backup', 'Power Backup'], ['wifi', 'WiFi']]
    .filter(([word]) => text.includes(word)).map(([, value]) => value)
  if (/\bowner\b/.test(text)) out.postedBy = ['Owner']
  return out
}

// The choices made on the home page search bar -> the search page address
export const homeSearchLink = ({ tab, category, city, text, filters, checked, sentence }) => {
  const renting = tab === 'Rent'
  let type = renting ? 'rent' : 'buy'
  if (tab === 'Commercial' || category === 'Commercial') type = 'commercial'
  else if (tab === 'Industrial' || category === 'Industrial') type = 'industrial'
  else if (/land/i.test(category || '')) type = 'land'
  else if (/^pg/i.test(category || '')) type = 'pg'

  const said = sentence ? parseSentence(sentence) : {}
  if (said.type) type = said.type
  const params = new URLSearchParams({ type })
  if (['commercial', 'industrial', 'land'].includes(type)) put(params, 'for', said.for || (renting ? 'rent' : tab === 'Buy' ? 'sale' : ''))
  put(params, 'city', city || said.city)
  put(params, 'q', text?.trim() || said.q)

  const words = Object.keys(checked || {}).filter((k) => checked[k])
  put(params, 'category', [...new Set([...choices('category', words, type), ...choices('category', said.category, type)])])
  put(params, 'furnishing', [...new Set([...choices('furnishing', [...(filters.Furnishing || []), ...words]), ...(said.furnishing || [])])])

  const budget = filters.Budget || {}
  const min = parseMoney(budget.min) ?? (/above/i.test(budget.max || '') ? parseMoney(budget.max) : null)
  const max = /above/i.test(budget.max || '') ? null : parseMoney(budget.max)
  if (min || max) params.set('price', `${min || 0}-${max || ''}`)
  else put(params, 'price', said.price)

  if (['buy', 'rent'].includes(type)) {
    put(params, 'bedrooms', [...new Set([...roomCount([...(filters.BHK || []), ...(filters.Bedroom || [])]), ...(said.bedrooms || [])])].sort())
    put(params, 'bathrooms', roomCount(filters.Toilet).sort())
  }
  const areas = [...(filters['Built Up Area'] || []), ...(filters['Super Area'] || [])].map(areaRange).filter(Boolean)
  const areaMin = parseInt(filters.Area?.min, 10) || 0
  const areaMax = parseInt(filters.Area?.max, 10) || ''
  if (areaMin || areaMax) areas.push(`${areaMin}-${areaMax}`)
  put(params, 'area', [...new Set(areas)])

  const status = [...(filters['Construction Status'] || []), ...(tab === 'New Launch' ? ['New Launch'] : [])]
  put(params, 'status', choices('status', status))
  put(params, 'possession', choices('possession', [...(filters['Possession Status'] || []), ...(filters['Construction Status'] || [])]
    .map((w) => (/within \d+ days/i.test(w) ? 'Within 6 Months' : w))))
  put(params, 'postedBy', choices('postedBy', [...(filters['Posted By'] || []), ...(said.postedBy || [])]))
  put(params, 'parkingType', choices('parkingType', filters.Parking))
  put(params, 'facing', choices('facing', filters.Facing))
  put(params, 'amenities', said.amenities)
  put(params, 'locality', filters.Neighbourhood?.length ? filters.Neighbourhood : said.locality)
  put(params, 'since', sinceDays(filters['Posted Since']?.[0]))
  return `/filter?${params}`
}

// Where an entry of the top menus leads
export const menuLink = (menu, group, item) => {
  if (menu === 'For Sellers') return /lead|manage|dashboard|inventory|profile/i.test(item) ? '/dashboard' : /valuation/i.test(item) ? '/contact' : '/post-property'
  if (menu === 'Services') return /emi|loan comparison/i.test(item) ? '/insight' : '/contact'

  let type = menu === 'For Tenants' ? 'rent' : menu === 'For Dealers / Builders' ? 'commercial' : 'buy'
  if (/land|plot/i.test(group)) type = 'land'
  else if (/^commercial/i.test(group)) type = 'commercial'
  else if (/^pg/i.test(group)) type = 'pg'
  // Warehouses and factories are listed under Industrial
  if (type === 'commercial' && !choices('category', [item], 'commercial').length && choices('category', [item], 'industrial').length) type = 'industrial'

  const params = new URLSearchParams({ type })
  if (['commercial', 'industrial'].includes(type)) params.set('for', menu === 'For Tenants' ? 'rent' : 'sale')
  put(params, 'category', choices('category', [item], type))
  if (!params.has('category')) {
    if (/bhk/i.test(item)) put(params, 'bedrooms', roomCount([item]))
    const place = /property in (.+)/i.exec(item)
    if (place) put(params, 'q', place[1])
    if (/ready to move/i.test(item)) params.set('possession', 'Ready to Move')
    if (/new projects?|new launch/i.test(item)) params.set('status', 'New Launch')
  }
  return `/filter?${params}`
}

/* ---------- Links to one property ---------- */

export const DETAIL_PATHS = { residential: 'property', commercial: 'commercial', industrial: 'industrial', land: 'land', pg: 'pg' }

// /property/3-bhk-flat-in-sector-62-noida-<id>. Only the id at the end is used to find the listing.
export const propertyLink = (p) => {
  const words = p.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80)
  return `/${DETAIL_PATHS[p.category] || 'property'}/${words ? `${words}-` : ''}${p.id}`
}
export const idFromLink = (text) => (text || '').slice(-36)

// /project/green-meadows-<id>
export const projectLink = (p) => {
  const words = p.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80)
  return `/project/${words ? `${words}-` : ''}${p.id}`
}

export const areaText = (p) => {
  const area = p.builtUpArea || p.superArea
  return area ? `${area.toLocaleString('en-IN')} ${p.areaUnit}` : ''
}

// Plain-language search on the search page (S1): "3 BHK flat in Sector 62 Noida under 80 lakh with parking".
// Returns the filters read from the sentence as { name: value } for the page address, or null when
// the text is only a place or a name (then it stays an ordinary text search).
export const readSentence = (sentence) => {
  const said = parseSentence(sentence)
  const text = ` ${sentence.toLowerCase()} `
  const found = {}

  if (said.type) found.type = said.type
  if (said.for) found.for = said.for
  if (said.bedrooms?.length) found.bedrooms = [...said.bedrooms].sort().join(',')
  if (said.price) found.price = said.price
  if (said.furnishing?.length) found.furnishing = said.furnishing.join(',')
  if (said.amenities?.length) found.amenities = said.amenities.join(',')
  if (said.category?.length) found.category = said.category.join(',')
  // Everyday words for kinds of home (only when no other kind of property was named)
  else if (!said.type || said.type === 'rent') {
    const home = [[/\b(flats?|apartments?)\b/, 'Flats / Apartments'], [/\b(independent house|houses?|kothi)\b/, 'Independent Houses'], [/\bbuilder floors?\b/, 'Builder Floors'],
      [/\bstudio\b/, 'Studio Apartments'], [/\bpenthouses?\b/, 'Penthouse']].find(([pattern]) => pattern.test(text))
    if (home) found.category = home[1]
  }

  // "east facing", "north-east facing", or "vastu" for the three directions most looked for
  const facing = /\b(north|south|east|west)(?:[\s-]*(east|west))?[\s-]*facing\b/.exec(text)
  if (facing) found.facing = [facing[1], facing[2]].filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join('-')
  else if (/\bvastu\b/.test(text)) found.facing = 'East,North,North-East'
  if (/\bverified\b/.test(text)) found.verified = '1'
  if (/\b(direct from owner|owner|no brokerage|without broker)\b/.test(text)) found.direct = '1'
  if (/\b(with photos?|with pictures?)\b/.test(text)) found.photos = '1'

  // Treat it as a sentence only when something clear was said: bedrooms, a budget, furnishing and so
  // on, or a kind of property together with a place. A bare name such as "Lake villa" or "Sector 62"
  // stays an ordinary text search, so looking for a project or listing by name still works.
  const clear = ['bedrooms', 'price', 'furnishing', 'amenities', 'facing', 'verified', 'direct', 'photos'].some((name) => found[name])
  const place = Boolean(said.city || said.locality || said.q || getLocations().localities.some((name) => text.includes(name.toLowerCase())))
  if (!clear && !((found.type || found.category) && place)) return null

  if (said.city) found.city = said.city
  // A locality the site knows by name, the longest match first ("Noida Extension" before "Noida")
  const known = [...getLocations().localities].sort((a, b) => b.length - a.length).find((name) => text.includes(name.toLowerCase()))
  if (said.locality) found.locality = said.locality
  else if (known) found.locality = known
  else if (said.q) found.q = said.q
  return found
}
