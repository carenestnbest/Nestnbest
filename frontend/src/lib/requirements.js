// Words shared by the buyer's and the lister's requirement screens.
export const KINDS = [
  { id: 'residential', label: 'Flat, house or villa' },
  { id: 'commercial', label: 'Office or shop' },
  { id: 'land', label: 'Plot or land' },
  { id: 'pg', label: 'PG or co-living' },
  { id: 'industrial', label: 'Warehouse or factory' },
]
export const kindLabel = (id) => KINDS.find((k) => k.id === id)?.label || id

// "2+ BHK flat, house or villa to buy in Sector 62, Noida"
export const summary = (r) =>
  `${r.bedrooms ? `${r.bedrooms}+ BHK ` : ''}${kindLabel(r.category).toLowerCase()} to ${r.listingFor === 'rent' ? 'rent' : 'buy'} in ${r.locality ? `${r.locality}, ` : ''}${r.city}`

export const when = (iso) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
