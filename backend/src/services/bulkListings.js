// Many listings from one spreadsheet file (CSV), for builders and consultants.
// The file has one listing per line, with the column names of the template in its first line.

export const BULK_MAX_ROWS = 50

export const SUB_TYPES = {
  residential: ['Flats / Apartments', 'Villas', 'Studio Apartments', 'Builder Floors', 'Duplex Homes', 'Independent Houses', 'Penthouse', 'Residential Plots', 'Farm Houses'],
  commercial: ['Office Space', 'Commercial Shops', 'Showrooms', 'Retail Spaces', 'Commercial Buildings', 'Hospital', 'Commercial Plots', 'Co-working Spaces', 'Food Court / Restaurant Space', 'Hotels & Resorts', 'Commercial Complexes'],
  land: ['Residential Plots', 'Commercial Plots', 'Agricultural Land', 'Farm Land', 'Orchard', 'Plantation', 'Dairy Farm', 'Poultry Farm', 'Fish Farm', 'Horticulture Land', 'Vineyard', 'Industrial Land'],
  industrial: ['Industrial Plots', 'Factory / Manufacturing Units', 'Industrial Sheds', 'Warehouses', 'Logistics & Distribution Centers', 'Cold Storage', 'Industrial Buildings', 'Godowns', 'Workshop Units', 'Industrial Land'],
  pg: ['Boys PG', 'Girls PG', 'Co-Living Spaces', 'Single Room', 'Shared Room', 'Student Accommodation', 'Working Professionals'],
}
const FURNISHING = ['Unfurnished', 'Semi-Furnished', 'Fully Furnished']
const FACING = ['North', 'South', 'East', 'West', 'North-East', 'North-West', 'South-East', 'South-West']
const AREA_UNITS = ['sq.ft', 'sq.yard', 'sq.m', 'acre', 'bigha']

// The columns of the file, in order: name in the file, field of a listing, and a hint for the lister
export const BULK_COLUMNS = [
  ['listing_for', 'listingFor', 'sale or rent'],
  ['category', 'category', 'residential, commercial, land, industrial or pg'],
  ['sub_type', 'subType', 'for example Flats / Apartments, Villas, Office Space, Residential Plots'],
  ['title', 'title', 'optional: we write one if empty'],
  ['description', 'description', 'optional'],
  ['pincode', 'pincode', 'for example 201301'],
  ['city', 'city', 'for example Noida'],
  ['locality', 'locality', 'for example Sector 62'],
  ['project_name', 'projectName', 'optional'],
  ['bedrooms', 'bedrooms', 'homes only: 1 to 10'],
  ['bathrooms', 'bathrooms', 'optional'],
  ['furnishing', 'furnishing', 'optional: Unfurnished, Semi-Furnished or Fully Furnished'],
  ['facing', 'facing', 'optional: North, East, North-East ...'],
  ['floor_number', 'floorNumber', 'optional'],
  ['total_floors', 'totalFloors', 'optional'],
  ['price', 'price', 'a number, for example 85'],
  ['price_unit', 'priceUnit', 'Thousand, Lakh or Crore'],
  ['super_area', 'superArea', 'a number, for example 1250'],
  ['area_unit', 'areaUnit', 'optional: sq.ft, sq.yard, sq.m, acre or bigha'],
  ['rera_id', 'reraId', 'optional'],
]
const EXAMPLES = [
  ['sale', 'residential', 'Flats / Apartments', '', 'Park-facing flat on a high floor, ready to move.', '201301', 'Noida', 'Sector 62', '', '3', '2', 'Semi-Furnished', 'East', '8', '14', '95', 'Lakh', '1450', 'sq.ft', ''],
  ['rent', 'commercial', 'Office Space', 'Furnished office near the metro', '', '201301', 'Noida', 'Sector 18', '', '', '', 'Fully Furnished', '', '3', '6', '60', 'Thousand', '900', 'sq.ft', ''],
]
const cell = (value) => (/[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value)
// The empty file to fill in, with two example lines
export const bulkTemplate = () => '\uFEFF' + [BULK_COLUMNS.map((c) => c[0]), ...EXAMPLES].map((line) => line.map(cell).join(',')).join('\r\n') + '\r\n'

// Reads CSV text into lines of cells. Handles quotes, commas and line breaks inside quotes,
// and the semicolons some versions of Excel use in place of commas.
export const parseCsv = (input) => {
  const text = String(input).replace(/^\uFEFF/, '')
  const firstLine = text.split(/\r?\n/, 1)[0]
  const comma = (firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length ? ';' : ','
  const lines = []
  let line = []
  let value = ''
  let quoted = false
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i]
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { value += '"'; i += 1 } else if (c === '"') quoted = false
      else value += c
    } else if (c === '"' && value === '') quoted = true
    else if (c === comma) { line.push(value); value = '' } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i += 1
      line.push(value)
      lines.push(line)
      line = []
      value = ''
    } else value += c
  }
  if (value !== '' || line.length > 0) { line.push(value); lines.push(line) }
  // Lines with nothing in them (Excel often leaves some at the end) are dropped
  return lines.map((cells) => cells.map((v) => v.trim())).filter((cells) => cells.some((v) => v !== ''))
}

const pick = (list, value) => list.find((item) => item.toLowerCase() === value.toLowerCase())

// One line of the file as the fields of a listing, with the problems only a person can fix
const toListing = (values) => {
  const input = {}
  const problems = []
  for (const [name, field] of BULK_COLUMNS) if (values[name]) input[field] = values[name]

  input.listingFor = (input.listingFor || '').toLowerCase()
  input.category = (input.category || '').toLowerCase()
  if (input.category === 'plot' || input.category === 'plots') input.category = 'land'
  if (input.priceUnit) input.priceUnit = pick(['Thousand', 'Lakh', 'Crore'], input.priceUnit) || input.priceUnit
  if (input.price) input.price = input.price.replace(/[₹,\s]/g, '')
  if (input.superArea) input.superArea = input.superArea.replace(/[,\s]/g, '')

  const subTypes = SUB_TYPES[input.category]
  if (subTypes && input.subType) {
    const known = pick(subTypes, input.subType)
    if (known) input.subType = known
    else problems.push(`sub_type "${input.subType}" is not one of: ${subTypes.join(', ')}`)
  }
  for (const [field, name, list] of [['furnishing', 'furnishing', FURNISHING], ['facing', 'facing', FACING], ['areaUnit', 'area_unit', AREA_UNITS]]) {
    if (!input[field]) continue
    const known = pick(list, input[field])
    if (known) input[field] = known
    else problems.push(`${name} "${input[field]}" is not one of: ${list.join(', ')}`)
  }
  if (input.bedrooms && !/^([1-9]|10\+?)$/.test(input.bedrooms)) problems.push('bedrooms must be a number from 1 to 10')
  if (!input.city) problems.push('city is empty')
  if (!input.locality) problems.push('locality is empty')
  if (!input.superArea) problems.push('super_area is empty')
  return { input, problems }
}

const FIELD_NAMES = Object.fromEntries(BULK_COLUMNS.map(([name, field]) => [field, name]))

// Checks the whole file. Returns { error } when the file itself cannot be used, otherwise
// { rows: [{ line, title, problems, data }] } with `data` set on the lines that are ready.
export const readBulkFile = (csv, schema, titleOf) => {
  const lines = parseCsv(csv)
  if (lines.length === 0) return { error: 'The file is empty.' }
  const header = lines[0].map((h) => h.toLowerCase().replace(/\s+/g, '_'))
  const missing = ['listing_for', 'category', 'sub_type', 'pincode', 'city', 'locality', 'price', 'price_unit', 'super_area'].filter((name) => !header.includes(name))
  if (missing.length > 0) return { error: `The first line must have the column names of the template. Missing: ${missing.join(', ')}.` }
  const body = lines.slice(1)
  if (body.length === 0) return { error: 'The file has the column names but no listings under them.' }
  if (body.length > BULK_MAX_ROWS) return { error: `The file has ${body.length} listings. Please upload at most ${BULK_MAX_ROWS} in one file.` }

  const rows = body.map((cells, i) => {
    const values = Object.fromEntries(header.map((name, at) => [name, cells[at] || '']))
    const { input, problems } = toListing(values)
    const parsed = schema.safeParse({ ...input, saveAsDraft: true })
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const name = FIELD_NAMES[issue.path[0]] || issue.path[0] || 'line'
        // Not said twice when the line already has a plainer message about the same column
        if (!problems.some((p) => p.startsWith(`${name} `))) problems.push(`${name}: ${issue.message}`)
      }
    }
    const ready = problems.length === 0
    return {
      // Line 1 of the file is the column names, so the first listing is on line 2
      line: i + 2,
      title: ready ? titleOf(parsed.data) : [values.sub_type, values.locality, values.city].filter(Boolean).join(', ') || '(empty)',
      problems: [...new Set(problems)],
      data: ready ? parsed.data : null,
    }
  })
  return { rows }
}
