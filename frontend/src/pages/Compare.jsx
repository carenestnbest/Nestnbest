import React, { useState, useEffect } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { MapPin, X, Check, Minus, ImageOff, ArrowRight, Scale, AlertCircle } from 'lucide-react'
import api, { fileUrl } from '../lib/api'
import { areaText, propertyLink } from '../lib/search'
import HeartButton from '../components/HeartButton'

const NAVY = '#193C06'
const BLUE = '#1E88E5'

const text = (value) => (value === null || value === undefined || value === '' ? null : String(value))
const day = (date) => new Date(date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
const area = (p) => p.builtUpArea || p.superArea || null
const perSqft = (p) => (p.listingFor === 'sale' && area(p) && p.areaUnit === 'sq.ft' ? Math.round(p.priceAmount / area(p)) : null)

// One line of the table: what to show for each property, and (optionally) a number to find the best one by
const ROWS = [
  { label: 'Price', show: (p) => `${p.priceDisplay}${p.priceNegotiable ? ' (negotiable)' : ''}`, number: (p) => p.priceAmount, best: 'low', tag: 'Lowest' },
  { label: 'Price per sq.ft', show: (p) => (perSqft(p) ? `₹${perSqft(p).toLocaleString('en-IN')}` : null), number: perSqft, best: 'low', tag: 'Lowest' },
  { label: 'Area', show: (p) => areaText(p) || null, number: (p) => (p.areaUnit === 'sq.ft' ? area(p) : null), best: 'high', tag: 'Largest' },
  { label: 'Property type', show: (p) => text(p.subType) },
  { label: 'For', show: (p) => (p.listingFor === 'rent' ? 'Rent' : 'Sale') },
  { label: 'Bedrooms', show: (p) => text(p.bedrooms) },
  { label: 'Bathrooms', show: (p) => text(p.bathrooms) },
  { label: 'Balconies', show: (p) => text(p.balconies) },
  { label: 'Furnishing', show: (p) => text(p.furnishing) },
  { label: 'Facing', show: (p) => text(p.facing) },
  { label: 'Floor', show: (p) => (text(p.floorNumber) ? `${p.floorNumber}${text(p.totalFloors) ? ` of ${p.totalFloors}` : ''}` : text(p.totalFloors) && `${p.totalFloors} floors in all`) },
  { label: 'Construction', show: (p) => text(p.constructionStatus) },
  { label: 'Possession', show: (p) => text(p.possession) },
  { label: 'Ownership', show: (p) => text(p.ownershipType) },
  { label: 'Security deposit', show: (p) => text(p.securityDeposit) },
  { label: 'Project / society', show: (p) => text(p.projectName || p.societyName) },
  { label: 'Builder', show: (p) => text(p.builderName) },
  { label: 'Listed by', show: (p) => text(p.postedBy) },
  { label: 'RERA number', show: (p) => text(p.reraId) },
  { label: 'Photos', show: (p) => (p.photoCount ? String(p.photoCount) : null) },
  { label: 'Posted on', show: (p) => (p.publishedAt ? day(p.publishedAt) : null) },
]

// Index of the best value in a row, or -1 when there is no clear winner
// (fewer than two numbers, a tie, or sale and rent prices mixed)
const bestIndex = (row, properties) => {
  if (!row.number) return -1
  if (row.label.startsWith('Price') && new Set(properties.map((p) => p.listingFor)).size > 1) return -1
  const values = properties.map((p) => row.number(p))
  const known = values.filter((v) => v !== null && v !== undefined)
  if (known.length < 2) return -1
  const target = row.best === 'low' ? Math.min(...known) : Math.max(...known)
  return known.filter((v) => v === target).length === 1 ? values.indexOf(target) : -1
}

const LABEL = 'sticky left-0 z-10 bg-white w-32 sm:w-44 min-w-[8rem] sm:min-w-[11rem] px-3 sm:px-5 py-3.5 text-xs sm:text-sm font-semibold text-slate-500 text-left align-top border-r border-slate-100'
const CELL = 'px-4 sm:px-5 py-3.5 text-sm text-slate-800 align-top min-w-[13rem]'

// Up to three live listings side by side: /compare?ids=<id>,<id>,<id>
const Compare = () => {
  const [params, setParams] = useSearchParams()
  const ids = (params.get('ids') || '').split(',').filter(Boolean).slice(0, 3)
  const key = ids.join(',')
  const [properties, setProperties] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!key) {
      setProperties([])
      return undefined
    }
    let cancelled = false
    api
      .get(`/properties/compare?ids=${key}`)
      .then((res) => { if (!cancelled) { setProperties(res.properties); setError('') } })
      .catch((err) => { if (!cancelled) setError(err.message) })
    return () => { cancelled = true }
  }, [key])

  const remove = (id) => setParams({ ids: properties.filter((p) => p.id !== id).map((p) => p.id).join(',') }, { replace: true })

  const rows = properties ? ROWS.map((row) => ({ ...row, values: properties.map((p) => row.show(p) || null) })).filter((row) => row.values.some(Boolean)) : []
  const amenities = properties ? [...new Set(properties.flatMap((p) => p.amenities || []))].sort() : []
  const missing = properties ? ids.length - properties.length : 0

  return (
    <div className="w-full min-h-screen bg-slate-50 pt-36 pb-16">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
          <div>
            <h1 className="flex items-center gap-3 text-2xl sm:text-3xl font-bold" style={{ color: NAVY }}>
              <Scale size={26} />
              Compare properties
            </h1>
            <p className="text-slate-500 mt-1">See price, size and features side by side. The best value in a row is marked.</p>
          </div>
          <button type="button" onClick={() => window.history.back()} className="text-sm font-semibold hover:underline" style={{ color: BLUE }}>Go back</button>
        </div>

        {error && (
          <div role="alert" className="flex items-start gap-2 px-5 py-4 mb-6 rounded-2xl border border-red-200 bg-red-50 text-red-700 text-sm font-medium">
            <AlertCircle size={16} className="flex-shrink-0 mt-0.5" />
            Could not load the properties: {error}
          </div>
        )}
        {missing > 0 && (
          <p className="px-5 py-3 mb-6 rounded-2xl border border-amber-200 bg-amber-50 text-amber-800 text-sm font-medium">
            {missing === 1 ? 'One property is' : `${missing} properties are`} no longer available and {missing === 1 ? 'was' : 'were'} left out.
          </p>
        )}

        {!properties && !error && <div className="h-96 rounded-2xl bg-slate-100 animate-pulse" />}

        {properties && properties.length < 2 && (
          <div className="text-center py-16 bg-white rounded-2xl border border-slate-100 shadow-sm px-6">
            <Scale size={56} className="mx-auto text-slate-300 mb-4" />
            <h2 className="text-xl font-semibold text-slate-600 mb-2">Choose at least two properties</h2>
            <p className="text-slate-400 max-w-md mx-auto mb-6">Press "Compare" on two or three properties, on the search page or in your shortlist, then open the comparison.</p>
            <Link to="/account" className="inline-flex items-center gap-2 px-5 py-3 rounded-lg text-white text-sm font-semibold" style={{ backgroundColor: NAVY }}>
              Go to my shortlist
              <ArrowRight size={16} />
            </Link>
          </div>
        )}

        {properties && properties.length >= 2 && (
          <div className="relative bg-white rounded-2xl border border-slate-100 shadow-sm overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr className="border-b border-slate-100">
                  <th scope="col" className={LABEL}><span className="sr-only">Detail</span></th>
                  {properties.map((p) => (
                    <th key={p.id} scope="col" className={`${CELL} text-left font-normal`}>
                      <div className="relative h-36 rounded-xl overflow-hidden bg-slate-100 flex items-center justify-center text-slate-400 mb-3">
                        {p.coverThumb ? <img src={fileUrl(p.coverThumb)} alt={p.title} className="w-full h-full object-cover" /> : <ImageOff size={26} />}
                        <HeartButton propertyId={p.id} className="absolute top-2 right-2" />
                        <button onClick={() => remove(p.id)} aria-label={`Remove ${p.title} from the comparison`} title="Remove from comparison" className="absolute top-2 left-2 w-8 h-8 rounded-full bg-white/95 shadow-md flex items-center justify-center text-slate-600 hover:text-red-600">
                          <X size={16} />
                        </button>
                      </div>
                      <Link to={propertyLink(p)} className="font-bold text-base hover:underline break-words" style={{ color: NAVY }}>{p.title}</Link>
                      <p className="flex items-center gap-1.5 text-xs text-slate-500 mt-1"><MapPin size={12} className="flex-shrink-0" />{p.location}</p>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const best = bestIndex(row, properties)
                  return (
                    <tr key={row.label} className="border-b border-slate-50">
                      <th scope="row" className={LABEL}>{row.label}</th>
                      {row.values.map((value, i) => (
                        <td key={properties[i].id} className={`${CELL} ${row.label === 'Price' ? 'font-bold text-base' : ''}`} style={row.label === 'Price' ? { color: NAVY } : undefined}>
                          {value || <span className="text-slate-300">Not given</span>}
                          {i === best && <span className="ml-2 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700 whitespace-nowrap align-middle">{row.tag}</span>}
                        </td>
                      ))}
                    </tr>
                  )
                })}
                {amenities.length > 0 && (
                  <tr className="bg-slate-50 border-b border-slate-100">
                    <th scope="row" colSpan={properties.length + 1} className="sticky left-0 px-3 sm:px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-slate-400 text-left">Amenities</th>
                  </tr>
                )}
                {amenities.map((name) => (
                  <tr key={name} className="border-b border-slate-50">
                    <th scope="row" className={LABEL}>{name}</th>
                    {properties.map((p) => (
                      <td key={p.id} className={CELL}>
                        {(p.amenities || []).includes(name)
                          ? <><Check size={17} className="text-emerald-600" aria-hidden="true" /><span className="sr-only">Yes</span></>
                          : <><Minus size={17} className="text-slate-300" aria-hidden="true" /><span className="sr-only">No</span></>}
                      </td>
                    ))}
                  </tr>
                ))}
                <tr>
                  <th scope="row" className={LABEL}><span className="sr-only">Open</span></th>
                  {properties.map((p) => (
                    <td key={p.id} className={CELL}>
                      <Link to={propertyLink(p)} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-white text-sm font-semibold whitespace-nowrap" style={{ backgroundColor: NAVY }}>
                        View details
                        <ArrowRight size={15} />
                      </Link>
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}

export default Compare
