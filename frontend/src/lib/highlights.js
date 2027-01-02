// Highlight chips for a listing (F3.4): short selling points worked out from what the lister
// filled in and wrote. Nothing is invented: every chip comes from a field or from plain words
// in the lister's own title, description or landmark.

const yes = (v) => v === true || /^(yes|true)$/i.test(String(v ?? '').trim())
const has = (list, ...words) => (list || []).some((item) => words.some((w) => String(item).toLowerCase().includes(w)))

// A phrase counts only when it is not being denied just before it ("no lift", "not near the metro")
const says = (text, pattern) => {
  const found = new RegExp(pattern, 'i').exec(text)
  if (!found) return false
  const before = text.slice(Math.max(0, found.index - 28), found.index).toLowerCase()
  return !/\b(no|not|without|never|far from|away from)\b[^.,;!?\n]*$/.test(before)
}
const NEAR = '(?:near(?:by| to)?|close to|next to|opposite|adjacent to|adjoining|beside|walking distance (?:to|from|of)|walk(?:able)? to|(?:steps?|min(?:ute)?s?|mins|m|km|meters?|metres?) (?:from|to|away from)|facing)'
const near = (text, place) => says(text, `${NEAR}\\s+(?:the\\s+|a\\s+|an\\s+)?(?:[a-z0-9-]+\\s+){0,3}?${place}`) || says(text, `${place}\\s+(?:is\\s+)?(?:nearby|close by|at walking distance|within walking distance|\\d+\\s?(?:m|km|min|mins|minutes)\\b)`)

export const highlightsOf = (p, limit = 8) => {
  if (!p) return []
  const d = p.details || {}
  const text = [p.title, p.description, p.neighbourhood].filter(Boolean).join('. ').replace(/\s+/g, ' ')
  const amenities = p.amenities || []
  const land = p.category === 'land' || /plot|land/i.test(p.subType || '')
  const floor = Number.parseInt(p.floorNumber, 10)
  const floors = Number.parseInt(p.totalFloors, 10)
  const today = new Date().toISOString().slice(0, 10)
  const chips = []
  const add = (when, label) => { if (when && !chips.includes(label)) chips.push(label) }

  // 1. Position and surroundings — what buyers ask first
  add(yes(d.cornerPlot) || says(text, 'corner\\s+(?:plot|flat|unit|house|villa|property|apartment|shop|site)'), land ? 'Corner plot' : yes(d.cornerPlot) ? 'Corner property' : 'Corner unit')
  add(says(text, '(?:park|garden|green)[\\s-]+facing') || says(text, 'facing\\s+(?:the\\s+|a\\s+)?(?:central\\s+)?(?:park|garden|green)') || says(text, '(?:park|garden)\\s+view'), 'Park facing')
  add(near(text, 'metro'), 'Near metro')
  add(says(text, '(?:on|facing)\\s+(?:the\\s+)?main\\s+road') || says(text, 'main\\s+road\\s+(?:facing|property|plot)'), 'On main road')
  add(near(text, '(?:school|college|university)'), 'Near school')
  add(near(text, '(?:hospital|clinic)'), 'Near hospital')
  add(near(text, '(?:market|mall|shopping)'), 'Near market')
  add(near(text, '(?:expressway|highway)'), 'Near expressway')
  add(says(text, 'gated\\s+(?:society|community|complex|colony|township)'), 'Gated society')

  // 2. The home itself
  add(/ready to move/i.test(`${p.possession || ''} ${p.constructionStatus || ''}`), 'Ready to move')
  add(p.listingFor === 'rent' && /^\d{4}-\d{2}-\d{2}$/.test(d.availableFrom || '') && d.availableFrom <= today, 'Available now')
  add(/^fully/i.test(p.furnishing || ''), 'Fully furnished')
  add(['East', 'North', 'North-East'].includes(p.facing), `${p.facing} facing`)
  add(!land && floors >= 2 && floor === floors, 'Top floor')
  add(!land && floor >= 10 && floor !== floors, 'High floor')
  add(has(d.parkingType, 'covered'), 'Covered parking')
  add(yes(d.boundaryWall), 'Boundary wall')
  add(yes(d.servantRoom), 'Servant room')
  add(yes(d.studyRoom), 'Study room')
  add(yes(d.poojaRoom), 'Pooja room')
  add(Number.parseInt(p.balconies, 10) >= 2, `${Number.parseInt(p.balconies, 10)} balconies`)

  // 3. The building and the deal
  add(has(amenities, 'swimming'), 'Swimming pool')
  add(has(amenities, 'club'), 'Club house')
  add(has(amenities, 'power backup'), 'Power backup')
  add(!land && has(amenities, 'lift'), 'Lift')
  add(has(amenities, 'gym'), 'Gym')
  add(/freehold/i.test(p.ownershipType || ''), 'Freehold')
  add(Boolean(p.reraId), 'RERA registered')
  add(/no brokerage/i.test(p.saleType || ''), 'No brokerage')
  add(Boolean(p.priceNegotiable), p.listingFor === 'rent' ? 'Rent negotiable' : 'Price negotiable')
  add(Boolean(p.tourUrl), '360° tour')

  return chips.slice(0, limit)
}
