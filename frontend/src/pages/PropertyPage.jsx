import React, { useState, useEffect, useMemo } from 'react'
import { RatingLine } from '../components/Stars'
import ShareButton from '../components/ShareButton'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import {
  MapPin,
  Building2,
  Bed,
  Bath,
  Maximize,
  Calendar,
  CheckCircle2,
  ShieldCheck,
  Printer,
  Handshake,
  Dumbbell,
  Trees,
  Car,
  Waves,
  Users,
  Wifi,
  Camera,
  Zap,
  Droplets,
  Compass,
  Route,
  Fence,
  Layers,
  Sofa,
  Landmark,
  Wallet,
  Ruler,
  User,
  Flame,
  EyeOff,
  TrendingDown,
  Check,
} from 'lucide-react'
import { highlightsOf } from '../lib/highlights'
import api, { fileUrl } from '../lib/api'
import { setSeo } from '../lib/seo'
import { FloorPlans, VideoTour, VirtualTour } from '../components/ListingMedia'
import PriceHistory from '../components/PriceHistory'
import PriceMeter from '../components/PriceMeter'
import FacingCompass, { isKnownFacing, VASTU_PREFERRED } from '../components/FacingCompass'
import { TYPES, areaText, formatMoney, idFromLink, projectLink, propertyLink } from '../lib/search'
import Gallery from '../components/Gallery'
import PropertyCard from '../components/PropertyCard'
import ContactPanel from '../components/ContactPanel'
import HeartButton from '../components/HeartButton'
import VisitPanel from '../components/VisitPanel'

const NAVY = '#193C06'
const BLUE = '#1E88E5'

const typeOf = (p) => (p.category === 'residential' ? (p.listingFor === 'rent' ? 'rent' : 'buy') : p.category)

const AMENITY_ICONS = [
  [/pool/i, Waves], [/gym/i, Dumbbell], [/club|hall/i, Users], [/park\/|garden|green/i, Trees], [/parking/i, Car],
  [/security|intercom|gated/i, ShieldCheck], [/wifi|internet/i, Wifi], [/cctv/i, Camera], [/power|electric/i, Zap],
  [/water/i, Droplets], [/fire|gas/i, Flame],
]
const amenityIcon = (name) => AMENITY_ICONS.find(([re]) => re.test(name))?.[1] || CheckCircle2

// Six headline facts for each kind of property; the ones the owner left empty are skipped
const headline = (p) => {
  const d = p.details || {}
  const area = [Maximize, 'Area', areaText(p)]
  const type = [Building2, 'Type', p.subType]
  const possession = [Calendar, 'Possession', p.possession]
  const furnishing = [Sofa, 'Furnishing', p.furnishing]
  const parking = [Car, 'Parking', d.numberOfParking]
  const floor = [Layers, 'Floor', p.floorNumber]
  const lists = {
    residential: [[Bed, 'Bedrooms', p.bedrooms], [Bath, 'Bathrooms', p.bathrooms], area, type, furnishing, possession, floor, parking],
    pg: [type, furnishing, [Wallet, 'Security deposit', p.securityDeposit && `₹${p.securityDeposit}`], possession, [Bath, 'Bathrooms', p.bathrooms], area, floor],
    commercial: [area, type, floor, furnishing, parking, possession],
    land: [area, type, [Ruler, 'Plot size', [d.plotLength, d.plotBreadth].filter(Boolean).join(' x ')], [Compass, 'Facing', p.facing], [Route, 'Road width', d.roadWidth], [Landmark, 'Ownership', p.ownershipType], possession],
    industrial: [area, type, [Zap, 'Power load', d.powerLoad], [Ruler, 'Ceiling height', d.ceilingHeight], possession, parking, floor],
  }
  return lists[p.category].filter(([, , value]) => value).slice(0, 6)
}

const yes = (value) => (value === true ? 'Yes' : value)
const specifications = (p) => {
  const d = p.details || {}
  const unit = p.areaUnit
  return [
    ['Property type', p.subType],
    ['Super area', p.superArea && `${p.superArea.toLocaleString('en-IN')} ${unit}`],
    ['Built-up area', p.builtUpArea && `${p.builtUpArea.toLocaleString('en-IN')} ${unit}`],
    ['Bedrooms', p.bedrooms], ['Bathrooms', p.bathrooms], ['Balconies', p.balconies],
    ['Study room', yes(d.studyRoom)], ['Pooja room', yes(d.poojaRoom)], ['Servant room', yes(d.servantRoom)],
    ['Plot length', d.plotLength], ['Plot breadth', d.plotBreadth], ['Road width', d.roadWidth],
    ['Boundary wall', yes(d.boundaryWall)], ['Corner plot', yes(d.cornerPlot)],
    ['Power load', d.powerLoad], ['Ceiling height', d.ceilingHeight], ['Loading dock', yes(d.loadingDock)],
    ['Floor', p.floorNumber && (p.totalFloors ? `${p.floorNumber} of ${p.totalFloors}` : p.floorNumber)],
    ['Facing', p.facing], ['Furnishing', p.furnishing],
    ['Parking spaces', d.numberOfParking], ['Parking type', Array.isArray(d.parkingType) ? d.parkingType.join(', ') : ''],
    ['Possession', p.possession], ['Construction status', p.constructionStatus], ['Ownership', p.ownershipType], ['Sale type', p.saleType],
    ['Security deposit', p.securityDeposit && `₹${p.securityDeposit}`],
    ['Available from', /^\d{4}-\d{2}-\d{2}$/.test(d.availableFrom || '') && (d.availableFrom <= new Date().toISOString().slice(0, 10) ? 'Now' : new Date(`${d.availableFrom}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }))],
    ['Preferred tenants', Array.isArray(d.preferredTenants) ? d.preferredTenants.join(', ') : ''],
    ['Shortest stay', /^\d{1,3}$/.test(String(d.minimumLease || '')) && (Number(d.minimumLease) % 12 === 0 ? `${Number(d.minimumLease) / 12} ${Number(d.minimumLease) === 12 ? 'year' : 'years'}` : `${d.minimumLease} months`)],
    ['Maintenance', d.maintenancePerSqFt && `₹${d.maintenancePerSqFt} per sq.ft`], ['GST', d.gst],
    ['Power connection', d.powerConnection], ['Water connection', d.waterConnection],
    ['Project', p.projectName], ['Builder', p.builderName], ['Society', p.societyName], ['RERA ID', p.reraId],
  ].filter(([, value]) => value)
}

const SectionCard = ({ title, eyebrow, children }) => (
  <section className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6 sm:p-7">
    <span className="text-xs font-bold tracking-wider uppercase" style={{ color: BLUE }}>{eyebrow}</span>
    <h2 className="text-xl sm:text-2xl font-bold mt-1 mb-5" style={{ color: NAVY }}>{title}</h2>
    {children}
  </section>
)

const Slider = ({ label, value, display, ...range }) => (
  <label className="block">
    <span className="flex items-center justify-between mb-2">
      <span className="text-xs font-semibold text-slate-500">{label}</span>
      <span className="text-sm font-bold" style={{ color: NAVY }}>{display}</span>
    </span>
    <input type="range" value={value} className="w-full accent-[#1E88E5]" {...range} />
  </label>
)

const EmiCalculator = ({ price }) => {
  // Banks usually lend up to about 80% of the price, so that is the starting amount
  const step = price > 10_000_000 ? 500_000 : 50_000
  const [loan, setLoan] = useState(Math.max(step, Math.round((price * 0.8) / step) * step))
  const [rate, setRate] = useState(8.5)
  const [years, setYears] = useState(20)
  const emi = useMemo(() => {
    const monthly = rate / 1200
    const growth = (1 + monthly) ** (years * 12)
    return (loan * monthly * growth) / (growth - 1)
  }, [loan, rate, years])

  return (
    <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6">
      <h2 className="font-bold text-base mb-5" style={{ color: NAVY }}>EMI Calculator</h2>
      <div className="space-y-5">
        <Slider label="Loan Amount" value={loan} display={formatMoney(loan)} min={step} max={Math.max(step, Math.ceil(price / step) * step)} step={step} onChange={(e) => setLoan(Number(e.target.value))} />
        <Slider label="Interest Rate" value={rate} display={`${rate}%`} min="6" max="15" step="0.1" onChange={(e) => setRate(Number(e.target.value))} />
        <Slider label="Tenure" value={years} display={`${years} yrs`} min="5" max="30" step="1" onChange={(e) => setYears(Number(e.target.value))} />
      </div>
      <div className="mt-6 pt-5 border-t border-slate-100 text-center">
        <p className="text-xs text-slate-500 mb-1">Estimated Monthly EMI</p>
        <p className="text-2xl font-bold" style={{ color: BLUE }}>₹{Math.round(emi).toLocaleString('en-IN')}</p>
        <p className="text-[11px] text-slate-400 mt-2">An estimate only. Your bank decides the final rate and amount.</p>
      </div>
    </div>
  )
}

const Message = ({ title, text }) => (
  <div className="w-full min-h-screen bg-slate-50 flex items-center justify-center pt-20 px-4">
    <div className="text-center max-w-md">
      <h1 className="text-2xl font-bold mb-3" style={{ color: NAVY }}>{title}</h1>
      <p className="text-slate-500 mb-6">{text}</p>
      <Link to="/filter" className="inline-block px-6 py-3 rounded-lg text-white font-semibold bg-[#193C06] hover:bg-[#0f2604] transition-colors">Browse properties</Link>
    </div>
  </div>
)

// The page of one listing, for every kind of property. Only what the owner entered is shown.
const PropertyPage = () => {
  const id = idFromLink(useParams().id)
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [property, setProperty] = useState(null)
  const [similar, setSimilar] = useState([])
  const [error, setError] = useState(null)

  useEffect(() => {
    let cancelled = false
    setProperty(null)
    setSimilar([])
    setError(null)
    window.scrollTo(0, 0)
    api
      .get(`/properties/${encodeURIComponent(id)}`)
      .then((data) => { if (!cancelled) setProperty(data.property) })
      .catch((err) => { if (!cancelled) setError(err) })
    api.get(`/properties/${encodeURIComponent(id)}/similar`).then((data) => { if (!cancelled) setSimilar(data.properties) }).catch(() => {})
    return () => { cancelled = true }
  }, [id])

  // Old or shortened links are corrected to the full address of the listing
  useEffect(() => {
    if (property && propertyLink(property) !== pathname) navigate(propertyLink(property), { replace: true })
  }, [property, pathname, navigate])

  useEffect(() => {
    if (!property) return undefined
    const p = property
    const kind = [p.bedrooms && `${p.bedrooms} BHK`, p.subType].filter(Boolean).join(' ')
    const purpose = p.listingFor === 'rent' ? 'for rent' : 'for sale'
    const cover = p.images?.[0]?.url
    setSeo({
      title: `${p.title} - ${p.priceDisplay}`,
      description: `${kind || 'Property'} ${purpose} in ${p.location}${areaText(p) ? `, ${areaText(p)}` : ''}. Price ${p.priceDisplay}. See photos and details and contact the lister directly on Nestnbest.`,
      image: cover ? new URL(fileUrl(cover), window.location.origin).href : undefined,
      noindex: p.status !== 'live',
      listingId: p.id,
    })
    return undefined
  }, [property])

  if (error) {
    return error.status === 404
      ? <Message title="This property is no longer available" text="It may have been sold, rented or removed by the owner." />
      : <Message title="The property could not be loaded" text={error.message} />
  }
  if (!property) {
    return (
      <div className="w-full bg-slate-50 pt-32 min-h-screen">
        <div className="max-w-8xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6 animate-pulse">
          <div className="h-[280px] sm:h-[420px] rounded-2xl bg-slate-200" />
          <div className="h-48 rounded-2xl bg-slate-200" />
        </div>
      </div>
    )
  }

  const p = property
  // Floor plan drawings are shown in their own section, not among the photos
  const floorPlans = (p.images || []).filter((img) => img.category === 'floorPlan')
  const photos = (p.images || []).filter((img) => img.category !== 'floorPlan')
  const type = typeOf(p)
  const area = p.builtUpArea || p.superArea
  const facts = headline(p)
  const highlights = highlightsOf(p)
  const mapQuery = [p.locality, p.city, p.state, p.pincode].filter(Boolean).join(', ')
  const listedBy = { owner: 'Owner', builder: 'Builder', consultant: 'Consultant' }[p.lister.role] || 'Nestnbest'

  return (
    <div className="w-full bg-slate-50 pt-28 print:pt-0 print:bg-white">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="bg-white border-b border-slate-100">
        <div className="max-w-8xl mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex items-center gap-2 text-sm text-slate-500 min-w-0">
          <Link to="/" className="hover:text-[#1E88E5]">Home</Link>
          <span>›</span>
          <Link to={`/filter?type=${type}`} className="hover:text-[#1E88E5] whitespace-nowrap">{TYPES.find((t) => t.id === type).label}</Link>
          {p.city && (
            <>
              <span>›</span>
              <Link to={`/filter?${new URLSearchParams({ type, city: p.city })}`} className="hover:text-[#1E88E5] whitespace-nowrap">{p.city}</Link>
            </>
          )}
          <span className="hidden sm:inline">›</span>
          <span className="hidden sm:inline font-medium truncate" style={{ color: NAVY }}>{p.title}</span>
        </div>
      </nav>

      <div className="max-w-8xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {p.status !== 'live' && (
          <div className="flex items-start gap-3 px-5 py-4 rounded-2xl border border-amber-200 bg-amber-50 text-amber-800 text-sm font-medium">
            <EyeOff size={18} className="flex-shrink-0 mt-0.5" />
            This listing is not live ({p.status.replace('_', ' ')}). Only you and the Nestnbest team can see this page.
          </div>
        )}

        <Gallery key={p.id} images={photos.length ? photos : p.images} title={p.title} badge={p.listingFor === 'rent' ? 'For Rent' : 'For Sale'} />

        {/* Title and price */}
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6 sm:p-7">
          <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-5">
            <div className="min-w-0">
              <h1 className="text-2xl sm:text-3xl font-bold break-words" style={{ color: NAVY }}>{p.title}</h1>
              {p.lister.role === 'owner' && (
                <p className="inline-flex items-center gap-1.5 mt-2 mr-2 px-3 py-1 rounded-full bg-blue-50 border border-blue-200 text-[#1E88E5] text-xs font-semibold">
                  <Handshake size={13} /> Direct from the owner: no brokerage
                </p>
              )}
              {p.verified && (
                <p className="inline-flex items-center gap-1.5 mt-2 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold">
                  <ShieldCheck size={13} /> Verified: ownership papers checked by Nestnbest
                </p>
              )}
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-slate-500 mt-3">
                <span className="flex items-center gap-1.5"><MapPin size={14} />{p.location}{p.pincode && p.location !== p.pincode ? ` - ${p.pincode}` : ''}</span>
                {p.builderName && <span className="flex items-center gap-1.5"><Building2 size={14} />{p.builderName}</span>}
                {p.project && <Link to={projectLink(p.project)} className="flex items-center gap-1.5 font-semibold hover:underline" style={{ color: BLUE }}><Building2 size={14} />Part of {p.project.name}</Link>}
                {p.reraId && <span className="flex items-center gap-1.5"><ShieldCheck size={14} />RERA: {p.reraId}</span>}
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between lg:justify-end gap-4 flex-shrink-0">
              <div className="lg:text-right">
                <p className="text-2xl font-bold" style={{ color: NAVY }}>{p.priceDisplay}</p>
                {p.priceDrop && (
                  <p className="flex items-center lg:justify-end gap-2 mt-1 text-sm">
                    <span className="text-slate-400 line-through">{p.priceDrop.wasDisplay}</span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-xs font-bold">
                      <TrendingDown size={13} /> Price reduced{p.priceDrop.percent >= 1 ? ` ${p.priceDrop.percent}%` : ''}
                    </span>
                  </p>
                )}
                <p className="text-slate-500 text-xs mt-0.5">
                  {[p.listingFor === 'sale' && area && `₹${Math.round(p.priceAmount / area).toLocaleString('en-IN')} per ${p.areaUnit}`, p.priceNegotiable && 'Negotiable'].filter(Boolean).join(' · ')}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 flex-shrink-0 no-print">
                {p.status === 'live' && <HeartButton propertyId={p.id} variant="pill" />}
                <button type="button" onClick={() => window.print()} title="Print this listing or save it as a PDF"
                  className="flex items-center gap-2 px-4 h-11 rounded-full border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50 transition-colors">
                  <Printer size={16} />
                  Print
                </button>
                <ShareButton
                  title={p.title}
                  text={`${p.title} - ${p.priceDisplay}, ${p.location}. See it on Nestnbest:`}
                  className="flex items-center gap-2 px-4 h-11 rounded-full border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50 transition-colors"
                />
              </div>
            </div>
          </div>
          {facts.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3 mt-6 pt-6 border-t border-slate-100">
              {facts.map(([Icon, label, value]) => (
                <div key={label} className="flex items-center gap-3 px-3 sm:px-4 py-3.5 rounded-xl bg-slate-50 border border-slate-100">
                  <span className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0" style={{ backgroundColor: 'rgba(30,136,229,0.1)' }}>
                    <Icon size={17} style={{ color: BLUE }} />
                  </span>
                  <div className="min-w-0">
                    <div className="font-bold text-sm leading-tight break-words" style={{ color: NAVY }}>{value}</div>
                    <div className="text-slate-500 text-xs leading-tight mt-0.5">{label}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6 min-w-0">
            {(p.description || highlights.length > 0) && (
              <SectionCard eyebrow="Overview" title="About this property">
                {highlights.length > 0 && (
                  <ul data-highlights aria-label="Highlights" className={`flex flex-wrap gap-2 ${p.description ? 'mb-5' : ''}`}>
                    {highlights.map((label) => (
                      <li key={label} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-50 border border-emerald-100 text-sm font-medium text-emerald-800">
                        <Check size={14} className="flex-shrink-0" />
                        {label}
                      </li>
                    ))}
                  </ul>
                )}
                {p.description && <p className="text-slate-600 leading-relaxed whitespace-pre-line break-words">{p.description}</p>}
              </SectionCard>
            )}

            <SectionCard eyebrow="Specifications" title="Property details">
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-10">
                {specifications(p).map(([label, value]) => (
                  <div key={label} className="flex items-start justify-between gap-4 py-3 border-b border-slate-100 text-sm">
                    <dt className="text-slate-500">{label}</dt>
                    <dd className="font-semibold text-right break-words min-w-0" style={{ color: NAVY }}>{value}</dd>
                  </div>
                ))}
              </dl>
            </SectionCard>

            {p.amenities.length > 0 && (
              <SectionCard eyebrow="Amenities" title="What this property offers">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                  {p.amenities.map((name) => {
                    const Icon = amenityIcon(name)
                    return (
                      <div key={name} className="flex items-center gap-3 px-3 py-3 rounded-xl bg-slate-50 border border-slate-100">
                        <span className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0" style={{ backgroundColor: 'rgba(25,60,6,0.08)' }}>
                          <Icon size={16} style={{ color: NAVY }} />
                        </span>
                        <span className="text-sm font-medium text-slate-700">{name}</span>
                      </div>
                    )
                  })}
                </div>
              </SectionCard>
            )}

            {isKnownFacing(p.facing) && (
              <SectionCard eyebrow="Direction" title={`${p.facing}-facing`}>
                <div className="flex items-center gap-5">
                  <FacingCompass facing={p.facing} />
                  <div className="min-w-0 text-sm text-slate-600 leading-relaxed">
                    <p>The main entrance faces <span className="font-semibold text-slate-800">{p.facing}</span>, as given by the lister.</p>
                    {VASTU_PREFERRED.includes(p.facing) && <p className="mt-1.5">East, North and North-East are the directions many buyers who follow Vastu look for first.</p>}
                    <p className="mt-1.5 text-xs text-slate-400">Check the direction yourself on your visit: a phone compass at the main door is enough.</p>
                  </div>
                </div>
              </SectionCard>
            )}

            {p.priceCheck && (
              <SectionCard eyebrow="Price" title="Is the price fair?">
                <PriceMeter check={p.priceCheck} rent={p.listingFor === 'rent'} />
              </SectionCard>
            )}

            {p.visitFeedback?.count > 0 && (
              <SectionCard eyebrow="Visitors" title="Does it match the listing?">
                <p className="text-sm text-slate-600">
                  {p.visitFeedback.count === 1 ? '1 person who visited this property has' : `${p.visitFeedback.count} people who visited this property have`} told us whether it matched its photos and details.
                </p>
                <div className="flex flex-wrap gap-2 mt-3">
                  {[['yes', 'Matched', 'bg-emerald-50 text-emerald-700 border-emerald-200'], ['partly', 'Partly matched', 'bg-amber-50 text-amber-700 border-amber-200'], ['no', 'Did not match', 'bg-red-50 text-red-700 border-red-200']]
                    .filter(([key]) => p.visitFeedback[key] > 0)
                    .map(([key, label, className]) => (
                      <span key={key} className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full border text-sm font-semibold ${className}`}>{label}<span>{p.visitFeedback[key]}</span></span>
                    ))}
                </div>
              </SectionCard>
            )}

            {p.priceHistory?.length > 1 && (
              <SectionCard eyebrow="Price" title="Price history">
                <PriceHistory history={p.priceHistory} />
              </SectionCard>
            )}

            {p.videoId && (
              <div className="no-print">
                <SectionCard eyebrow="Video" title="Video tour">
                  <VideoTour key={p.videoId} videoId={p.videoId} title={p.title} />
                </SectionCard>
              </div>
            )}

            {p.tourUrl && (
              <div className="no-print">
                <SectionCard eyebrow="360°" title="360° tour">
                  <VirtualTour key={p.tourUrl} url={p.tourUrl} title={p.title} />
                </SectionCard>
              </div>
            )}

            {photos.length > 0 && floorPlans.length > 0 && (
              <SectionCard eyebrow="Layout" title={floorPlans.length === 1 ? 'Floor plan' : 'Floor plans'}>
                <FloorPlans plans={floorPlans} title={p.title} />
              </SectionCard>
            )}

            <SectionCard eyebrow="Location" title={p.location}>
              <div className="rounded-xl overflow-hidden border border-slate-100 h-72">
                <iframe
                  title={`Map of ${p.location}`}
                  className="w-full h-full"
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                  src={`https://www.google.com/maps?q=${encodeURIComponent(mapQuery)}&z=14&output=embed`}
                />
              </div>
              <p className="text-slate-500 text-xs mt-3">The map shows the area, not the exact address.</p>
            </SectionCard>
          </div>

          {/* Sidebar */}
          <aside className="space-y-6 no-print">
            {p.status === 'live' && <ContactPanel key={`contact-${p.id}`} property={p} listedBy={listedBy} />}
            {p.status === 'live' && <VisitPanel key={`visit-${p.id}`} property={p} />}
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6">
              <h2 className="font-bold text-base mb-4" style={{ color: NAVY }}>Listed by</h2>
              <div className="flex items-center gap-3">
                <span className="w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0" style={{ backgroundColor: 'rgba(25,60,6,0.08)' }}>
                  <User size={20} style={{ color: NAVY }} />
                </span>
                <div className="min-w-0">
                  {p.lister.profileId ? (
                    <Link to={`/lister/${p.lister.profileId}`} className="block font-semibold text-sm truncate hover:underline" style={{ color: NAVY }}>{p.lister.name}</Link>
                  ) : (
                    <p className="font-semibold text-sm truncate" style={{ color: NAVY }}>{p.lister.name}</p>
                  )}
                  {p.lister.companyName && <p className="text-slate-700 text-xs mt-0.5 truncate">{p.lister.companyName}</p>}
                  <RatingLine rating={p.lister.rating} className="text-xs mt-1" />
                  <p className="text-slate-500 text-xs mt-0.5">{listedBy} · Member since {new Date(p.lister.memberSince).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}</p>
                </div>
              </div>
              {p.lister.profileId && (
                <Link to={`/lister/${p.lister.profileId}`} className="inline-flex items-center gap-1.5 mt-4 text-sm font-semibold hover:underline" style={{ color: BLUE }}>
                  See all properties by {p.lister.name.split(' ')[0]}
                </Link>
              )}
            </div>

            {p.listingFor === 'sale' && p.priceAmount >= 100_000 && <EmiCalculator key={`emi-${p.id}`} price={p.priceAmount} />}

            <div className="rounded-2xl p-6" style={{ background: `linear-gradient(120deg, ${NAVY}, #2E5C10)` }}>
              <span className="w-11 h-11 rounded-xl flex items-center justify-center mb-4 bg-white/10">
                {p.category === 'land' ? <Fence size={20} className="text-white" /> : <ShieldCheck size={20} className="text-white" />}
              </span>
              <h2 className="text-white font-bold text-base mb-2">Stay safe</h2>
              <p className="text-white/80 text-sm leading-relaxed">
                Visit the property and check its ownership papers before paying anything. Never send a token amount to hold a property you have not seen.
              </p>
            </div>
          </aside>
        </div>

        {/* Only on paper: where this page came from */}
        <p className="hidden print:block text-xs text-slate-500 border-t border-slate-200 pt-3">
          Printed from Nestnbest on {new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })} · {window.location.origin + window.location.pathname} · Always visit the property and check the documents before paying anything.
        </p>

        {similar.length > 0 && (
          <section className="no-print">
            <h2 className="text-xl sm:text-2xl font-bold mb-5" style={{ color: NAVY }}>Similar properties</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {similar.map((s) => <PropertyCard key={s.id} property={s} compact />)}
            </div>
          </section>
        )}
        {/* Room for the contact buttons fixed to the bottom of phone screens */}
        {p.status === 'live' && <div className="h-14 lg:hidden" />}
      </div>
    </div>
  )
}

export default PropertyPage
