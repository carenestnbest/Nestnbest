import React, { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { MapPin, ArrowRight, Home as HomeIcon, KeyRound, Building2, LandPlot, BedDouble, Factory, ChevronRight } from 'lucide-react'
import api from '../lib/api'
import { setSeo } from '../lib/seo'
import PropertyCard from '../components/PropertyCard'
import AreaReviews from '../components/AreaReviews'
import AreaPrices from '../components/AreaPrices'

const NAVY = '#193C06'
const BLUE = '#1E88E5'

// The kinds of listing counted on the page, each linking to the search page
const KINDS = [
  { id: 'buy', label: 'For sale', icon: HomeIcon },
  { id: 'rent', label: 'For rent', icon: KeyRound },
  { id: 'commercial', label: 'Commercial', icon: Building2 },
  { id: 'land', label: 'Plots and land', icon: LandPlot },
  { id: 'pg', label: 'PG and co-living', icon: BedDouble },
  { id: 'industrial', label: 'Industrial', icon: Factory },
]

// A page for one city (/property-in/noida) or one locality (/property-in/noida/sector-62), and the
// narrower pages under each, such as /property-in/noida/sector-62/for/2-bhk-for-rent.
const Area = () => {
  const { city, locality, kind } = useParams()
  // undefined while loading, null when there is no such place
  const [area, setArea] = useState(undefined)

  useEffect(() => {
    let live = true
    setArea(undefined)
    api.get(`/areas/${encodeURIComponent(city)}${locality ? `/${encodeURIComponent(locality)}` : ''}${kind ? `?kind=${encodeURIComponent(kind)}` : ''}`)
      .then((res) => live && setArea(res.area))
      .catch(() => live && setArea(null))
    return () => { live = false }
  }, [city, locality, kind])

  useEffect(() => {
    if (area) {
      setSeo(area.kind ? {
        title: `${area.kind.label} in ${area.name}`,
        description: area.total > 0
          ? `${area.total} ${area.kind.words} in ${area.name}. See photos, prices and details, and contact the lister directly.`
          : `Looking for ${area.kind.words} in ${area.name}? Save a search and we will tell you when something is listed.`,
        noindex: area.total === 0,
      } : {
        title: `Property in ${area.name}: Flats, Houses and Plots for Sale and Rent`,
        description: area.total > 0
          ? `${area.total} ${area.total === 1 ? 'property' : 'properties'} in ${area.name}. See photos, prices and details, and contact owners directly.`
          : `Looking for property in ${area.name}? Save a search and we will tell you when something is listed.`,
        noindex: area.total === 0,
      })
    } else if (area === null) setSeo({ title: 'Place Not Found', noindex: true })
  }, [area])

  if (area === undefined) {
    return <div className="w-full min-h-screen bg-white pt-20"><div className="h-56 bg-slate-100 animate-pulse" aria-label="Loading" /></div>
  }
  if (area === null) {
    return (
      <div className="w-full min-h-screen bg-slate-50 flex items-center justify-center pt-20 px-4">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-slate-800 mb-2">We do not have a page for this place</h1>
          <p className="text-slate-500 mb-6">Try searching for it instead.</p>
          <Link to="/filter?type=buy" className="inline-block px-6 py-3 rounded-xl text-white font-semibold" style={{ backgroundColor: NAVY }}>Search properties</Link>
        </div>
      </div>
    )
  }

  // The six count cards belong to the whole-area page; a narrower page shows its own listings only
  const kinds = area.kind ? [] : KINDS.filter((k) => area.counts[k.id] > 0)
  const narrower = area.kinds.filter((k) => k.slug !== area.kind?.slug)
  const here = area.kind ? area.kind.label : 'Property'
  const places = area.localities
  return (
    <div className="w-full bg-white pt-20">
      <div className="w-full" style={{ background: `linear-gradient(120deg, ${NAVY}, #2c5f12)` }}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14">
          <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-sm text-white/75 mb-4">
            <Link to="/" className="hover:text-white">Home</Link>
            <ChevronRight size={14} />
            {area.locality ? <Link to={area.cityPath} className="hover:text-white">{area.city}</Link> : <span className="text-white font-medium">{area.city}</span>}
            {area.locality && <><ChevronRight size={14} />{area.kind ? <Link to={area.path} className="hover:text-white">{area.locality}</Link> : <span className="text-white font-medium">{area.locality}</span>}</>}
            {area.kind && <><ChevronRight size={14} /><span className="text-white font-medium">{area.kind.label}</span></>}
          </nav>
          <h1 className="text-3xl sm:text-4xl font-bold text-white leading-tight">{here} in {area.name}</h1>
          <p className="flex items-center gap-2 text-white/85 mt-3">
            <MapPin size={16} />
            {area.total > 0
              ? `${area.total} ${area.total === 1 ? 'property' : 'properties'} listed right now`
              : area.kind ? 'Nothing of this kind is listed here right now' : 'Nothing is listed here right now'}
          </p>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
        {kinds.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mb-10">
            {kinds.map(({ id, label, icon: Icon }) => (
              <Link key={id} to={`/filter?type=${id}&${area.search}`} className="group bg-white rounded-2xl border border-slate-100 shadow-sm p-4 hover:shadow-md hover:border-slate-200 transition-all">
                <Icon size={22} style={{ color: NAVY }} />
                <p className="text-2xl font-bold mt-2 tabular-nums" style={{ color: NAVY }}>{area.counts[id]}</p>
                <p className="text-sm text-slate-600 flex items-center gap-1">{label}<ArrowRight size={13} className="opacity-0 group-hover:opacity-100 transition-opacity" /></p>
              </Link>
            ))}
          </div>
        )}

        {area.properties.length > 0 ? (
          <section className="mb-12">
            <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
              <h2 className="text-2xl font-bold" style={{ color: NAVY }}>{area.kind ? `${area.kind.label} in ${area.locality || area.city}` : `Newest in ${area.locality || area.city}`}</h2>
              {area.total > area.properties.length && (
                <Link to={`/filter?${area.search}`} className="inline-flex items-center gap-2 text-sm font-semibold hover:gap-3 transition-all" style={{ color: BLUE }}>
                  See all {area.total} <ArrowRight size={16} />
                </Link>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {area.properties.map((p) => <PropertyCard key={p.id} property={p} />)}
            </div>
          </section>
        ) : (
          <section className="mb-12 rounded-2xl bg-slate-50 border border-slate-100 p-8 text-center">
            <h2 className="text-xl font-bold mb-2" style={{ color: NAVY }}>{area.kind ? `No ${area.kind.label.toLowerCase()} in ${area.name} yet` : `No properties in ${area.name} yet`}</h2>
            <p className="text-slate-500 mb-5">Own a property here? List it for free. Looking to buy or rent? Search nearby areas.</p>
            <div className="flex flex-wrap justify-center gap-3">
              <Link to="/post-property" className="px-5 py-3 rounded-xl text-white text-sm font-semibold" style={{ backgroundColor: NAVY }}>Post your property</Link>
              <Link to={`/filter?type=buy&city=${encodeURIComponent(area.city)}`} className="px-5 py-3 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-white">Search in {area.city}</Link>
            </div>
          </section>
        )}

        {narrower.length > 0 && (
          <section className="mb-12">
            <h2 className="text-2xl font-bold mb-4" style={{ color: NAVY }}>{area.kind ? `More in ${area.locality || area.city}` : `Popular searches in ${area.locality || area.city}`}</h2>
            <div className="flex flex-wrap gap-2">
              {area.kind && (
                <Link to={area.path} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:border-[#193C06] hover:text-[#193C06] transition-colors">All property in {area.locality || area.city}</Link>
              )}
              {narrower.map((k) => (
                <Link key={k.slug} to={k.path} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:border-[#193C06] hover:text-[#193C06] transition-colors">
                  {k.label}
                  <span className="px-2 py-0.5 rounded-full bg-slate-100 text-xs font-semibold text-slate-600 tabular-nums">{k.count}</span>
                </Link>
              ))}
            </div>
          </section>
        )}

        <AreaPrices prices={area.prices} place={area.locality || area.city} />

        {area.locality && !area.kind && <AreaReviews path={area.path} name={area.name} />}

        {places.length > 0 && (
          <section>
            <h2 className="text-2xl font-bold mb-4" style={{ color: NAVY }}>{area.kind ? `${area.kind.label} in other areas of ${area.city}` : area.locality ? `Other areas in ${area.city}` : `Areas in ${area.city}`}</h2>
            <div className="flex flex-wrap gap-2">
              {places.map((l) => (
                <Link key={l.path} to={l.path} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:border-[#193C06] hover:text-[#193C06] transition-colors">
                  {l.name}
                  {l.count > 0 && <span className="px-2 py-0.5 rounded-full bg-slate-100 text-xs font-semibold text-slate-600 tabular-nums">{l.count}</span>}
                </Link>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  )
}

export default Area
