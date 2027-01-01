import React, { useState, useEffect, useContext } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  Search,
  MapPin,
  Home,
  Building2,
  Briefcase,
  Layers,
  Factory,
  Users,
  X,
  ChevronDown,
  ChevronRight,
  Bed,
  Bath,
  Maximize,
  Filter as FilterIcon,
  Clock,
  Check,
  ShieldCheck,
  Camera,
  ImageOff,
  AlertCircle,
  Bell,
  BellRing,
  Scale,
  Star,
} from 'lucide-react'
import api, { fileUrl } from '../lib/api'
import { useAuth } from '../context/AuthContext'
import { AppContext } from '../context/AppContext'
import { useLocations } from '../lib/locations'
import LocalityPicker from '../components/LocalityPicker'
import SearchShortcuts from '../components/SearchShortcuts'
import { readRecentSearches, rememberSearch, clearRecentSearches } from '../lib/recentSearches'
import HeartButton from '../components/HeartButton'
import { TYPES, SORTS, FILTERS, filtersFor, listOf, propertyLink, withType, readSentence } from '../lib/search'

const NAVY = '#193C06'
const BLUE = '#1E88E5'

const TYPE_ICONS = { buy: Home, rent: Briefcase, pg: Users, commercial: Building2, land: Layers, industrial: Factory }

// One-tap filters: [name in the address, value, label]
const QUICK_FILTERS = [
  ['since', '7', 'New Listings'],
  ['verified', '1', 'Verified'],
  ['photos', '1', 'With Photos'],
  ['rera', '1', 'RERA Number'],
  ['direct', '1', 'Direct from Owner'],
]
// Entrance directions many buyers who follow Vastu look for first; one tap ticks all three under Facing
const VASTU_FACING = ['East', 'North', 'North-East']
// Says back, in plain words, what was understood from a typed sentence
const rupeesShort = (n) => (n >= 1e7 ? `₹${Number((n / 1e7).toFixed(2))} Cr` : n >= 1e5 ? `₹${Number((n / 1e5).toFixed(2))} Lakh` : `₹${Number(n).toLocaleString('en-IN')}`)
const sentenceWords = (found) => {
  const spaced = (v) => String(v).replace(/,/g, ', ')
  const [low, high] = String(found.price || '').split('-').map((v) => Number(v) || 0)
  return [
    found.type && TYPES.find((t) => t.id === found.type)?.label,
    found.for && `for ${found.for}`,
    found.bedrooms && `${spaced(found.bedrooms)} BHK`,
    found.category && spaced(found.category),
    found.price && (low && high ? `${rupeesShort(low)} to ${rupeesShort(high)}` : high ? `up to ${rupeesShort(high)}` : `from ${rupeesShort(low)}`),
    found.locality,
    found.q,
    found.city,
    found.furnishing && spaced(found.furnishing).toLowerCase(),
    found.amenities && `with ${spaced(found.amenities).toLowerCase()}`,
    found.facing && `${spaced(found.facing)} facing`,
    found.verified && 'verified only',
    found.direct && 'direct from owner',
    found.photos && 'with photos',
  ].filter(Boolean).join(' · ')
}

const optionsOf = (filter, type, rentOrSale) =>
  typeof filter.options === 'function' ? filter.options(type, rentOrSale) : filter.options

const postedAgo = (date) => {
  const days = Math.floor((Date.now() - new Date(date)) / 86_400_000)
  if (days <= 0) return 'Today'
  if (days === 1) return 'Yesterday'
  if (days < 30) return `${days} days ago`
  return new Date(date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

const FilterSection = ({ title, children, isOpen, onToggle, badge }) => (
  <div className="border-b border-slate-100 last:border-b-0">
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={isOpen}
      className="w-full flex items-center justify-between py-4 px-5 text-left hover:bg-slate-50 transition-colors duration-200"
    >
      <span className="flex items-center gap-2 font-semibold text-sm" style={{ color: NAVY }}>
        {title}
        {badge > 0 && (
          <span
            className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold text-white"
            style={{ backgroundColor: BLUE }}
          >
            {badge}
          </span>
        )}
      </span>
      <ChevronRight
        size={18}
        className="transition-transform duration-200"
        style={{ color: NAVY, transform: isOpen ? 'rotate(90deg)' : 'rotate(0deg)' }}
      />
    </button>
    {isOpen && <div className="px-5 pb-4">{children}</div>}
  </div>
)

const CheckboxOption = ({ label, checked, onChange }) => (
  <label className="flex items-center gap-3 cursor-pointer group">
    <input type="checkbox" checked={checked} onChange={onChange} className="peer sr-only" />
    <span
      className={`relative w-5 h-5 flex-shrink-0 rounded border-2 transition-all duration-200 peer-focus-visible:ring-2 peer-focus-visible:ring-blue-300 ${
        checked ? 'bg-blue-500 border-blue-500' : 'border-slate-300 group-hover:border-blue-400'
      }`}
    >
      {checked && <Check size={12} className="text-white absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2" />}
    </span>
    <span className="text-sm text-slate-700">{label}</span>
  </label>
)

const Pill = ({ text, bg, color, icon: Icon }) => (
  <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-semibold" style={{ backgroundColor: bg, color }}>
    {Icon && <Icon size={11} />}
    {text}
  </span>
)

const PropertyCard = ({ property: p, compared, canCompare, onCompare }) => {
  const area = p.builtUpArea || p.superArea
  return (
    <Link
      to={propertyLink(p)}
      className="block bg-white rounded-2xl border border-slate-200 shadow-sm hover:shadow-lg transition-all duration-300 overflow-hidden"
    >
      <div className="flex flex-col md:flex-row">
        <div className="md:w-72 xl:w-80 flex-shrink-0 relative h-48 md:h-auto md:min-h-[13rem] bg-slate-100">
          {p.coverImage ? (
            <img src={fileUrl(p.coverImage)} alt={p.title} loading="lazy" className="absolute inset-0 w-full h-full object-cover" />
          ) : (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-400">
              <ImageOff size={28} />
              <span className="text-xs mt-2">No photos yet</span>
            </div>
          )}
          <span className="absolute bottom-3 right-3 px-2 py-1 rounded-full text-xs font-semibold bg-white/90 text-slate-700">{postedAgo(p.publishedAt)}</span>
          <HeartButton propertyId={p.id} className="absolute top-3 right-3" />
          {p.photoCount > 0 && (
            <span className="absolute bottom-3 left-3 flex items-center gap-1 px-2 py-1 rounded-full text-xs font-semibold bg-black/60 text-white">
              <Camera size={12} />
              {p.photoCount}
            </span>
          )}
        </div>

        <div className="flex-1 min-w-0 p-5">
          <div className="flex flex-wrap items-center gap-1.5 mb-2.5">
            {p.featured && <Pill text="Featured" bg="#FCD34D" color="#78350F" icon={Star} />}
            {p.verified && <Pill text="Verified" bg="#059669" color="#FFFFFF" icon={ShieldCheck} />}
            <Pill text={p.listingFor === 'rent' ? 'For Rent' : 'For Sale'} bg="#EFF6FF" color="#1D4ED8" />
            {p.priceDrop && <Pill text="Price reduced" bg="#D1FAE5" color="#047857" />}
            {p.hasRera && <Pill text="RERA number given" bg="#ECFDF5" color="#047857" icon={ShieldCheck} />}
            {p.constructionStatus && <Pill text={p.constructionStatus} bg="#F1F5F9" color="#334155" icon={Clock} />}
            {p.postedBy && <Pill text={`By ${p.postedBy}`} bg="#F1F5F9" color="#334155" />}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 sm:gap-4 mb-3">
            <div className="min-w-0">
              <h3 className="font-bold text-lg mb-1 break-words" style={{ color: NAVY }}>{p.title}</h3>
              <div className="flex items-center gap-1 text-sm text-slate-600">
                <MapPin size={14} className="flex-shrink-0" />
                {p.location}
              </div>
            </div>
            <div className="sm:text-right flex-shrink-0">
              <div className="font-bold text-xl whitespace-nowrap" style={{ color: NAVY }}>{p.priceDisplay}</div>
              {p.priceDrop && <div className="text-xs text-slate-400 line-through whitespace-nowrap">{p.priceDrop.wasDisplay}</div>}
              <div className="text-xs text-slate-500">{p.subType}{p.priceNegotiable ? ' · Negotiable' : ''}</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-sm text-slate-600 mb-4">
            {p.bedrooms && <span className="flex items-center gap-1.5"><Bed size={16} />{p.bedrooms} BHK</span>}
            {p.bathrooms && <span className="flex items-center gap-1.5"><Bath size={16} />{p.bathrooms} Baths</span>}
            {area && <span className="flex items-center gap-1.5"><Maximize size={16} />{area.toLocaleString('en-IN')} {p.areaUnit}</span>}
            {p.furnishing && <span>{p.furnishing}</span>}
          </div>

          <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
            <span className="flex items-center gap-1 text-sm font-semibold" style={{ color: BLUE }}>
              View Details
              <ChevronRight size={16} />
            </span>
            {/* Inside a link, so the click must not open the listing */}
            <button
              type="button"
              onClick={(e) => { e.preventDefault(); e.stopPropagation(); onCompare(p.id) }}
              disabled={!compared && !canCompare}
              aria-pressed={compared}
              title={!compared && !canCompare ? 'You can compare up to 3 properties' : 'Compare this property with others'}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors disabled:opacity-40 ${compared ? 'border-[#193C06] bg-[#193C06]/5 text-[#193C06]' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}
            >
              <Scale size={13} />
              {compared ? 'Added to compare' : 'Compare'}
            </button>
          </div>
        </div>
      </div>
    </Link>
  )
}

const Filter = () => {
  const { launchCities: LAUNCH_CITIES, localitiesOf } = useLocations()
  // The page address holds the whole search, so Back, refresh and shared links all work
  const [params, setParams] = useSearchParams()
  const address = params.toString()
  const type = params.get('type') || ''
  const city = params.get('city') || ''
  const page = Number(params.get('page')) || 1

  const [result, setResult] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const [others, setOthers] = useState([])
  const [liveCities, setLiveCities] = useState([])
  const [openSections, setOpenSections] = useState(() => Object.fromEntries(FILTERS.map((f) => [f.name, Boolean(f.open)])))
  const [showFilters, setShowFilters] = useState(false) // phones only
  const [text, setText] = useState(params.get('q') || '')

  const change = (update) => {
    const next = new URLSearchParams(params)
    update(next)
    next.delete('page')
    setParams(next, { preventScrollReset: true })
  }
  const setValue = (name, value) => change((next) => (value ? next.set(name, value) : next.delete(name)))
  const toggle = (name, value, single) => {
    const now = listOf(params, name)
    if (single) return setValue(name, now.includes(value) ? '' : value)
    return setValue(name, (now.includes(value) ? now.filter((v) => v !== value) : [...now, value]).join(','))
  }

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError('')
    api
      // "from=search" tells the server this is a person searching, for the team's search report
      .get(`/properties?${address}${address ? '&' : ''}from=search`)
      .then(async (data) => {
        if (cancelled) return
        setResult(data)
        // Nothing found: offer the newest listings of the same type instead
        const same = data.total === 0 ? await api.get(`/properties?type=${encodeURIComponent(new URLSearchParams(address).get('type') || '')}`).catch(() => null) : null
        if (!cancelled) setOthers(same?.properties.slice(0, 3) || [])
      })
      .catch((err) => { if (!cancelled) setError(err.message) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [address, retry])

  useEffect(() => {
    api.get('/properties/cities').then((d) => setLiveCities(d.cities.map((c) => c.name))).catch(() => {})
  }, [])

  // Follow the address when it changes from outside the box (menus, Back button)
  const addressText = params.get('q') || ''
  useEffect(() => setText(addressText), [addressText])
  // Search shortly after typing stops
  // A sentence such as "3 BHK in Sector 62 under 80 lakh" is not searched as text: the visitor
  // presses Enter (or the button) and it becomes filters (S1)
  const sentence = text.trim() !== addressText ? readSentence(text) : null
  const applySentence = (event) => {
    event?.preventDefault()
    const found = readSentence(text)
    if (!found) return setValue('q', text.trim())
    const next = new URLSearchParams()
    // Keep the kind of search the visitor was on unless the sentence names another
    next.set('type', found.type || type || 'buy')
    Object.entries(found).forEach(([name, value]) => { if (name !== 'type' && value) next.set(name, value) })
    setText(found.q || '')
    return setParams(next, { preventScrollReset: true })
  }
  useEffect(() => {
    if (text.trim() === addressText) return undefined
    // Wait for Enter when the text reads as a sentence with filters in it
    if (readSentence(text)) return undefined
    const timer = setTimeout(() => setValue('q', text.trim()), 500)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text])

  const cityOptions = [...new Set([...LAUNCH_CITIES, ...liveCities, ...(city ? [city] : [])])]
  const sections = filtersFor(type)

  // Every active choice as a removable chip
  const chips = [
    ...(city ? [{ title: 'City', label: city, remove: () => setValue('city', '') }] : []),
    ...listOf(params, 'locality').map((v) => ({ title: 'Locality', label: v, remove: () => toggle('locality', v) })),
    ...(addressText ? [{ title: 'Search', label: addressText, remove: () => setValue('q', '') }] : []),
    ...FILTERS.flatMap((f) => listOf(params, f.name).map((v) => {
      const known = optionsOf(f, type, params.get('for')).find((o) => o.value === v)
      return { title: f.title, label: f.label ? f.label(v) : known?.label || v, remove: () => toggle(f.name, v) }
    })),
    ...(params.get('verified') ? [{ title: 'Papers', label: 'Verified', remove: () => setValue('verified', '') }] : []),
    ...(params.get('direct') ? [{ title: 'Lister', label: 'Direct from owner', remove: () => setValue('direct', '') }] : []),
    ...(params.get('photos') ? [{ title: 'Photos', label: 'With photos', remove: () => setValue('photos', '') }] : []),
    ...(params.get('rera') ? [{ title: 'RERA', label: 'Number given', remove: () => setValue('rera', '') }] : []),
  ]
  const clearAll = () => setParams(type ? { type } : {})

  const total = result?.total ?? 0
  const pages = Math.max(1, Math.ceil(total / (result?.pageSize || 12)))
  const pageNumbers = [...new Set([1, page - 1, page, page + 1, pages])].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b)
  const goToPage = (n) => {
    const next = new URLSearchParams(params)
    if (n > 1) next.set('page', n)
    else next.delete('page')
    setParams(next)
    window.scrollTo(0, 0)
  }
  const first = (page - 1) * (result?.pageSize || 12) + 1

  /* ----- Compare: up to three properties, kept while browsing the results ----- */
  const [compareIds, setCompareIds] = useState(() => {
    try {
      return JSON.parse(sessionStorage.getItem('nnb_compare') || '[]').slice(0, 3)
    } catch {
      return []
    }
  })
  useEffect(() => {
    try {
      sessionStorage.setItem('nnb_compare', JSON.stringify(compareIds))
    } catch {
      // private browsing: the choice simply lasts until the page is left
    }
  }, [compareIds])
  const toggleCompare = (id) => setCompareIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : ids.length < 3 ? [...ids, id] : ids))
  const compareProps = (p) => ({ compared: compareIds.includes(p.id), canCompare: compareIds.length < 3, onCompare: toggleCompare })

  /* ----- Save this search ----- */
  const { user } = useAuth()
  const { openSignup } = useContext(AppContext)
  // The search without its page number and sort order, in a fixed order, as the server stores it
  const searchKey = new URLSearchParams(
    [...params.entries()].filter(([key, value]) => !['page', 'sort'].includes(key) && value.trim()).sort(([a], [b]) => a.localeCompare(b)),
  ).toString()
  const searchName = [TYPES.find((t) => t.id === type)?.label, ...chips.map((c) => c.label)].filter(Boolean).join(' · ').slice(0, 120)
  const [savedKeys, setSavedKeys] = useState([]) // searches this person has already saved

  /* ----- Recent and popular searches (F2.11) ----- */
  const [recent, setRecent] = useState(readRecentSearches)
  const [popular, setPopular] = useState([])
  // A search is remembered once the visitor has stayed on it for a few seconds and it has a filter beyond the type
  const hasFilters = chips.length > 0
  useEffect(() => {
    if (!hasFilters || !searchKey) return undefined
    const timer = setTimeout(() => setRecent(rememberSearch(searchKey, searchName)), 3000)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchKey, hasFilters])
  useEffect(() => {
    let cancelled = false
    api.get(`/properties/popular?type=${encodeURIComponent(type)}`).then((d) => { if (!cancelled) setPopular(d.popular) }).catch(() => {})
    return () => { cancelled = true }
  }, [type])
  const chosenLocalities = listOf(params, 'locality').map((v) => v.toLowerCase())
  const pickPopular = (place) => change((next) => {
    next.set('city', place.city)
    next.set('locality', place.locality)
  })
  const [saveState, setSaveState] = useState('') // '', 'saving' or an error message
  const [saveAfterLogin, setSaveAfterLogin] = useState(false)
  const [savedLoaded, setSavedLoaded] = useState(false)
  const userId = user?.id
  useEffect(() => {
    setSavedLoaded(false)
    if (!userId) {
      setSavedKeys([])
      return undefined
    }
    let cancelled = false
    api.get('/me/searches')
      .then((res) => { if (!cancelled) setSavedKeys(res.searches.map((s) => s.query)) })
      .catch(() => {})
      .finally(() => { if (!cancelled) setSavedLoaded(true) })
    return () => { cancelled = true }
  }, [userId])
  const isSaved = savedKeys.includes(searchKey)
  const saveSearch = async () => {
    if (!user) {
      setSaveAfterLogin(true)
      openSignup('login')
      return
    }
    setSaveState('saving')
    try {
      const { search } = await api.post('/me/searches', { name: searchName, query: searchKey })
      setSavedKeys((keys) => [...new Set([...keys, search.query])])
      setSaveState('')
    } catch (err) {
      setSaveState(err.message)
    }
  }
  // Carry on after sign-in
  useEffect(() => {
    if (!user || !saveAfterLogin || !savedLoaded) return
    setSaveAfterLogin(false)
    if (!isSaved) saveSearch()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, saveAfterLogin, savedLoaded])
  useEffect(() => setSaveState(''), [searchKey])

  return (
    <div className="w-full bg-white pt-32 min-h-screen">
      {/* Header */}
      <div className="bg-slate-50 border-b border-slate-200">
        <div className="max-w-8xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <h1 className="text-2xl sm:text-3xl font-bold" style={{ color: NAVY }}>Property Search</h1>
          <p className="text-slate-600 text-sm mt-1">
            {TYPES.find((t) => t.id === type)?.label || 'All properties'}{city ? ` in ${city}` : ''}
          </p>
          {chips.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {chips.map((chip) => (
                <button
                  key={`${chip.title}-${chip.label}`}
                  onClick={chip.remove}
                  aria-label={`Remove ${chip.title} ${chip.label}`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-white border border-slate-200 text-slate-700 hover:border-red-300 hover:bg-red-50 hover:text-red-600 transition-all duration-200 group"
                >
                  <span className="text-slate-500 group-hover:text-red-400">{chip.title}:</span>
                  <span>{chip.label}</span>
                  <X size={12} className="text-slate-400 group-hover:text-red-500" />
                </button>
              ))}
              <button onClick={clearAll} className="px-3 py-1.5 text-xs font-semibold hover:underline" style={{ color: BLUE }}>Clear all</button>
            </div>
          )}
        </div>
      </div>

      <div className="max-w-8xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <div className="flex flex-col lg:flex-row gap-6">
          {/* Filters */}
          <div className="lg:w-80 flex-shrink-0">
            <button
              onClick={() => setShowFilters((v) => !v)}
              aria-expanded={showFilters}
              className="lg:hidden w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-white text-sm font-semibold"
              style={{ backgroundColor: NAVY }}
            >
              <FilterIcon size={16} />
              {showFilters ? 'Hide filters' : `Filters${chips.length ? ` (${chips.length})` : ''}`}
            </button>

            <div className={`${showFilters ? 'block mt-4' : 'hidden'} lg:block bg-white rounded-2xl border border-slate-200 shadow-sm lg:sticky lg:top-32`}>
              <div className="p-5 border-b border-slate-100">
                <h2 className="font-semibold text-sm mb-4" style={{ color: NAVY }}>Property Type</h2>
                <div className="grid grid-cols-3 gap-2">
                  {TYPES.map(({ id, label }) => {
                    const Icon = TYPE_ICONS[id]
                    const active = type === id
                    return (
                      <button
                        key={id}
                        onClick={() => setParams(withType(params, active ? '' : id))}
                        aria-pressed={active}
                        className={`flex flex-col items-center gap-1.5 px-1 py-3 rounded-xl border-2 transition-all duration-200 ${
                          active ? 'border-blue-500 bg-blue-50' : 'border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <Icon size={20} style={{ color: active ? BLUE : '#64748B' }} />
                        <span className="text-[11px] font-medium text-center leading-tight" style={{ color: active ? NAVY : '#64748B' }}>{label}</span>
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="lg:max-h-[calc(100vh-330px)] lg:overflow-y-auto">
                <div className="p-5 border-b border-slate-100">
                  <h2 className="font-semibold text-sm mb-3" style={{ color: NAVY }}>Quick Filters</h2>
                  <div className="flex flex-wrap gap-2">
                    {QUICK_FILTERS.map(([name, value, label]) => {
                      const active = listOf(params, name).includes(value)
                      return (
                        <button
                          key={label}
                          onClick={() => toggle(name, value, true)}
                          aria-pressed={active}
                          className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-all duration-200 ${
                            active ? 'border-[#1E88E5] bg-blue-50 text-[#1E88E5]' : 'border-slate-200 text-slate-600 hover:border-[#1E88E5] hover:text-[#1E88E5]'
                          }`}
                        >
                          {label}
                        </button>
                      )
                    })}
                    {type !== 'pg' && type !== 'industrial' && (() => {
                      const now = listOf(params, 'facing')
                      const active = now.length === VASTU_FACING.length && VASTU_FACING.every((v) => now.includes(v))
                      return (
                        <button
                          onClick={() => setValue('facing', active ? '' : VASTU_FACING.join(','))}
                          aria-pressed={active}
                          title="Homes whose entrance faces East, North or North-East"
                          className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-all duration-200 ${
                            active ? 'border-[#1E88E5] bg-blue-50 text-[#1E88E5]' : 'border-slate-200 text-slate-600 hover:border-[#1E88E5] hover:text-[#1E88E5]'
                          }`}
                        >
                          Vastu-friendly Facing
                        </button>
                      )
                    })()}
                  </div>
                </div>

                {sections.map((f) => {
                  const chosen = listOf(params, f.name)
                  return (
                    <FilterSection
                      key={f.name}
                      title={f.title}
                      isOpen={openSections[f.name]}
                      onToggle={() => setOpenSections((prev) => ({ ...prev, [f.name]: !prev[f.name] }))}
                      badge={chosen.length}
                    >
                      <div className="space-y-3">
                        {optionsOf(f, type, params.get('for')).map((o) => (
                          <CheckboxOption key={o.value} label={o.label} checked={chosen.includes(o.value)} onChange={() => toggle(f.name, o.value, f.single)} />
                        ))}
                      </div>
                    </FilterSection>
                  )
                })}
              </div>
            </div>
          </div>

          {/* Results */}
          <div className="flex-1 min-w-0">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 mb-4">
              <div className="flex flex-col sm:flex-row gap-4">
                <form onSubmit={applySentence} className="flex-1 relative">
                  <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    aria-label="Search by sector, locality or project, or describe what you want"
                    placeholder="Sector or project, or type: 3 BHK in Sector 62 under 80 lakh"
                    className="w-full pl-12 pr-4 py-3 rounded-xl border border-slate-200 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none transition-all duration-200"
                  />
                  {sentence && (
                    <button type="submit" className="absolute right-2 top-1/2 -translate-y-1/2 px-3 py-1.5 rounded-lg text-white text-xs font-semibold bg-[#193C06]">Search</button>
                  )}
                </form>
                <div className="relative">
                  <MapPin size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                  <select
                    value={city}
                    onChange={(e) => change((next) => {
                      // Localities belong to a city, so a new city starts without them
                      if (e.target.value) next.set('city', e.target.value)
                      else next.delete('city')
                      next.delete('locality')
                    })}
                    aria-label="City"
                    className="w-full pl-12 pr-10 py-3 rounded-xl border border-slate-200 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none transition-all duration-200 appearance-none bg-white sm:min-w-[200px]"
                  >
                    <option value="">All Cities</option>
                    {cityOptions.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                  <ChevronDown size={16} className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                </div>
                <LocalityPicker
                  options={localitiesOf(city)}
                  selected={listOf(params, 'locality')}
                  onToggle={(name) => toggle('locality', name)}
                  onClear={() => setValue('locality', '')}
                />
              </div>
            </div>

            {sentence ? (
              <p className="-mt-2 mb-4 px-1 text-sm text-slate-600" role="status">
                Press <span className="font-semibold">Enter</span> to search for: <span className="font-semibold text-slate-800">{sentenceWords(sentence)}</span>
              </p>
            ) : !text && chips.length === 0 && (
              <p className="-mt-2 mb-4 px-1 text-xs text-slate-400">Tip: you can type what you want in plain words, for example "3 BHK flat in Sector 62 under 80 lakh with parking", and press Enter.</p>
            )}

            <SearchShortcuts
              recent={recent.filter((r) => r.query !== searchKey)}
              onClearRecent={() => setRecent(clearRecentSearches())}
              popular={popular.filter((p) => !(p.city.toLowerCase() === city.toLowerCase() && chosenLocalities.includes(p.locality.toLowerCase())))}
              onPickPopular={pickPopular}
            />

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
              <p className="text-slate-600 text-sm" aria-live="polite">
                {!result && loading ? 'Searching...' : total === 0 ? 'No matching properties' : (
                  <>Showing <span className="font-semibold" style={{ color: NAVY }}>{first} - {Math.min(first + (result?.properties.length || 1) - 1, total)}</span> of <span className="font-semibold" style={{ color: NAVY }}>{total}</span> {total === 1 ? 'property' : 'properties'}</>
                )}
              </p>
              <div className="flex flex-wrap items-center gap-3">
              {searchKey && (isSaved ? (
                <Link to="/account?tab=searches" className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-sm font-semibold">
                  <BellRing size={15} />
                  Search saved
                </Link>
              ) : (
                <button type="button" onClick={saveSearch} disabled={saveState === 'saving'} title="Get an email when new properties match this search" className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm font-semibold hover:border-[#1E88E5] transition-colors disabled:opacity-60" style={{ color: NAVY }}>
                  <Bell size={15} />
                  {saveState === 'saving' ? 'Saving...' : 'Save this search'}
                </button>
              ))}
              <label className="flex items-center gap-2 text-sm text-slate-600">
                Sort by:
                <select
                  value={params.get('sort') || 'newest'}
                  onChange={(e) => setValue('sort', e.target.value === 'newest' ? '' : e.target.value)}
                  className="text-sm font-medium border border-slate-200 rounded-lg px-3 py-2 bg-white focus:outline-none focus:border-blue-500 cursor-pointer"
                  style={{ color: NAVY }}
                >
                  {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                </select>
              </label>
              </div>
            {saveState && saveState !== 'saving' && (
              <p role="alert" className="flex items-center gap-2 text-sm font-medium text-red-600 mb-4">
                <AlertCircle size={15} />
                {saveState}
              </p>
            )}
            </div>

            {error && (
              <div className="flex flex-wrap items-center gap-3 px-5 py-4 mb-6 rounded-2xl border border-red-200 bg-red-50 text-red-700 text-sm font-medium">
                <AlertCircle size={18} />
                {error}
                <button onClick={() => setRetry((n) => n + 1)} className="font-semibold underline">Try again</button>
              </div>
            )}

            {!result && loading && (
              <div className="space-y-4">
                {[1, 2, 3].map((n) => <div key={n} className="h-52 rounded-2xl bg-slate-100 animate-pulse" />)}
              </div>
            )}

            {!error && result && (
              <div className={`space-y-4 transition-opacity duration-200 ${loading ? 'opacity-50' : ''}`}>
                {result.properties.map((p) => <PropertyCard key={p.id} property={p} {...compareProps(p)} />)}
              </div>
            )}

            {!error && !loading && result && result.properties.length === 0 && (
              <>
                <div className="text-center py-12">
                  <div className="w-20 h-20 mx-auto mb-4 rounded-full bg-slate-100 flex items-center justify-center">
                    <Search size={32} className="text-slate-400" />
                  </div>
                  <h2 className="text-xl font-semibold mb-2" style={{ color: NAVY }}>No properties match this search</h2>
                  <p className="text-slate-600 mb-4">
                    {chips.length ? 'Remove one of the filters at the top of the page, or clear them all.' : 'New properties are added often. Please check again soon.'}
                  </p>
                  {chips.length > 0 && (
                    <button onClick={clearAll} className="px-6 py-2 rounded-lg font-medium text-white transition-all duration-200 hover:shadow-md" style={{ backgroundColor: BLUE }}>
                      Clear All Filters
                    </button>
                  )}
                </div>
                {others.length > 0 && (
                  <div>
                    <h2 className="text-lg font-bold mb-4" style={{ color: NAVY }}>Other properties you may like</h2>
                    <div className="space-y-4">{others.map((p) => <PropertyCard key={p.id} property={p} {...compareProps(p)} />)}</div>
                  </div>
                )}
              </>
            )}

            {pages > 1 && !error && (
              <nav aria-label="Pages" className="flex items-center justify-center gap-2 mt-8">
                <button onClick={() => goToPage(page - 1)} disabled={page <= 1} aria-label="Previous page" className="w-10 h-10 rounded-lg border border-slate-200 flex items-center justify-center text-slate-700 hover:border-slate-300 disabled:opacity-40">
                  <ChevronRight size={20} className="rotate-180" />
                </button>
                {pageNumbers.map((n, i) => (
                  <React.Fragment key={n}>
                    {i > 0 && n - pageNumbers[i - 1] > 1 && <span className="px-1 text-slate-400">...</span>}
                    <button
                      onClick={() => goToPage(n)}
                      aria-current={n === page ? 'page' : undefined}
                      className={`w-10 h-10 rounded-lg font-medium ${n === page ? 'text-white' : 'border border-slate-200 text-slate-700 hover:border-slate-300'}`}
                      style={n === page ? { backgroundColor: NAVY } : undefined}
                    >
                      {n}
                    </button>
                  </React.Fragment>
                ))}
                <button onClick={() => goToPage(page + 1)} disabled={page >= pages} aria-label="Next page" className="w-10 h-10 rounded-lg border border-slate-200 flex items-center justify-center text-slate-700 hover:border-slate-300 disabled:opacity-40">
                  <ChevronRight size={20} />
                </button>
              </nav>
            )}
          </div>
        </div>
      </div>

      {compareIds.length > 0 && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-2rem)] max-w-xl flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 rounded-2xl bg-slate-900 text-white shadow-2xl">
          <p className="text-sm font-medium">
            {compareIds.length} of 3 selected{compareIds.length < 2 ? '. Add one more to compare.' : ''}
          </p>
          <div className="flex gap-2">
            <button onClick={() => setCompareIds([])} className="px-4 py-2 rounded-lg border border-white/30 text-sm font-semibold hover:bg-white/10">Clear</button>
            {compareIds.length >= 2 ? (
              <Link to={`/compare?ids=${compareIds.join(',')}`} className="flex items-center gap-2 px-4 py-2 rounded-lg bg-white text-slate-900 text-sm font-semibold">
                <Scale size={15} />
                Compare
              </Link>
            ) : (
              <span className="flex items-center gap-2 px-4 py-2 rounded-lg bg-white/40 text-slate-900 text-sm font-semibold cursor-not-allowed">
                <Scale size={15} />
                Compare
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export default Filter
