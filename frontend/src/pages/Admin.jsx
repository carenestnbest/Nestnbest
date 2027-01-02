import React, { useState, useEffect, useCallback } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import api, { fileUrl } from '../lib/api'
import ListingDetails from '../components/ListingDetails'
import { loadLocations } from '../lib/locations'
import { projectLink, propertyLink } from '../lib/search'
import {
  LayoutDashboard,
  Building,
  Users,
  LogOut,
  UserCog,
  Menu,
  X,
  Search,
  MapPin,
  CheckCircle2,
  XCircle,
  Clock,
  ShieldCheck,
  Eye,
  ChevronLeft,
  ChevronRight,
  Home,
  Mail,
  Phone,
  UserX,
  UserCheck,
  AlertCircle,
  ImageOff,
  Flag,
  Pencil,
  Trash2,
  EyeOff,
  Plus,
  ExternalLink,
  Landmark,
  FileText,
  History,
  Megaphone,
  SlidersHorizontal,
  BarChart3,
  MailCheck,
  Star,
  ClipboardList,
} from 'lucide-react'
import DownloadButton from '../components/DownloadButton'
import BlogManager from '../components/BlogManager'
import ActivityLog from '../components/ActivityLog'
import AdminTrends from '../components/AdminTrends'
import ReviewsAdmin from '../components/ReviewsAdmin'
import ListingPapers from '../components/ListingPapers'
import AnnouncementAdmin from '../components/AnnouncementAdmin'
import SiteSettings from '../components/SiteSettings'
import EmailWording from '../components/EmailWording'
import SearchReport from '../components/SearchReport'
import RequirementsAdmin from '../components/RequirementsAdmin'

const NAVY = '#193C06'
const BLUE = '#1E88E5'

const STATUS_VIEW = {
  in_review: { label: 'In review', className: 'bg-amber-100 text-amber-700' },
  live: { label: 'Live', className: 'bg-emerald-100 text-emerald-700' },
  rejected: { label: 'Rejected', className: 'bg-red-100 text-red-700' },
  draft: { label: 'Draft', className: 'bg-slate-100 text-slate-700' },
  sold: { label: 'Sold', className: 'bg-slate-100 text-slate-700' },
  rented: { label: 'Rented', className: 'bg-slate-100 text-slate-700' },
  expired: { label: 'Expired', className: 'bg-slate-100 text-slate-700' },
  paused: { label: 'Paused by owner', className: 'bg-slate-100 text-slate-700' },
}

const LISTING_FILTERS = [
  { id: 'in_review', label: 'In review' },
  { id: 'live', label: 'Live' },
  { id: 'rejected', label: 'Rejected' },
  { id: 'expired', label: 'Expired' },
  { id: 'paused', label: 'Paused' },
  { id: 'all', label: 'All' },
]

const ROLE_FILTERS = ['all', 'buyer', 'owner', 'builder', 'consultant', 'moderator', 'admin']

// One-tap reasons for the most common problems
const QUICK_REASONS = [
  'Photos are missing or unclear. Please upload clear photos of the property.',
  'The price or area looks incorrect. Please check and correct it.',
  'The address is incomplete. Please add the city and locality.',
  'This property appears to be listed already (duplicate).',
]

const ACTION_LABELS = {
  'property.approve': 'Approved',
  'property.reject': 'Rejected',
  'property.take_down': 'Taken down',
  'property.edit': 'Edited',
}

const formatDate = (value) =>
  value ? new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'

/* ---------- Small building blocks ---------- */

const StatusBadge = ({ status }) => {
  const view = STATUS_VIEW[status] || STATUS_VIEW.draft
  return <span className={`px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap ${view.className}`}>{view.label}</span>
}

const StatCard = ({ icon: Icon, label, value, iconBg, iconColor, valueClass, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={!onClick}
    className="bg-white rounded-2xl p-5 border border-slate-100 shadow-sm text-left transition-all duration-200 enabled:hover:shadow-lg enabled:hover:-translate-y-0.5"
  >
    <div className="flex items-center gap-3 mb-2">
      <span className={`w-10 h-10 rounded-lg flex items-center justify-center ${iconBg}`}>
        <Icon size={18} className={iconColor} />
      </span>
      <span className="text-slate-500 text-sm">{label}</span>
    </div>
    <p className={`text-2xl font-bold ${valueClass}`}>{value}</p>
  </button>
)

const ErrorNote = ({ children }) => (
  <div className="flex items-start gap-2 px-5 py-4 mb-6 rounded-2xl border border-red-200 bg-red-50 text-red-700 text-sm font-medium">
    <AlertCircle size={16} className="flex-shrink-0 mt-0.5" />
    {children}
  </div>
)

const Pager = ({ page, pageSize, total, onChange }) => {
  const pages = Math.max(1, Math.ceil(total / pageSize))
  if (total <= pageSize) return null
  return (
    <div className="flex items-center justify-between mt-6">
      <p className="text-sm text-slate-500">
        Page {page} of {pages} · {total} in total
      </p>
      <div className="flex gap-2">
        <button
          onClick={() => onChange(page - 1)}
          disabled={page <= 1}
          className="flex items-center gap-1 px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors disabled:opacity-40"
        >
          <ChevronLeft size={16} />
          Previous
        </button>
        <button
          onClick={() => onChange(page + 1)}
          disabled={page >= pages}
          className="flex items-center gap-1 px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors disabled:opacity-40"
        >
          Next
          <ChevronRight size={16} />
        </button>
      </div>
    </div>
  )
}

/* ---------- Listing review window ---------- */

const ReviewModal = ({ propertyId, onClose, onDecided }) => {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)
  const { user } = useAuth()
  const isAdmin = user?.role === 'admin'
  // 'take-down' or 'delete' while the team member is writing the reason for it
  const [tool, setTool] = useState(null)
  const [toolReason, setToolReason] = useState('')

  // Put the listing in front for some days, or take it out of the featured row (days = 0)
  const [featureDays, setFeatureDays] = useState(30)
  const feature = async (days) => {
    setError('')
    setSaving(true)
    try {
      const res = await api.post(`/admin/properties/${propertyId}/feature`, { days })
      setData((old) => ({ ...old, property: { ...old.property, featured: res.property.featured, featuredUntil: res.property.featuredUntil } }))
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  const runTool = async () => {
    setError('')
    if (toolReason.trim().length < 5) {
      setError('Please write a reason. It is emailed to the owner.')
      return
    }
    setSaving(true)
    try {
      await api.post(`/admin/properties/${propertyId}/${tool}`, { reason: toolReason.trim() })
      onDecided(tool === 'delete' ? 'The listing was deleted and the owner was told why.' : 'The listing was taken off the site and the owner was told why.')
    } catch (err) {
      setError(err.message)
      setSaving(false)
    }
  }

  useEffect(() => {
    let cancelled = false
    api
      .get(`/admin/properties/${propertyId}`)
      .then((res) => { if (!cancelled) setData(res) })
      .catch((err) => { if (!cancelled) setError(err.message) })
    return () => { cancelled = true }
  }, [propertyId])

  const decide = async (approve) => {
    setError('')
    if (!approve && reason.trim().length < 5) {
      setError('Please write a reason, so the owner knows what to fix.')
      return
    }
    setSaving(true)
    try {
      await api.post(`/admin/properties/${propertyId}/${approve ? 'approve' : 'reject'}`, approve ? undefined : { reason: reason.trim() })
      onDecided(approve ? 'The listing was approved and is now live.' : 'The listing was rejected and the owner was told why.')
    } catch (err) {
      setError(err.message)
      setSaving(false)
    }
  }

  const p = data?.property

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto p-4 sm:p-8">
      <div className="fixed inset-0 bg-black/50" onClick={onClose} />
      <div className="relative w-full max-w-4xl bg-white rounded-2xl shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 p-6 border-b border-slate-100">
          <div className="min-w-0">
            <span className="text-xs font-bold tracking-wider uppercase" style={{ color: BLUE }}>Review listing</span>
            <h2 className="text-xl sm:text-2xl font-bold mt-1" style={{ color: NAVY }}>{p ? p.title : 'Loading...'}</h2>
            {p && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mt-2 text-sm text-slate-500">
                <span className="flex items-center gap-1.5"><MapPin size={14} />{p.location}</span>
                <StatusBadge status={p.status} />
                <span>Posted {formatDate(p.createdAt)}</span>
              </div>
            )}
          </div>
          <button onClick={onClose} aria-label="Close" className="p-2 rounded-lg hover:bg-slate-100 flex-shrink-0">
            <X size={22} />
          </button>
        </div>

        <div className="p-6 space-y-6">
          {error && <ErrorNote>{error}</ErrorNote>}

          {p && (
            <>
              <ListingDetails property={p} />

              {/* Owner */}
              <div className="rounded-2xl border border-slate-100 bg-slate-50 p-5">
                <h3 className="font-bold text-base mb-3" style={{ color: NAVY }}>Posted by</h3>
                <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-slate-600">
                  <span className="font-semibold text-slate-800">{p.owner.name}</span>
                  <span className="capitalize px-2.5 py-1 rounded-full text-[11px] font-semibold" style={{ backgroundColor: 'rgba(30,136,229,0.1)', color: BLUE }}>{p.owner.role}</span>
                  <span className="flex items-center gap-1.5">
                    <Mail size={14} />{p.owner.email}
                    {p.owner.emailVerified && <ShieldCheck size={14} className="text-emerald-600" />}
                  </span>
                  {p.owner.phone && (
                    <span className="flex items-center gap-1.5">
                      <Phone size={14} />{p.owner.phone}
                      {p.owner.phoneVerified && <ShieldCheck size={14} className="text-emerald-600" />}
                    </span>
                  )}
                </div>
                {(!p.owner.emailVerified || !p.owner.phoneVerified) && (
                  <p className="text-xs text-amber-700 mt-3">
                    {!p.owner.emailVerified && !p.owner.phoneVerified
                      ? 'Email and phone are not verified.'
                      : !p.owner.phoneVerified ? 'Phone is not verified.' : 'Email is not verified.'}
                  </p>
                )}
              </div>

              <ListingPapers propertyId={p.id} mode="team" onVerifiedChange={(verified) => setData((old) => ({ ...old, property: { ...old.property, verified } }))} />

              {p.possibleDuplicate && (
                <div className="px-5 py-4 rounded-2xl border border-amber-200 bg-amber-50 text-sm text-amber-800">
                  <span className="font-semibold">Possible duplicate.</span> A listing with the same kind, locality, bedrooms and almost the same price is already {p.possibleDuplicate.status === 'live' ? 'live' : 'waiting for review'}, posted by {p.possibleDuplicate.sameOwner ? 'the same person' : 'someone else'}:{' '}
                  <a href={`/listing/${p.possibleDuplicate.id}`} target="_blank" rel="noopener noreferrer" className="font-semibold underline">{p.possibleDuplicate.title}</a>. Open both and compare before approving.
                </div>
              )}

              {p.status === 'rejected' && p.rejectionReason && (
                <div className="px-5 py-4 rounded-2xl border border-red-200 bg-red-50 text-sm text-red-700">
                  <span className="font-semibold">Rejected because:</span> {p.rejectionReason}
                </div>
              )}

              {data.history.length > 0 && (
                <div>
                  <h3 className="font-bold text-base mb-3" style={{ color: NAVY }}>History</h3>
                  <div>
                    {data.history.map((h, i) => (
                      <div key={i} className="flex items-start justify-between gap-4 py-3 border-b border-slate-50 last:border-b-0 text-sm">
                        <span className="text-slate-600">
                          <span className="font-semibold text-slate-800">{ACTION_LABELS[h.action] || h.action}</span> by {h.by}
                          {h.note && <span className="block text-slate-500 mt-0.5">{h.note}</span>}
                        </span>
                        <span className="text-xs text-slate-400 whitespace-nowrap">{formatDate(h.at)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Team tools: take down a live listing, correct it, or delete it */}
        {p && (p.status === 'live' || isAdmin) && (
          <div className="px-6 py-5 border-t border-slate-100">
            {tool ? (
              <div className="space-y-3">
                <p className="text-sm font-semibold text-slate-700">
                  {tool === 'delete'
                    ? 'Why is this listing deleted? It is removed for good, with its photos, and the reason is emailed to the owner.'
                    : 'Why is this listing taken down? The owner sees this, and can correct the listing and submit it again.'}
                </p>
                <textarea
                  value={toolReason}
                  onChange={(e) => setToolReason(e.target.value)}
                  rows={3}
                  maxLength={500}
                  placeholder="Write the reason"
                  className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-white text-sm text-slate-700 outline-none focus:border-[#1E88E5] focus:ring-2 focus:ring-[#1E88E5]/20 transition-all duration-200"
                />
                <div className="flex flex-wrap justify-end gap-3">
                  <button onClick={() => { setTool(null); setError('') }} disabled={saving} className="px-5 py-2.5 rounded-lg border border-slate-200 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors">
                    Back
                  </button>
                  <button onClick={runTool} disabled={saving} className="flex items-center gap-2 px-5 py-2.5 rounded-lg text-white text-sm font-semibold bg-red-600 hover:bg-red-700 transition-colors disabled:opacity-60">
                    {tool === 'delete' ? <Trash2 size={16} /> : <EyeOff size={16} />}
                    {saving ? 'Saving...' : tool === 'delete' ? 'Delete for good' : 'Take down'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                {p.status === 'live' && (
                  <>
                    <a href={propertyLink(p)} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors">
                      <ExternalLink size={15} />
                      Open on site
                    </a>
                    <button onClick={() => { setTool('take-down'); setToolReason('') }} className="flex items-center gap-2 px-4 py-2.5 rounded-lg border border-amber-200 bg-white text-amber-700 text-sm font-semibold hover:bg-amber-50 transition-colors">
                      <EyeOff size={15} />
                      Take down
                    </button>
                  </>
                )}
                {p.status === 'live' && (p.featured ? (
                  <span className="flex items-center gap-3 px-4 py-2 rounded-lg bg-amber-50 border border-amber-200 text-sm text-amber-900">
                    <Star size={15} fill="currentColor" />
                    Featured until {new Date(p.featuredUntil).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                    <button onClick={() => feature(0)} disabled={saving} className="font-semibold underline hover:no-underline disabled:opacity-50">Remove</button>
                  </span>
                ) : (
                  <span className="flex items-center gap-2">
                    <select value={featureDays} onChange={(e) => setFeatureDays(Number(e.target.value))} aria-label="Feature for how many days" className="px-3 py-2.5 rounded-lg border border-slate-200 bg-white text-sm text-slate-700">
                      <option value={7}>7 days</option>
                      <option value={15}>15 days</option>
                      <option value={30}>30 days</option>
                    </select>
                    <button onClick={() => feature(featureDays)} disabled={saving} className="flex items-center gap-2 px-4 py-2.5 rounded-lg border border-amber-300 bg-white text-amber-800 text-sm font-semibold hover:bg-amber-50 transition-colors disabled:opacity-50">
                      <Star size={15} />
                      Feature
                    </button>
                  </span>
                ))}
                {isAdmin && !['sold', 'rented'].includes(p.status) && (
                  <Link to={`/post-property?edit=${p.id}`} className="flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors">
                    <Pencil size={15} />
                    Edit listing
                  </Link>
                )}
                {isAdmin && (
                  <button onClick={() => { setTool('delete'); setToolReason('') }} className="sm:ml-auto flex items-center gap-2 px-4 py-2.5 rounded-lg border border-red-200 bg-white text-red-600 text-sm font-semibold hover:bg-red-50 transition-colors">
                    <Trash2 size={15} />
                    Delete
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* Decision bar: only for listings waiting for review */}
        {p?.status === 'in_review' && !tool && (
          <div className="p-6 border-t border-slate-100 bg-slate-50 rounded-b-2xl">
            {rejecting ? (
              <div className="space-y-3">
                <p className="text-sm font-semibold text-slate-700">Why is this listing rejected? The owner will see this.</p>
                <div className="flex flex-wrap gap-2">
                  {QUICK_REASONS.map((text) => (
                    <button
                      key={text}
                      type="button"
                      onClick={() => setReason(text)}
                      className="px-3 py-1.5 rounded-full text-xs font-medium border border-slate-200 bg-white text-slate-600 hover:border-[#1E88E5] transition-colors text-left"
                    >
                      {text.split('.')[0]}
                    </button>
                  ))}
                </div>
                <textarea
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  rows={3}
                  maxLength={500}
                  placeholder="Write what the owner needs to fix"
                  className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-white text-sm text-slate-700 outline-none focus:border-[#1E88E5] focus:ring-2 focus:ring-[#1E88E5]/20 transition-all duration-200"
                />
                <div className="flex flex-wrap justify-end gap-3">
                  <button
                    onClick={() => { setRejecting(false); setError('') }}
                    disabled={saving}
                    className="px-5 py-2.5 rounded-lg border border-slate-200 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
                  >
                    Back
                  </button>
                  <button
                    onClick={() => decide(false)}
                    disabled={saving}
                    className="flex items-center gap-2 px-5 py-2.5 rounded-lg text-white text-sm font-semibold bg-red-600 hover:bg-red-700 transition-colors disabled:opacity-60"
                  >
                    <XCircle size={16} />
                    {saving ? 'Saving...' : 'Reject listing'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-slate-500">Approving makes this listing visible to everyone.</p>
                <div className="flex gap-3">
                  <button
                    onClick={() => setRejecting(true)}
                    disabled={saving}
                    className="flex items-center gap-2 px-5 py-2.5 rounded-lg border border-red-200 bg-white text-red-600 text-sm font-semibold hover:bg-red-50 transition-colors"
                  >
                    <XCircle size={16} />
                    Reject
                  </button>
                  <button
                    onClick={() => decide(true)}
                    disabled={saving}
                    className="flex items-center gap-2 px-5 py-2.5 rounded-lg text-white text-sm font-semibold bg-[#193C06] hover:bg-[#0f2604] transition-colors disabled:opacity-60"
                  >
                    <CheckCircle2 size={16} />
                    {saving ? 'Saving...' : 'Approve and publish'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

/* ---------- Tabs ---------- */

const OverviewTab = ({ goToListings, canSeeUsers, goToUsers, goToMessages, goToReports, goToProjects }) => {
  const [stats, setStats] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    api
      .get('/admin/stats')
      .then((res) => { if (!cancelled) setStats(res) })
      .catch((err) => { if (!cancelled) setError(err.message) })
    return () => { cancelled = true }
  }, [])

  if (error) return <ErrorNote>Could not load the overview: {error}</ErrorNote>
  if (!stats) return <p className="text-slate-500">Loading...</p>

  const s = stats.properties.byStatus
  const r = stats.users.byRole
  return (
    <>
      <div className="mb-8">
        <h1 className="text-2xl sm:text-3xl font-bold" style={{ color: NAVY }}>Overview</h1>
        <p className="text-slate-500 mt-1">
          Today: {stats.today.newProperties} new {stats.today.newProperties === 1 ? 'listing' : 'listings'} and {stats.today.newUsers} new {stats.today.newUsers === 1 ? 'user' : 'users'}.
        </p>
      </div>

      {s.in_review > 0 && (
        <button
          onClick={() => goToListings('in_review')}
          className="w-full flex items-center justify-between gap-4 px-5 py-4 mb-6 rounded-2xl border border-amber-200 bg-amber-50 text-amber-800 text-left hover:shadow-md transition-all duration-200"
        >
          <span className="flex items-center gap-3 text-sm font-medium">
            <Clock size={18} className="flex-shrink-0" />
            {s.in_review} {s.in_review === 1 ? 'listing is' : 'listings are'} waiting for review.
          </span>
          <span className="text-sm font-semibold flex items-center gap-1 flex-shrink-0">Review now <ChevronRight size={16} /></span>
        </button>
      )}

      {stats.projects.inReview > 0 && (
        <button
          onClick={goToProjects}
          className="w-full flex items-center justify-between gap-4 px-5 py-4 mb-6 rounded-2xl border border-amber-200 bg-amber-50 text-amber-800 text-left hover:shadow-md transition-all duration-200"
        >
          <span className="flex items-center gap-3 text-sm font-medium">
            <Landmark size={18} className="flex-shrink-0" />
            {stats.projects.inReview} {stats.projects.inReview === 1 ? 'project is' : 'projects are'} waiting for review.
          </span>
          <span className="text-sm font-semibold flex items-center gap-1 flex-shrink-0">Review now <ChevronRight size={16} /></span>
        </button>
      )}

      {stats.reports.open > 0 && (
        <button
          onClick={goToReports}
          className="w-full flex items-center justify-between gap-4 px-5 py-4 mb-6 rounded-2xl border border-red-200 bg-red-50 text-red-700 text-left hover:shadow-md transition-all duration-200"
        >
          <span className="flex items-center gap-3 text-sm font-medium">
            <Flag size={18} className="flex-shrink-0" />
            {stats.reports.open} {stats.reports.open === 1 ? 'listing report is' : 'listing reports are'} waiting.
          </span>
          <span className="text-sm font-semibold flex items-center gap-1 flex-shrink-0">Check now <ChevronRight size={16} /></span>
        </button>
      )}

      {stats.messages.new > 0 && (
        <button
          onClick={goToMessages}
          className="w-full flex items-center justify-between gap-4 px-5 py-4 mb-6 rounded-2xl border border-blue-200 bg-blue-50 text-[#1565C0] text-left hover:shadow-md transition-all duration-200"
        >
          <span className="flex items-center gap-3 text-sm font-medium">
            <Mail size={18} className="flex-shrink-0" />
            {stats.messages.new} new {stats.messages.new === 1 ? 'message' : 'messages'} from the contact page.
          </span>
          <span className="text-sm font-semibold flex items-center gap-1 flex-shrink-0">Read now <ChevronRight size={16} /></span>
        </button>
      )}

      <h2 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">Listings</h2>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <StatCard icon={Clock} label="In review" value={s.in_review} iconBg="bg-amber-100" iconColor="text-amber-600" valueClass="text-amber-600" onClick={() => goToListings('in_review')} />
        <StatCard icon={CheckCircle2} label="Live" value={s.live} iconBg="bg-emerald-100" iconColor="text-emerald-600" valueClass="text-emerald-600" onClick={() => goToListings('live')} />
        <StatCard icon={XCircle} label="Rejected" value={s.rejected} iconBg="bg-red-100" iconColor="text-red-600" valueClass="text-red-600" onClick={() => goToListings('rejected')} />
        <StatCard icon={Building} label="All listings" value={stats.properties.total} iconBg="bg-slate-100" iconColor="text-slate-600" valueClass="text-slate-700" onClick={() => goToListings('all')} />
      </div>

      <h2 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">Users</h2>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard icon={Users} label="All users" value={stats.users.total} iconBg="bg-blue-50" iconColor="text-[#1E88E5]" valueClass="text-[#1E88E5]" onClick={canSeeUsers ? goToUsers : undefined} />
        <StatCard icon={Search} label="Buyers" value={r.buyer} iconBg="bg-slate-100" iconColor="text-slate-600" valueClass="text-slate-700" />
        <StatCard icon={Home} label="Owners" value={r.owner} iconBg="bg-slate-100" iconColor="text-slate-600" valueClass="text-slate-700" />
        <StatCard icon={Building} label="Builders and consultants" value={r.builder + r.consultant} iconBg="bg-slate-100" iconColor="text-slate-600" valueClass="text-slate-700" />
      </div>

      <h2 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3 mt-8">Activity</h2>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard icon={Phone} label="Buyer leads" value={stats.leads.total} iconBg="bg-purple-100" iconColor="text-purple-600" valueClass="text-purple-600" />
        <StatCard icon={Mail} label="New messages" value={stats.messages.new} iconBg="bg-blue-50" iconColor="text-[#1E88E5]" valueClass="text-[#1E88E5]" onClick={goToMessages} />
        <StatCard icon={Flag} label="Open reports" value={stats.reports.open} iconBg="bg-red-50" iconColor="text-red-600" valueClass="text-red-600" onClick={goToReports} />
        <StatCard icon={Users} label="Newsletter sign-ups" value={stats.messages.subscribers} iconBg="bg-slate-100" iconColor="text-slate-600" valueClass="text-slate-700" />
      </div>

      <h2 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3 mt-8">Last 30 days</h2>
      <AdminTrends />
    </>
  )
}

const ListingsTab = ({ status, setStatus, canExport }) => {
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [reviewId, setReviewId] = useState(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let cancelled = false
    // Wait a moment after typing before searching
    const timer = setTimeout(() => {
      api
        .get(`/admin/properties?status=${status}&page=${page}&search=${encodeURIComponent(search)}`)
        .then((res) => { if (!cancelled) { setResult(res); setError('') } })
        .catch((err) => { if (!cancelled) setError(err.message) })
    }, search ? 300 : 0)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [status, page, search, reloadKey])

  const changeStatus = (next) => { setStatus(next); setPage(1) }

  return (
    <>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold" style={{ color: NAVY }}>Listings</h1>
          <p className="text-slate-500 mt-1">Review new listings and approve or reject them</p>
        </div>
        {canExport && <DownloadButton path="/admin/properties/export.csv" />}
      </div>

      <div className="flex flex-col lg:flex-row lg:items-center gap-4 mb-6">
        <div className="flex flex-wrap gap-2">
          {LISTING_FILTERS.map((f) => (
            <button
              key={f.id}
              onClick={() => changeStatus(f.id)}
              className="px-4 py-2.5 rounded-xl text-sm font-semibold transition-all duration-200"
              style={{
                backgroundColor: status === f.id ? NAVY : '#fff',
                color: status === f.id ? '#fff' : '#334155',
                border: `1px solid ${status === f.id ? NAVY : '#E2E8F0'}`,
              }}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="relative flex-1">
          <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1) }}
            placeholder="Search by title, city, locality, PIN code or owner email..."
            className="w-full pl-12 pr-4 py-3 rounded-xl border border-slate-200 outline-none focus:border-[#1E88E5] focus:ring-2 focus:ring-[#1E88E5]/20 transition-all duration-200"
          />
        </div>
      </div>

      {notice && (
        <div className="flex items-start justify-between gap-4 px-5 py-4 mb-6 rounded-2xl border border-emerald-200 bg-emerald-50 text-emerald-800">
          <p className="text-sm font-medium">{notice}</p>
          <button onClick={() => setNotice('')} className="text-sm font-semibold hover:underline flex-shrink-0">Dismiss</button>
        </div>
      )}
      {error && <ErrorNote>Could not load listings: {error}</ErrorNote>}

      <div className="space-y-4">
        {result?.properties.map((p) => (
          <div key={p.id} className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden hover:shadow-lg transition-all duration-300 flex flex-col sm:flex-row">
            <div className="sm:w-52 h-40 sm:h-auto flex-shrink-0 bg-slate-100">
              {p.coverImage ? (
                <img src={fileUrl(p.coverThumb || p.coverImage)} loading="lazy" alt={p.title} className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full min-h-[8rem] flex flex-col items-center justify-center text-slate-400">
                  <ImageOff size={28} />
                  <span className="text-xs mt-2">No photo</span>
                </div>
              )}
            </div>
            <div className="flex-1 min-w-0 p-5 flex flex-col sm:flex-row sm:items-center gap-4">
              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2 mb-1.5">
                  <StatusBadge status={p.status} />
                  <span className="text-xs text-slate-500 capitalize">{p.category} · {p.listingFor === 'rent' ? 'Rent' : 'Sale'}</span>
                </div>
                <h3 className="font-bold text-lg truncate" style={{ color: NAVY }}>{p.title}</h3>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-500 mt-1">
                  <span className="flex items-center gap-1.5"><MapPin size={14} />{p.location}</span>
                  <span>{p.images.length} {p.images.length === 1 ? 'photo' : 'photos'}</span>
                  <span>Posted {formatDate(p.createdAt)}</span>
                </div>
                <p className="text-sm text-slate-500 mt-1 truncate">
                  By <span className="font-medium text-slate-700">{p.owner.name}</span> ({p.owner.role}) · {p.owner.email}
                </p>
                {(p.verified || p.documentCount > 0) && (
                  <p className={`text-xs font-semibold mt-1.5 ${p.verified ? 'text-emerald-700' : 'text-[#1E88E5]'}`}>
                    {p.verified ? 'Verified: ownership papers checked' : `${p.documentCount} ownership ${p.documentCount === 1 ? 'paper' : 'papers'} waiting to be checked`}
                  </p>
                )}
                {p.possibleDuplicate && (
                  <p className="text-xs font-semibold text-amber-700 mt-1.5">
                    Looks like a listing already posted by {p.possibleDuplicate.sameOwner ? 'the same person' : 'someone else'}:{' '}
                    <a href={`/listing/${p.possibleDuplicate.id}`} target="_blank" rel="noopener noreferrer" className="underline">{p.possibleDuplicate.title}</a>
                  </p>
                )}
              </div>
              <div className="flex sm:flex-col items-center sm:items-end justify-between gap-3 flex-shrink-0">
                <p className="text-xl font-bold" style={{ color: NAVY }}>{p.priceDisplay}</p>
                <button
                  onClick={() => setReviewId(p.id)}
                  className="flex items-center gap-2 px-5 py-2.5 rounded-lg text-white text-sm font-semibold transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg"
                  style={{ backgroundColor: p.status === 'in_review' ? BLUE : NAVY }}
                >
                  <Eye size={16} />
                  {p.status === 'in_review' ? 'Review' : 'Manage'}
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {result && result.properties.length === 0 && !error && (
        <div className="text-center py-16">
          <CheckCircle2 size={64} className="mx-auto text-slate-300 mb-4" />
          <h3 className="text-xl font-semibold text-slate-600 mb-2">
            {status === 'in_review' && !search ? 'Nothing waiting for review' : 'No listings found'}
          </h3>
          <p className="text-slate-400">
            {status === 'in_review' && !search ? 'New listings will appear here when owners submit them.' : 'Try a different filter or search.'}
          </p>
        </div>
      )}

      {result && <Pager page={result.page} pageSize={result.pageSize} total={result.total} onChange={setPage} />}

      {reviewId && (
        <ReviewModal
          propertyId={reviewId}
          onClose={() => setReviewId(null)}
          onDecided={(message) => {
            setReviewId(null)
            setNotice(message)
            setReloadKey((k) => k + 1)
          }}
        />
      )}
    </>
  )
}

const UsersTab = ({ currentUserId }) => {
  const [role, setRole] = useState('all')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState(null)

  const load = useCallback(() => {
    return api
      .get(`/admin/users?role=${role}&page=${page}&search=${encodeURIComponent(search)}`)
      .then((res) => { setResult(res); setError('') })
      .catch((err) => setError(err.message))
  }, [role, page, search])

  useEffect(() => {
    const timer = setTimeout(load, search ? 300 : 0)
    return () => clearTimeout(timer)
  }, [load, search])

  const changeStatus = async (user) => {
    const suspend = user.status === 'active'
    const question = suspend
      ? `Suspend ${user.name}? They will be signed out and will not be able to sign in.`
      : `Reactivate ${user.name}? They will be able to sign in again.`
    if (!window.confirm(question)) return
    setBusyId(user.id)
    try {
      await api.post(`/admin/users/${user.id}/status`, { status: suspend ? 'suspended' : 'active' })
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusyId(null)
    }
  }

  const changeRole = async (user, newRole) => {
    if (!window.confirm(`Change ${user.name} from ${user.role} to ${newRole}?${['admin', 'moderator'].includes(newRole) ? ` As ${newRole} they can use this admin panel.` : ''}`)) return
    setBusyId(user.id)
    setError('')
    try {
      await api.post(`/admin/users/${user.id}/role`, { role: newRole })
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusyId(null)
    }
  }

  // For someone who lost their phone and their backup codes
  const resetTwoStep = async (user) => {
    if (!window.confirm(`Turn off two-step login for ${user.name}? They will sign in with only their password until they set it up again. Do this only if you are sure it is really them asking.`)) return
    setBusyId(user.id)
    try {
      await api.post(`/admin/users/${user.id}/two-step-off`)
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusyId(null)
    }
  }

  const deleteUser = async (user) => {
    const reason = window.prompt(`Delete ${user.name} for good? Their ${user.listingCount} listing(s), photos, enquiries and visits are deleted too, and this cannot be undone. To only block them, use Suspend.\n\nWrite the reason (kept in the admin record):`)
    if (reason === null) return
    setBusyId(user.id)
    setError('')
    try {
      await api.post(`/admin/users/${user.id}/delete`, { reason })
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusyId(null)
    }
  }

  return (
    <>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold" style={{ color: NAVY }}>Users</h1>
          <p className="text-slate-500 mt-1">Everyone registered on Nestnbest</p>
        </div>
        <DownloadButton path="/admin/users/export.csv" />
      </div>

      <div className="flex flex-col lg:flex-row lg:items-center gap-4 mb-6">
        <select
          value={role}
          onChange={(e) => { setRole(e.target.value); setPage(1) }}
          className="px-4 py-3 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-700 outline-none focus:border-[#1E88E5] capitalize"
        >
          {ROLE_FILTERS.map((r) => (
            <option key={r} value={r}>{r === 'all' ? 'All roles' : r}</option>
          ))}
        </select>
        <div className="relative flex-1">
          <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1) }}
            placeholder="Search by name, email or phone..."
            className="w-full pl-12 pr-4 py-3 rounded-xl border border-slate-200 outline-none focus:border-[#1E88E5] focus:ring-2 focus:ring-[#1E88E5]/20 transition-all duration-200"
          />
        </div>
      </div>

      {error && <ErrorNote>{error}</ErrorNote>}

      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead>
            <tr className="text-xs font-semibold text-slate-400 uppercase tracking-wider border-b border-slate-100">
              <th className="px-5 py-4">User</th>
              <th className="px-5 py-4">Role</th>
              <th className="px-5 py-4">Phone</th>
              <th className="px-5 py-4">Listings</th>
              <th className="px-5 py-4">Joined</th>
              <th className="px-5 py-4">Status</th>
              <th className="px-5 py-4" />
            </tr>
          </thead>
          <tbody>
            {result?.users.map((u) => {
              const isStaffAdmin = u.role === 'admin'
              return (
                <tr key={u.id} className="border-b border-slate-50 last:border-b-0">
                  <td className="px-5 py-4">
                    <p className="font-semibold text-slate-800">{u.name}</p>
                    <p className="text-slate-500 flex items-center gap-1.5">
                      {u.email}
                      {u.emailVerified && <ShieldCheck size={13} className="text-emerald-600" />}
                    </p>
                  </td>
                  <td className="px-5 py-4 capitalize text-slate-600">
                    {u.id === currentUserId || isStaffAdmin ? u.role : (
                      <select
                        value={u.role}
                        onChange={(e) => changeRole(u, e.target.value)}
                        disabled={busyId === u.id}
                        aria-label={`Role of ${u.name}`}
                        className="px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-sm capitalize outline-none focus:border-[#1E88E5]"
                      >
                        {ROLE_FILTERS.filter((r) => r !== 'all').map((r) => <option key={r} value={r}>{r}</option>)}
                      </select>
                    )}
                  </td>
                  <td className="px-5 py-4 text-slate-600 whitespace-nowrap">
                    <span className="flex items-center gap-1.5">
                      {u.phone ? `${u.countryCode || ''} ${u.phone}` : '—'}
                      {u.phoneVerified && <ShieldCheck size={13} className="text-emerald-600" />}
                    </span>
                  </td>
                  <td className="px-5 py-4 text-slate-600">{u.listingCount}</td>
                  <td className="px-5 py-4 text-slate-600 whitespace-nowrap">{formatDate(u.createdAt)}</td>
                  <td className="px-5 py-4">
                    <span className={`px-3 py-1 rounded-full text-xs font-semibold ${u.status === 'active' ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>
                      {u.status === 'active' ? 'Active' : 'Suspended'}
                    </span>
                    {u.twoStep && (
                      <span className="flex items-center gap-1.5 mt-1.5 text-xs text-slate-500 whitespace-nowrap">
                        <ShieldCheck size={13} className="text-emerald-600" /> Two-step on
                        {u.id !== currentUserId && (
                          <button onClick={() => resetTwoStep(u)} disabled={busyId === u.id} className="font-semibold text-[#1E88E5] hover:underline disabled:opacity-50">Reset</button>
                        )}
                      </span>
                    )}
                  </td>
                  <td className="px-5 py-4 text-right whitespace-nowrap">
                    {u.id === currentUserId ? (
                      <span className="text-xs text-slate-400">You</span>
                    ) : isStaffAdmin ? (
                      <span className="text-xs text-slate-400">Admin</span>
                    ) : (
                      <button
                        onClick={() => changeStatus(u)}
                        disabled={busyId === u.id}
                        className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border text-sm font-medium transition-colors disabled:opacity-50 ${
                          u.status === 'active' ? 'border-red-200 text-red-600 hover:bg-red-50' : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                        }`}
                      >
                        {u.status === 'active' ? <UserX size={15} /> : <UserCheck size={15} />}
                        {u.status === 'active' ? 'Suspend' : 'Reactivate'}
                      </button>
                    )}
                    {u.id !== currentUserId && !isStaffAdmin && (
                      <button
                        onClick={() => deleteUser(u)}
                        disabled={busyId === u.id}
                        aria-label={`Delete ${u.name}`}
                        title="Delete this user for good"
                        className="inline-flex items-center ml-2 px-3 py-2 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 disabled:opacity-50 align-middle"
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {result && result.users.length === 0 && (
          <p className="text-center text-slate-400 py-12">No users found.</p>
        )}
      </div>

      {result && <Pager page={result.page} pageSize={result.pageSize} total={result.total} onChange={setPage} />}
    </>
  )
}

const MessagesTab = () => {
  const [status, setStatus] = useState('new')
  const [page, setPage] = useState(1)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let cancelled = false
    api
      .get(`/admin/messages?status=${status}&page=${page}`)
      .then((res) => { if (!cancelled) { setResult(res); setError('') } })
      .catch((err) => { if (!cancelled) setError(err.message) })
    return () => { cancelled = true }
  }, [status, page, reloadKey])

  const mark = async (message, next) => {
    try {
      await api.post(`/admin/messages/${message.id}/status`, { status: next })
      setReloadKey((k) => k + 1)
    } catch (err) {
      setError(err.message)
    }
  }

  return (
    <>
      <div className="mb-6">
        <h1 className="text-2xl sm:text-3xl font-bold" style={{ color: NAVY }}>Messages</h1>
        <p className="text-slate-500 mt-1">Sent from the contact page and job applications</p>
      </div>

      <div className="flex flex-wrap gap-2 mb-6">
        {[['new', 'New'], ['handled', 'Handled'], ['all', 'All']].map(([id, label]) => (
          <button
            key={id}
            onClick={() => { setStatus(id); setPage(1) }}
            className="px-4 py-2.5 rounded-xl text-sm font-semibold transition-all duration-200"
            style={{ backgroundColor: status === id ? NAVY : '#fff', color: status === id ? '#fff' : '#334155', border: `1px solid ${status === id ? NAVY : '#E2E8F0'}` }}
          >
            {label}
          </button>
        ))}
      </div>

      {error && <ErrorNote>{error}</ErrorNote>}

      <div className="space-y-4">
        {result?.messages.map((m) => (
          <div key={m.id} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 sm:p-6">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 mb-1.5">
                  <span className={`px-3 py-1 rounded-full text-xs font-semibold ${m.kind === 'job' ? 'bg-purple-100 text-purple-700' : m.kind === 'feedback' ? 'bg-amber-100 text-amber-800' : 'bg-blue-50 text-[#1E88E5]'}`}>
                    {m.kind === 'job' ? 'Job application' : m.kind === 'feedback' ? 'Feedback' : 'Contact'}
                  </span>
                  {m.rating && <span className="text-sm font-semibold text-slate-700 whitespace-nowrap" title={`Rated ${m.rating} out of 5`}>{'★'.repeat(m.rating)}<span className="text-slate-300">{'★'.repeat(5 - m.rating)}</span></span>}
                  <span className="text-sm font-semibold text-slate-700">{m.subject}</span>
                </div>
                <h3 className="font-bold text-lg" style={{ color: NAVY }}>{m.name}</h3>
              </div>
              <span className="text-xs text-slate-400 whitespace-nowrap">{formatDate(m.createdAt)}</span>
            </div>
            <p className="mt-3 px-4 py-3 rounded-xl bg-slate-50 border border-slate-100 text-sm text-slate-700 whitespace-pre-line break-words">{m.message}</p>
            <div className="flex flex-wrap items-center gap-2 mt-4">
              {m.email && (
                <a href={`mailto:${m.email}`} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50">
                  <Mail size={14} />{m.email}
                </a>
              )}
              {m.page && <a href={m.page} target="_blank" rel="noreferrer" className="text-sm text-slate-500 hover:underline break-all">Written on {m.page}</a>}
              {m.phone && (
                <a href={`tel:${m.phone.replace(/[^\d+]/g, '')}`} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50">
                  <Phone size={14} />{m.phone}
                </a>
              )}
              <button
                onClick={() => mark(m, m.status === 'new' ? 'handled' : 'new')}
                className="sm:ml-auto inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold transition-colors"
                style={m.status === 'new' ? { backgroundColor: NAVY, color: '#fff' } : { border: '1px solid #E2E8F0', color: '#334155' }}
              >
                <CheckCircle2 size={15} />
                {m.status === 'new' ? 'Mark as handled' : 'Mark as new'}
              </button>
            </div>
          </div>
        ))}
      </div>

      {result && result.messages.length === 0 && !error && (
        <div className="text-center py-16">
          <Mail size={64} className="mx-auto text-slate-300 mb-4" />
          <h3 className="text-xl font-semibold text-slate-600 mb-2">{status === 'new' ? 'No new messages' : 'No messages'}</h3>
          <p className="text-slate-400">Messages from the contact page appear here.</p>
        </div>
      )}

      {result && <Pager page={result.page} pageSize={result.pageSize} total={result.total} onChange={setPage} />}
    </>
  )
}

const ProjectsTab = () => {
  const [status, setStatus] = useState('in_review')
  const [page, setPage] = useState(1)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [asking, setAsking] = useState(null) // { id, action } while the reason is written
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let cancelled = false
    api
      .get(`/admin/projects?status=${status}&page=${page}`)
      .then((res) => { if (!cancelled) { setResult(res); setError('') } })
      .catch((err) => { if (!cancelled) setError(err.message) })
    return () => { cancelled = true }
  }, [status, page, reloadKey])

  const decide = async (project, action) => {
    if (action !== 'approve' && reason.trim().length < 5) {
      setError('Please write a reason. It is emailed to the builder.')
      return
    }
    setBusy(true)
    setError('')
    try {
      await api.post(`/admin/projects/${project.id}/decision`, action === 'approve' ? { action } : { action, reason: reason.trim() })
      setNotice(action === 'approve' ? `"${project.name}" was approved and is now live.` : `"${project.name}" is off the site and the builder was told why.`)
      setAsking(null)
      setReason('')
      setReloadKey((k) => k + 1)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="mb-6">
        <h1 className="text-2xl sm:text-3xl font-bold" style={{ color: NAVY }}>Projects</h1>
        <p className="text-slate-500 mt-1">Project pages created by builders and consultants</p>
      </div>

      <div className="flex flex-wrap gap-2 mb-6">
        {[['in_review', 'In review'], ['live', 'Live'], ['rejected', 'Rejected'], ['all', 'All']].map(([id, label]) => (
          <button
            key={id}
            onClick={() => { setStatus(id); setPage(1); setNotice('') }}
            className="px-4 py-2.5 rounded-xl text-sm font-semibold transition-all duration-200"
            style={{ backgroundColor: status === id ? NAVY : '#fff', color: status === id ? '#fff' : '#334155', border: `1px solid ${status === id ? NAVY : '#E2E8F0'}` }}
          >
            {label}
          </button>
        ))}
      </div>

      {notice && (
        <div role="status" className="flex items-center gap-2 px-5 py-4 mb-6 rounded-2xl border border-emerald-200 bg-emerald-50 text-emerald-800 text-sm font-medium">
          <CheckCircle2 size={16} className="flex-shrink-0" />
          {notice}
        </div>
      )}
      {error && <ErrorNote>{error}</ErrorNote>}

      <div className="space-y-4">
        {result?.projects.map((p) => (
          <div key={p.id} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 sm:p-6">
            <div className="flex flex-col sm:flex-row gap-5">
              <div className="w-full sm:w-48 h-36 rounded-xl overflow-hidden bg-slate-100 flex-shrink-0 flex items-center justify-center text-slate-400">
                {p.coverThumb ? <img src={fileUrl(p.coverThumb)} alt={p.name} loading="lazy" className="w-full h-full object-cover" /> : <ImageOff size={26} />}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-bold text-lg break-words" style={{ color: NAVY }}>{p.name}</h3>
                  <StatusBadge status={p.status} />
                  <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600">{p.stage}</span>
                </div>
                <p className="text-sm text-slate-600 mt-1">by {p.builderName} · {p.location} · {p.priceDisplay}</p>
                <p className="text-sm text-slate-500 mt-1">
                  {[p.unitTypes, p.possession && `Possession ${p.possession}`, p.reraId ? `RERA ${p.reraId}` : 'No RERA number', `${p.images.length} photos`, `${p.listingCount} listings attached`].filter(Boolean).join(' · ')}
                </p>
                {p.description && <p className="text-sm text-slate-500 mt-2 line-clamp-3 break-words">{p.description}</p>}
                {p.status === 'rejected' && p.rejectionReason && <p className="text-sm text-red-700 mt-2"><span className="font-semibold">Reason given:</span> {p.rejectionReason}</p>}
                <p className="text-xs text-slate-400 mt-2">Created by {p.owner.name} ({p.owner.role}, {p.owner.email}) · updated {formatDate(p.updatedAt)}</p>
              </div>
            </div>

            {asking?.id === p.id ? (
              <div className="mt-4 pt-4 border-t border-slate-100 space-y-3">
                <p className="text-sm font-semibold text-slate-700">{asking.action === 'reject' ? 'Why is this project rejected?' : 'Why is this project taken down?'} The builder sees this.</p>
                <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={500} placeholder="Write the reason" className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-white text-sm text-slate-700 outline-none focus:border-[#1E88E5]" />
                <div className="flex flex-wrap justify-end gap-3">
                  <button onClick={() => { setAsking(null); setError('') }} disabled={busy} className="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50">Back</button>
                  <button onClick={() => decide(p, asking.action)} disabled={busy} className="flex items-center gap-2 px-4 py-2 rounded-lg bg-red-600 text-white text-sm font-semibold hover:bg-red-700 disabled:opacity-60">
                    <XCircle size={15} />
                    {asking.action === 'reject' ? 'Reject project' : 'Take down'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2 mt-4 pt-4 border-t border-slate-100">
                <a href={projectLink(p)} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                  <ExternalLink size={15} />
                  Open page
                </a>
                {p.status === 'in_review' && (
                  <>
                    <button onClick={() => { setAsking({ id: p.id, action: 'reject' }); setReason(''); setError('') }} className="sm:ml-auto flex items-center gap-1.5 px-4 py-2 rounded-lg border border-red-200 text-red-600 text-sm font-semibold hover:bg-red-50">
                      <XCircle size={15} />
                      Reject
                    </button>
                    <button onClick={() => decide(p, 'approve')} disabled={busy} className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-white text-sm font-semibold bg-[#193C06] hover:bg-[#0f2604] disabled:opacity-60">
                      <CheckCircle2 size={15} />
                      Approve and publish
                    </button>
                  </>
                )}
                {p.status === 'live' && (
                  <button onClick={() => { setAsking({ id: p.id, action: 'take_down' }); setReason(''); setError('') }} className="sm:ml-auto flex items-center gap-1.5 px-4 py-2 rounded-lg border border-amber-200 text-amber-700 text-sm font-semibold hover:bg-amber-50">
                    <EyeOff size={15} />
                    Take down
                  </button>
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      {result && result.projects.length === 0 && !error && (
        <div className="text-center py-16">
          <Landmark size={64} className="mx-auto text-slate-300 mb-4" />
          <h3 className="text-xl font-semibold text-slate-600 mb-2">{status === 'in_review' ? 'No projects waiting for review' : 'No projects here'}</h3>
          <p className="text-slate-400">When a builder creates a project page, it appears here for approval.</p>
        </div>
      )}

      {result && <Pager page={result.page} pageSize={result.pageSize} total={result.total} onChange={setPage} />}
    </>
  )
}

const REPORT_REASONS = {
  sold_or_rented: 'Already sold or rented',
  wrong_info: 'Wrong information',
  fake: 'Fake listing',
  duplicate: 'Duplicate listing',
  broker_as_owner: 'Broker posing as owner',
  other: 'Other',
}

const ReportsTab = () => {
  const [status, setStatus] = useState('open')
  const [page, setPage] = useState(1)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [reviewId, setReviewId] = useState(null)
  const [takingDown, setTakingDown] = useState(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let cancelled = false
    api
      .get(`/admin/reports?status=${status}&page=${page}`)
      .then((res) => { if (!cancelled) { setResult(res); setError('') } })
      .catch((err) => { if (!cancelled) setError(err.message) })
    return () => { cancelled = true }
  }, [status, page, reloadKey])

  const resolve = async (report, body, done) => {
    setBusy(true)
    setError('')
    try {
      await api.post(`/admin/reports/${report.id}/resolve`, body)
      setNotice(done)
      setTakingDown(null)
      setReason('')
      setReloadKey((k) => k + 1)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="mb-6">
        <h1 className="text-2xl sm:text-3xl font-bold" style={{ color: NAVY }}>Reports</h1>
        <p className="text-slate-500 mt-1">Listings that users flagged as wrong, sold or fake</p>
      </div>

      <div className="flex flex-wrap gap-2 mb-6">
        {[['open', 'Open'], ['resolved', 'Handled']].map(([id, label]) => (
          <button
            key={id}
            onClick={() => { setStatus(id); setPage(1); setNotice('') }}
            className="px-4 py-2.5 rounded-xl text-sm font-semibold transition-all duration-200"
            style={{ backgroundColor: status === id ? NAVY : '#fff', color: status === id ? '#fff' : '#334155', border: `1px solid ${status === id ? NAVY : '#E2E8F0'}` }}
          >
            {label}
          </button>
        ))}
      </div>

      {notice && (
        <div role="status" className="flex items-center gap-2 px-5 py-4 mb-6 rounded-2xl border border-emerald-200 bg-emerald-50 text-emerald-800 text-sm font-medium">
          <CheckCircle2 size={16} className="flex-shrink-0" />
          {notice}
        </div>
      )}
      {error && <ErrorNote>{error}</ErrorNote>}

      <div className="space-y-4">
        {result?.reports.map((r) => (
          <div key={r.id} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 sm:p-6">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 mb-1.5">
                  <span className="px-3 py-1 rounded-full text-xs font-semibold bg-red-50 text-red-700">{REPORT_REASONS[r.reason] || r.reason}</span>
                  {r.reportsOnListing > 1 && <span className="px-3 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-700">{r.reportsOnListing} reports on this listing</span>}
                  {r.resolution && <span className="px-3 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-600">{r.resolution === 'taken_down' ? 'Listing taken down' : 'Dismissed'}</span>}
                </div>
                <h3 className="font-bold text-lg break-words" style={{ color: NAVY }}>{r.property.title}</h3>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1 text-sm text-slate-500">
                  {r.property.location && <span className="flex items-center gap-1.5"><MapPin size={14} />{r.property.location}</span>}
                  <StatusBadge status={r.property.status} />
                </div>
              </div>
              <span className="text-xs text-slate-400 whitespace-nowrap">{formatDate(r.createdAt)}</span>
            </div>
            {r.details && <p className="mt-3 px-4 py-3 rounded-xl bg-slate-50 border border-slate-100 text-sm text-slate-700 whitespace-pre-line break-words">“{r.details}”</p>}
            <p className="text-xs text-slate-400 mt-3">Reported by {r.reporter.name} ({r.reporter.email})</p>

            {takingDown === r.id ? (
              <div className="mt-4 pt-4 border-t border-slate-100 space-y-3">
                <p className="text-sm font-semibold text-slate-700">Why is this listing taken down? The owner sees this.</p>
                <textarea
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  rows={2}
                  maxLength={500}
                  placeholder="Write the reason"
                  className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-white text-sm text-slate-700 outline-none focus:border-[#1E88E5]"
                />
                <div className="flex flex-wrap justify-end gap-3">
                  <button onClick={() => setTakingDown(null)} disabled={busy} className="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50">Back</button>
                  <button
                    onClick={() => (reason.trim().length < 5
                      ? setError('Please write a reason. It is emailed to the owner.')
                      : resolve(r, { action: 'take_down', reason: reason.trim() }, 'The listing was taken off the site and the owner was told why.'))}
                    disabled={busy}
                    className="flex items-center gap-2 px-4 py-2 rounded-lg bg-red-600 text-white text-sm font-semibold hover:bg-red-700 disabled:opacity-60"
                  >
                    <EyeOff size={15} />
                    Take down
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2 mt-4 pt-4 border-t border-slate-100">
                <button onClick={() => setReviewId(r.property.id)} className="flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                  <Eye size={15} />
                  View listing
                </button>
                {r.status === 'open' && (
                  <>
                    <button onClick={() => resolve(r, { action: 'dismiss' }, 'The report was dismissed. The listing stays as it is.')} disabled={busy} className="sm:ml-auto flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60">
                      <CheckCircle2 size={15} />
                      Nothing wrong, dismiss
                    </button>
                    {r.property.status === 'live' && (
                      <button onClick={() => { setTakingDown(r.id); setReason(''); setError('') }} className="flex items-center gap-1.5 px-4 py-2 rounded-lg border border-red-200 text-red-600 text-sm font-semibold hover:bg-red-50">
                        <EyeOff size={15} />
                        Take listing down
                      </button>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      {result && result.reports.length === 0 && !error && (
        <div className="text-center py-16">
          <Flag size={64} className="mx-auto text-slate-300 mb-4" />
          <h3 className="text-xl font-semibold text-slate-600 mb-2">{status === 'open' ? 'No open reports' : 'No handled reports yet'}</h3>
          <p className="text-slate-400">When a user reports a listing, it appears here.</p>
        </div>
      )}

      {result && <Pager page={result.page} pageSize={result.pageSize} total={result.total} onChange={setPage} />}

      {reviewId && (
        <ReviewModal
          propertyId={reviewId}
          onClose={() => setReviewId(null)}
          onDecided={(message) => { setReviewId(null); setNotice(message); setReloadKey((k) => k + 1) }}
        />
      )}
    </>
  )
}

const CitiesTab = () => {
  const [cities, setCities] = useState(null)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [newCity, setNewCity] = useState({ name: '', state: '' })
  const [drafts, setDrafts] = useState({})
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let cancelled = false
    api
      .get('/admin/locations')
      .then((res) => { if (!cancelled) setCities(res.cities) })
      .catch((err) => { if (!cancelled) setError(err.message) })
    return () => { cancelled = true }
  }, [reloadKey])

  // Every change reloads this list and the lists used by the rest of the site
  const run = async (send) => {
    setBusy(true)
    setError('')
    try {
      await send()
      setReloadKey((k) => k + 1)
      loadLocations(true)
      return true
    } catch (err) {
      setError(err.message)
      return false
    } finally {
      setBusy(false)
    }
  }

  const addCity = async (e) => {
    e.preventDefault()
    if (await run(() => api.post('/admin/cities', newCity))) setNewCity({ name: '', state: '' })
  }
  const addLocalities = async (e, city) => {
    e.preventDefault()
    const names = (drafts[city.id] || '').split(/[,\n]/).map((n) => n.trim()).filter(Boolean)
    if (names.length === 0) return
    if (await run(() => api.post(`/admin/cities/${city.id}/localities`, { names }))) setDrafts((d) => ({ ...d, [city.id]: '' }))
  }
  const removeCity = (city) => {
    if (window.confirm(`Remove ${city.name} and its ${city.localities.length} localities from the lists? Listings in ${city.name} are not changed.`)) {
      run(() => api.delete(`/admin/cities/${city.id}`))
    }
  }

  const inputClass = 'px-4 py-2.5 rounded-lg border border-slate-200 bg-white text-sm text-slate-700 outline-none focus:border-[#1E88E5]'

  return (
    <>
      <div className="mb-6">
        <h1 className="text-2xl sm:text-3xl font-bold" style={{ color: NAVY }}>Cities and localities</h1>
        <p className="text-slate-500 mt-1">The places offered in the menus, the search page and the post-property form. People can still type a place that is not listed.</p>
      </div>

      {error && <ErrorNote>{error}</ErrorNote>}

      <form onSubmit={addCity} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 mb-6 flex flex-col sm:flex-row gap-3">
        <input className={`${inputClass} flex-1`} placeholder="New city, e.g. Lucknow" aria-label="New city name" value={newCity.name} onChange={(e) => setNewCity({ ...newCity, name: e.target.value })} required minLength={2} maxLength={60} />
        <input className={`${inputClass} flex-1`} placeholder="State or region, e.g. Uttar Pradesh" aria-label="State or region" value={newCity.state} onChange={(e) => setNewCity({ ...newCity, state: e.target.value })} maxLength={60} />
        <button type="submit" disabled={busy} className="flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg text-white text-sm font-semibold disabled:opacity-60" style={{ backgroundColor: NAVY }}>
          <Plus size={16} />
          Add city
        </button>
      </form>

      {!cities && !error && <div className="h-40 rounded-2xl bg-slate-100 animate-pulse" />}

      <div className="space-y-4">
        {cities?.map((city) => (
          <div key={city.id} className={`bg-white rounded-2xl border shadow-sm p-5 sm:p-6 ${city.active ? 'border-slate-100' : 'border-slate-200 opacity-70'}`}>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-bold text-lg" style={{ color: NAVY }}>{city.name}</h3>
                  {city.launch && <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-700">Launch city</span>}
                  {!city.active && <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-200 text-slate-600">Hidden</span>}
                </div>
                <p className="text-sm text-slate-500 mt-0.5">{[city.state, `${city.liveListings} live ${city.liveListings === 1 ? 'listing' : 'listings'}`, `${city.localities.length} localities`].filter(Boolean).join(' · ')}</p>
              </div>
              <div className="flex flex-wrap gap-2 flex-shrink-0">
                <button onClick={() => run(() => api.patch(`/admin/cities/${city.id}`, { launch: !city.launch }))} disabled={busy} className="px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                  {city.launch ? 'Remove from launch cities' : 'Make launch city'}
                </button>
                <button onClick={() => run(() => api.patch(`/admin/cities/${city.id}`, { active: !city.active }))} disabled={busy} className="px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                  {city.active ? 'Hide' : 'Show'}
                </button>
                <button onClick={() => removeCity(city)} disabled={busy} aria-label={`Remove ${city.name}`} className="px-3 py-2 rounded-lg border border-red-200 text-red-600 hover:bg-red-50">
                  <Trash2 size={14} />
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 mt-4">
              {city.localities.map((l) => (
                <span key={l.id} className="inline-flex items-center gap-1 pl-3 pr-1.5 py-1 rounded-full bg-slate-100 text-xs font-medium text-slate-700">
                  {l.name}
                  <button onClick={() => run(() => api.delete(`/admin/localities/${l.id}`))} disabled={busy} aria-label={`Remove ${l.name}`} className="p-0.5 rounded-full hover:bg-slate-300 text-slate-500">
                    <X size={12} />
                  </button>
                </span>
              ))}
              {city.localities.length === 0 && <span className="text-sm text-slate-400">No localities yet</span>}
            </div>

            <form onSubmit={(e) => addLocalities(e, city)} className="flex flex-col sm:flex-row gap-2 mt-4">
              <input
                className={`${inputClass} flex-1`}
                placeholder="Add localities, separated by commas: Sector 151, Sector 152"
                aria-label={`Add localities to ${city.name}`}
                value={drafts[city.id] || ''}
                onChange={(e) => setDrafts((d) => ({ ...d, [city.id]: e.target.value }))}
              />
              <button type="submit" disabled={busy} className="flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                <Plus size={15} />
                Add
              </button>
            </form>
          </div>
        ))}
      </div>
    </>
  )
}

/* ---------- Page ---------- */

const Admin = () => {
  const navigate = useNavigate()
  const { user, logout } = useAuth()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [params, setParams] = useSearchParams()
  const [listingStatus, setListingStatus] = useState('in_review')

  const isAdmin = user?.role === 'admin'
  const tabs = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'listings', label: 'Listings', icon: Building },
    { id: 'projects', label: 'Projects', icon: Landmark },
    { id: 'reports', label: 'Reports', icon: Flag },
    { id: 'reviews', label: 'Reviews', icon: Star },
    { id: 'requirements', label: 'Requirements', icon: ClipboardList },
    { id: 'messages', label: 'Messages', icon: Mail },
    { id: 'blog', label: 'Blog', icon: FileText },
    { id: 'search', label: 'Search report', icon: BarChart3 },
    ...(isAdmin ? [{ id: 'users', label: 'Users', icon: Users }, { id: 'cities', label: 'Cities', icon: MapPin }, { id: 'announcement', label: 'Announcement', icon: Megaphone }, { id: 'emails', label: 'Emails', icon: MailCheck }, { id: 'settings', label: 'Settings', icon: SlidersHorizontal }, { id: 'activity', label: 'Activity', icon: History }] : []),
  ]
  // The open screen lives in the address (/admin?tab=reports) so a refresh keeps it
  const tab = tabs.some((t) => t.id === params.get('tab')) ? params.get('tab') : 'overview'

  const openTab = (id) => {
    setParams(id === 'overview' ? {} : { tab: id })
    setSidebarOpen(false)
    window.scrollTo(0, 0)
  }

  const handleLogout = async () => {
    await logout()
    navigate('/')
  }

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Mobile Header */}
      <div className="lg:hidden bg-white border-b border-slate-200 px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button onClick={() => setSidebarOpen(true)} className="p-2 rounded-lg hover:bg-slate-100" aria-label="Open menu">
            <Menu size={24} />
          </button>
          <h1 className="text-xl font-bold" style={{ color: NAVY }}>Admin Panel</h1>
        </div>
        <img src={user?.avatar} alt={user?.name} className="w-10 h-10 rounded-full" />
      </div>

      <div className="flex">
        {/* Sidebar */}
        <aside
          className={`fixed inset-y-0 left-0 z-50 w-72 bg-white border-r border-slate-200 transform transition-transform duration-300 ease-in-out lg:translate-x-0 lg:static lg:inset-auto ${
            sidebarOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <div className="flex flex-col h-full lg:min-h-screen">
            <div className="p-6 border-b border-slate-100">
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-2xl font-bold" style={{ color: NAVY }}>Admin Panel</h2>
                <button onClick={() => setSidebarOpen(false)} className="lg:hidden p-2 rounded-lg hover:bg-slate-100" aria-label="Close menu">
                  <X size={24} />
                </button>
              </div>
              <div className="flex items-center gap-3">
                <img src={user?.avatar} alt={user?.name} className="w-12 h-12 rounded-full" />
                <div className="min-w-0">
                  <p className="font-semibold text-slate-800 truncate">{user?.name}</p>
                  <p className="text-sm text-slate-500 capitalize">{user?.role}</p>
                </div>
              </div>
            </div>

            <nav className="flex-1 p-4 space-y-2 overflow-y-auto">
              {tabs.map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  onClick={() => openTab(id)}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all duration-200 ${
                    tab === id ? 'bg-[#193C06]/10 text-[#193C06]' : 'hover:bg-slate-100 text-slate-700'
                  }`}
                >
                  <Icon size={20} />
                  <span className="font-medium">{label}</span>
                </button>
              ))}

              <div className="pt-4 pb-2">
                <p className="px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider">Website</p>
              </div>
              <button
                onClick={() => navigate('/')}
                className="w-full flex items-center gap-3 px-4 py-3 rounded-xl hover:bg-slate-100 text-slate-700 transition-all duration-200"
              >
                <Home size={20} />
                <span className="font-medium">Go to website</span>
              </button>
              {isAdmin && (
                <button
                  onClick={() => navigate('/dashboard')}
                  className="w-full flex items-center gap-3 px-4 py-3 rounded-xl hover:bg-slate-100 text-slate-700 transition-all duration-200"
                >
                  <Building size={20} />
                  <span className="font-medium">My own listings</span>
                </button>
              )}
            </nav>

            <div className="p-4 border-t border-slate-100">
              <Link
                to="/account?tab=profile"
                className="w-full flex items-center gap-3 px-4 py-3 mb-1 rounded-xl text-slate-600 hover:bg-slate-100 transition-all duration-200"
              >
                <UserCog size={20} />
                <span className="font-medium">My profile and settings</span>
              </Link>
              <button
                onClick={handleLogout}
                className="w-full flex items-center gap-3 px-4 py-3 rounded-xl text-red-600 hover:bg-red-50 transition-all duration-200"
              >
                <LogOut size={20} />
                <span className="font-medium">Logout</span>
              </button>
            </div>
          </div>
        </aside>

        {sidebarOpen && <div className="fixed inset-0 bg-black/50 z-40 lg:hidden" onClick={() => setSidebarOpen(false)} />}

        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 min-h-screen">
          {tab === 'overview' && (
            <OverviewTab
              canSeeUsers={isAdmin}
              goToUsers={() => openTab('users')}
              goToMessages={() => openTab('messages')}
              goToReports={() => openTab('reports')}
              goToProjects={() => openTab('projects')}
              goToListings={(status) => { setListingStatus(status); openTab('listings') }}
            />
          )}
          {tab === 'listings' && <ListingsTab status={listingStatus} setStatus={setListingStatus} canExport={isAdmin} />}
          {tab === 'projects' && <ProjectsTab />}
          {tab === 'reports' && <ReportsTab />}
          {tab === 'reviews' && <ReviewsAdmin />}
          {tab === 'announcement' && isAdmin && <AnnouncementAdmin />}
          {tab === 'search' && <SearchReport />}
          {tab === 'emails' && isAdmin && <EmailWording />}
          {tab === 'settings' && isAdmin && <SiteSettings />}
          {tab === 'requirements' && <RequirementsAdmin />}
          {tab === 'messages' && <MessagesTab />}
          {tab === 'blog' && <BlogManager canDelete={isAdmin} />}
          {tab === 'cities' && isAdmin && <CitiesTab />}
          {tab === 'activity' && isAdmin && <ActivityLog />}
          {tab === 'users' && isAdmin && <UsersTab currentUserId={user.id} />}
        </main>
      </div>
    </div>
  )
}

export default Admin
