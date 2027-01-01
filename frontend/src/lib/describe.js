// Writes a plain description of a listing from the answers already given on the post form (S8).
// It only repeats facts the lister entered: no praise words, nothing invented. The lister can
// then edit the text freely.
const KINDS = { residential: 'home', commercial: 'commercial property', land: 'plot', industrial: 'industrial property', pg: 'PG / co-living space' }
const has = (v) => v !== undefined && v !== null && String(v).trim() !== ''
const list = (items) => (items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`)
const lowerFirst = (text) => text.charAt(0).toLowerCase() + text.slice(1)

export const writeDescription = ({ listingFor, category, form, amenities = [] }) => {
  const f = form
  const rent = listingFor === 'rent'
  const what = [has(f.bedrooms) && category === 'residential' ? `${f.bedrooms} BHK` : '', has(f.subType) ? f.subType : KINDS[category] || 'property'].filter(Boolean).join(' ')
  const where = [has(f.societyName) ? f.societyName : has(f.projectName) ? f.projectName : '', f.locality, f.city].filter(has).join(', ')
  const lines = [`${what} for ${rent ? 'rent' : 'sale'}${where ? ` in ${where}` : ''}.`]

  const size = []
  if (has(f.superArea)) size.push(`${Number(f.superArea).toLocaleString('en-IN')} ${f.areaUnit || 'sq.ft'} super area`)
  if (has(f.builtUpArea)) size.push(`${Number(f.builtUpArea).toLocaleString('en-IN')} ${f.areaUnit || 'sq.ft'} built-up area`)
  if (has(f.plotLength) && has(f.plotBreadth)) size.push(`plot of ${f.plotLength} x ${f.plotBreadth}`)
  const rooms = []
  if (has(f.bathrooms)) rooms.push(`${f.bathrooms} ${String(f.bathrooms) === '1' ? 'bathroom' : 'bathrooms'}`)
  if (has(f.balconies) && String(f.balconies) !== '0') rooms.push(`${f.balconies} ${String(f.balconies) === '1' ? 'balcony' : 'balconies'}`)
  const extras = [f.studyRoom && 'a study room', f.poojaRoom && 'a pooja room', f.servantRoom && 'a servant room'].filter(Boolean)
  if (size.length || rooms.length || extras.length) {
    lines.push(`It has ${list([...size, ...rooms, ...extras])}.`)
  }

  const place = []
  if (has(f.floorNumber)) place.push(`on floor ${f.floorNumber}${has(f.totalFloors) ? ` of ${f.totalFloors}` : ''}`)
  if (has(f.towerBlock)) place.push(`in tower ${f.towerBlock}`)
  if (has(f.facing)) place.push(`${lowerFirst(f.facing)}-facing`)
  if (has(f.furnishing)) place.push(String(f.furnishing).toLowerCase())
  if (place.length) lines.push(`The property is ${list(place)}.`)

  const status = [f.constructionStatus, has(f.possession) ? `possession: ${f.possession}` : '', f.ownershipType].filter(has)
  if (status.length) lines.push(`${status.join('; ')}.`)

  const offered = [...new Set([...(f.amenities || []), ...(f.additionalAmenities || []), ...amenities])].filter(has)
  if (offered.length) lines.push(`Amenities: ${offered.slice(0, 12).join(', ')}.`)

  if (has(f.price)) {
    const price = `₹${f.price} ${f.priceUnit || ''}`.trim()
    lines.push(rent
      ? `Rent: ${price} a month${has(f.securityDeposit) ? `, with a security deposit of ₹${f.securityDeposit}` : ''}${f.priceNegotiable ? '. The rent is negotiable' : ''}.`
      : `Price: ${price}${f.priceNegotiable ? ', negotiable' : ''}.`)
  }
  if (has(f.builderName)) lines.push(`Built by ${f.builderName}.`)
  if (has(f.reraId)) lines.push(`RERA number: ${f.reraId}.`)
  lines.push('Contact me through Nestnbest to ask a question or arrange a visit.')
  return lines.join(' ').replace(/\s+/g, ' ').trim()
}
