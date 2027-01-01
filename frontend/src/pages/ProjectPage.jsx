import React, { useState, useEffect } from 'react'
import { UpdatesList } from '../components/ProjectUpdates'
import ShareButton from '../components/ShareButton'
import BrochureButton from '../components/BrochureButton'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { MapPin, Building2, ShieldCheck, CalendarDays, Home, Layers, Ruler, CheckCircle2, AlertCircle, ChevronRight } from 'lucide-react'
import api, { fileUrl } from '../lib/api'
import { idFromLink, projectLink } from '../lib/search'
import { setSeo } from '../lib/seo'
import Gallery from '../components/Gallery'
import PropertyCard from '../components/PropertyCard'
import ProjectEnquiry from '../components/ProjectEnquiry'

const NAVY = '#193C06'
const BLUE = '#1E88E5'

const Section = ({ title, children }) => (
  <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6 sm:p-7">
    <h2 className="text-lg font-bold mb-4" style={{ color: NAVY }}>{title}</h2>
    {children}
  </div>
)

// One builder project: /project/<words>-<id>. Only the id at the end is used.
const ProjectPage = () => {
  const { id: param } = useParams()
  const id = idFromLink(param)
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const [data, setData] = useState(null)
  const [missing, setMissing] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    setData(null)
    setMissing(false)
    api
      .get(`/projects/${id}`)
      .then((res) => { if (!cancelled) setData(res) })
      .catch((err) => { if (!cancelled) (err.status === 404 ? setMissing(true) : setError(err.message)) })
    return () => { cancelled = true }
  }, [id])

  const p = data?.project
  useEffect(() => {
    if (missing) setSeo({ title: 'Project Not Found', noindex: true })
    if (!p) return
    if (projectLink(p) !== pathname) navigate(projectLink(p), { replace: true })
    setSeo({
      title: `${p.name} by ${p.builderName}, ${p.location}`,
      description: `${p.name} is a ${p.stage.toLowerCase()} project by ${p.builderName} in ${p.location}${p.unitTypes ? ` with ${p.unitTypes}` : ''}. See photos, prices, amenities and available units on Nestnbest.`,
      image: p.coverImage ? new URL(fileUrl(p.coverImage), window.location.origin).href : undefined,
      noindex: p.status !== 'live',
      listingId: p.id,
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p, missing])

  if (missing || error) {
    return (
      <div className="w-full min-h-screen bg-slate-50 flex items-center justify-center pt-20 px-4">
        <div className="text-center">
          <Building2 size={56} className="mx-auto text-slate-300 mb-4" />
          <h1 className="text-2xl font-bold mb-3" style={{ color: NAVY }}>{missing ? 'This project is no longer available' : 'Could not load this project'}</h1>
          <p className="text-slate-500 mb-6">{missing ? 'It may have been removed, or the link is not right.' : error}</p>
          <Link to="/projects" className="inline-block px-6 py-3 rounded-lg text-white text-sm font-semibold" style={{ backgroundColor: NAVY }}>See all projects</Link>
        </div>
      </div>
    )
  }
  if (!p) return <div className="w-full min-h-screen bg-slate-50 pt-36 px-4"><div className="max-w-7xl mx-auto h-96 rounded-2xl bg-slate-100 animate-pulse" /></div>

  const facts = [
    [Home, 'Unit types', p.unitTypes],
    [CalendarDays, 'Possession', p.possession],
    [Building2, 'Towers', p.totalTowers],
    [Layers, 'Total units', p.totalUnits],
    [Ruler, 'Land area', p.landArea],
    [ShieldCheck, 'RERA number', p.reraId],
  ].filter(([, , value]) => value)

  return (
    <div className="w-full bg-slate-50 pt-32 pb-16 min-h-screen">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-sm text-slate-500">
          <Link to="/" className="hover:underline">Home</Link><ChevronRight size={14} />
          <Link to="/projects" className="hover:underline">Projects</Link><ChevronRight size={14} />
          <span className="text-slate-700 font-medium break-words">{p.name}</span>
        </nav>

        {p.status !== 'live' && (
          <div className="flex items-start gap-3 px-5 py-4 rounded-2xl border border-amber-200 bg-amber-50 text-amber-800 text-sm font-medium">
            <AlertCircle size={18} className="flex-shrink-0 mt-0.5" />
            {p.status === 'in_review'
              ? 'Only you and our team can see this page. It will be public once our team approves the project.'
              : `This project was not approved${p.rejectionReason ? `: ${p.rejectionReason}` : '.'} Edit it from your dashboard and it will be reviewed again.`}
          </div>
        )}

        <Gallery key={p.id} images={p.images} title={p.name} badge={p.stage} />

        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6 sm:p-7">
          <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-5">
            <div className="min-w-0">
              <h1 className="text-2xl sm:text-3xl font-bold break-words" style={{ color: NAVY }}>{p.name}</h1>
              <p className="text-slate-600 mt-1">by <span className="font-semibold">{p.builderName}</span></p>
              <p className="flex items-center gap-1.5 text-sm text-slate-500 mt-3">
                <MapPin size={14} className="flex-shrink-0" />
                {[p.address, p.location, p.pincode].filter(Boolean).join(', ')}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-between lg:justify-end gap-4 flex-shrink-0">
              <div className="lg:text-right">
                <p className="text-2xl font-bold" style={{ color: NAVY }}>{p.priceDisplay}</p>
                <p className="text-slate-500 text-xs mt-0.5">{p.stage}</p>
              </div>
              {p.hasBrochure && (
                <BrochureButton projectId={p.id} fileName={p.brochureName}
                  className="flex items-center gap-2 px-4 h-11 rounded-full text-white text-sm font-semibold bg-[#193C06] hover:shadow-md disabled:opacity-60 transition-all" />
              )}
              <ShareButton
                title={p.name}
                text={`${p.name} by ${p.builderName}, ${p.location}. See it on Nestnbest:`}
                className="flex items-center gap-2 px-4 h-11 rounded-full border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50 transition-colors"
              />
            </div>
          </div>
          {facts.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3 mt-6 pt-6 border-t border-slate-100">
              {facts.map(([Icon, label, value]) => (
                <div key={label} className="flex items-center gap-3 px-3 sm:px-4 py-3.5 rounded-xl bg-slate-50 border border-slate-100">
                  <Icon size={18} className="flex-shrink-0" style={{ color: BLUE }} />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-800 break-words">{value}</p>
                    <p className="text-[11px] text-slate-500">{label}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {p.description && (
          <Section title="About this project">
            <p className="text-slate-600 leading-relaxed whitespace-pre-line break-words">{p.description}</p>
          </Section>
        )}

        {p.units?.length > 0 && (
          <Section title="Unit types and prices">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs uppercase tracking-wide text-slate-400 border-b border-slate-100">
                    <th className="py-2 pr-4 font-semibold">Unit type</th>
                    <th className="py-2 pr-4 font-semibold">Size</th>
                    <th className="py-2 pr-4 font-semibold">Price</th>
                    <th className="py-2 font-semibold">Per sq.ft</th>
                  </tr>
                </thead>
                <tbody>
                  {p.units.map((u, i) => (
                    <tr key={`${u.name}-${i}`} className="border-b border-slate-50 last:border-b-0">
                      <td className="py-3 pr-4 font-semibold text-slate-800 break-words">{u.name}</td>
                      <td className="py-3 pr-4 text-slate-600 whitespace-nowrap">{u.area ? `${u.area.toLocaleString('en-IN')} sq.ft` : '-'}</td>
                      <td className="py-3 pr-4 font-semibold whitespace-nowrap" style={{ color: NAVY }}>{u.priceDisplay}</td>
                      <td className="py-3 text-slate-600 whitespace-nowrap">{u.area && u.price ? `₹${Math.round(u.price / u.area).toLocaleString('en-IN')}` : '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-slate-400 mt-3">Prices are as given by the builder and can change. Taxes, registration and other charges are extra unless stated.</p>
          </Section>
        )}

        {p.paymentPlan && (
          <Section title="Payment plan">
            <p className="text-slate-600 leading-relaxed whitespace-pre-line break-words">{p.paymentPlan}</p>
          </Section>
        )}

        {data.updates?.length > 0 && (
          <Section title="Construction updates">
            <UpdatesList updates={data.updates} />
          </Section>
        )}

        {p.amenities.length > 0 && (
          <Section title="Amenities">
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
              {p.amenities.map((a) => (
                <span key={a} className="flex items-center gap-2 text-sm text-slate-700"><CheckCircle2 size={16} className="text-emerald-600 flex-shrink-0" />{a}</span>
              ))}
            </div>
          </Section>
        )}

        {p.status === 'live' && <ProjectEnquiry key={p.id} project={p} />}

        <Section title={`Units listed in ${p.name}`}>
          {data.listings.length > 0 ? (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {data.listings.map((l) => <PropertyCard key={l.id} property={l} />)}
            </div>
          ) : (
            <p className="text-slate-500">
              No units are listed for this project yet. Use the enquiry form on this page to ask the builder about prices and availability.
            </p>
          )}
        </Section>
      </div>
    </div>
  )
}

export default ProjectPage
