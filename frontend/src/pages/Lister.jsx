import React, { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { Building2, MapPin, Calendar, BadgeCheck, ChevronLeft, ChevronRight, Timer } from 'lucide-react'
import api, { fileUrl } from '../lib/api'
import { setSeo } from '../lib/seo'
import PropertyCard from '../components/PropertyCard'
import ProjectCard from '../components/ProjectCard'
import ListerReviews from '../components/ListerReviews'
import { RatingLine } from '../components/Stars'

const NAVY = '#193C06'
const ROLES = { builder: 'Builder', consultant: 'Property consultant' }
const CATEGORIES = { residential: 'Residential', commercial: 'Commercial', industrial: 'Industrial', land: 'Land and plots', pg: 'PG and co-living' }

// The public page of a builder or consultant: who they are and what they have listed.
const Lister = () => {
  const { id } = useParams()
  const [params, setParams] = useSearchParams()
  const page = Number(params.get('page')) > 0 ? Number(params.get('page')) : 1
  // undefined while loading, null when there is no such profile
  const [data, setData] = useState(undefined)
  // The rating in the header follows the reviews section, so a new review shows at once
  const [rating, setRating] = useState(null)

  useEffect(() => {
    let live = true
    api.get(`/listers/${encodeURIComponent(id)}?page=${page}`)
      .then((res) => live && setData(res))
      .catch(() => live && setData(null))
    return () => { live = false }
  }, [id, page])

  useEffect(() => {
    if (data) {
      setSeo({
        title: `${data.lister.companyName || data.lister.name}, ${ROLES[data.lister.role]}: ${data.total} ${data.total === 1 ? 'property' : 'properties'}`,
        description: `Properties listed by ${data.lister.companyName || data.lister.name} on Nestnbest${data.lister.cities.length ? ` in ${data.lister.cities.join(', ')}` : ''}.`,
        noindex: data.total === 0,
      })
    } else if (data === null) setSeo({ title: 'Profile Not Found', noindex: true })
  }, [data])

  if (data === undefined) {
    return <div className="w-full min-h-screen bg-slate-50 pt-28"><div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8"><div className="h-40 rounded-2xl bg-slate-100 animate-pulse" aria-label="Loading" /></div></div>
  }
  if (data === null) {
    return (
      <div className="w-full min-h-screen bg-slate-50 flex items-center justify-center pt-20 px-4">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-slate-800 mb-2">This profile is not available</h1>
          <p className="text-slate-500 mb-6">The person may have left Nestnbest, or the link is wrong.</p>
          <Link to="/filter?type=buy" className="inline-block px-6 py-3 rounded-xl text-white font-semibold" style={{ backgroundColor: NAVY }}>Search properties</Link>
        </div>
      </div>
    )
  }

  const { lister, properties, projects, total, pageSize } = data
  const pages = Math.max(1, Math.ceil(total / pageSize))
  const go = (n) => { setParams(n > 1 ? { page: String(n) } : {}); window.scrollTo(0, 0) }
  const initials = lister.name.split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase()

  return (
    <div className="w-full min-h-screen bg-slate-50 pt-28 pb-16">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center gap-5">
          {lister.logo ? (
            <img src={fileUrl(lister.logo)} alt={`${lister.companyName || lister.name} logo`} className="w-20 h-20 rounded-xl object-contain border border-slate-200 bg-white flex-shrink-0" />
          ) : (
            <span className="w-20 h-20 rounded-full flex items-center justify-center text-2xl font-bold text-white flex-shrink-0" style={{ backgroundColor: NAVY }}>{initials}</span>
          )}
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl sm:text-3xl font-bold break-words" style={{ color: NAVY }}>{lister.companyName || lister.name}</h1>
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-slate-600">
              {lister.companyName ? `${lister.name}, ${ROLES[lister.role]}` : ROLES[lister.role]}
              <RatingLine rating={rating || lister.rating} className="text-sm" />
              {lister.verified && (
                <span className="inline-flex items-center gap-1 text-sm font-semibold text-emerald-700" title="This person confirmed their email address or phone number">
                  <BadgeCheck size={16} /> Contact verified
                </span>
              )}
            </p>
            <div className="flex flex-wrap gap-x-6 gap-y-2 mt-4 text-sm text-slate-600">
              <span className="flex items-center gap-2"><Building2 size={16} className="text-slate-400" />{total} live {total === 1 ? 'property' : 'properties'}</span>
              {lister.cities.length > 0 && <span className="flex items-center gap-2"><MapPin size={16} className="text-slate-400" />{lister.cities.join(', ')}</span>}
              {lister.answers && <span className="flex items-center gap-2"><Timer size={16} className="text-slate-400" />Usually answers {lister.answers}</span>}
              <span className="flex items-center gap-2"><Calendar size={16} className="text-slate-400" />Member since {new Date(lister.memberSince).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}</span>
            </div>
            {lister.categories.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-4">
                {lister.categories.map((c) => <span key={c} className="px-2 py-1 rounded-md bg-blue-50 text-blue-700 text-xs font-medium">{CATEGORIES[c] || c}</span>)}
              </div>
            )}
          </div>
        </div>
        {(lister.about || lister.reraNumber) && (
          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6 mt-4">
            {lister.about && (
              <>
                <h2 className="font-bold mb-2" style={{ color: NAVY }}>About</h2>
                <p className="text-slate-600 leading-relaxed whitespace-pre-line break-words">{lister.about}</p>
              </>
            )}
            {lister.reraNumber && (
              <p className={`text-sm text-slate-600 ${lister.about ? 'mt-4 pt-4 border-t border-slate-100' : ''}`}>
                RERA registration number: <b className="text-slate-800">{lister.reraNumber}</b>
                <span className="block text-xs text-slate-500 mt-1">Given by the lister and not checked by Nestnbest. You can look it up on the state RERA website.</span>
              </p>
            )}
          </div>
        )}
        <p className="text-xs text-slate-500 mt-3">To contact {lister.name.split(' ')[0]}, open one of the properties below and use its contact box.</p>

        {projects.length > 0 && (
          <section className="mt-10">
            <h2 className="text-2xl font-bold mb-5" style={{ color: NAVY }}>Projects</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {projects.map((p) => <ProjectCard key={p.id} project={p} />)}
            </div>
          </section>
        )}

        <section className="mt-10">
          <h2 className="text-2xl font-bold mb-5" style={{ color: NAVY }}>Properties</h2>
          {properties.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-10 text-center text-slate-500">Nothing is listed right now.</div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {properties.map((p) => <PropertyCard key={p.id} property={p} />)}
            </div>
          )}
          {pages > 1 && (
            <div className="flex items-center justify-between mt-8">
              <button disabled={page <= 1} onClick={() => go(page - 1)} className="inline-flex items-center gap-1 px-4 py-2 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40">
                <ChevronLeft size={16} /> Previous
              </button>
              <span className="text-sm text-slate-500">Page {page} of {pages}</span>
              <button disabled={page >= pages} onClick={() => go(page + 1)} className="inline-flex items-center gap-1 px-4 py-2 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40">
                Next <ChevronRight size={16} />
              </button>
            </div>
          )}
        </section>

        <ListerReviews listerId={lister.id} name={lister.companyName || lister.name} onRating={setRating} />
      </div>
    </div>
  )
}

export default Lister
