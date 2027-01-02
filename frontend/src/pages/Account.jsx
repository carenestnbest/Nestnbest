import React, { useState, useEffect } from 'react'
import BusinessProfile from '../components/BusinessProfile'
import MyRequirements from '../components/MyRequirements'
import NotificationSettings from '../components/NotificationSettings'
import TwoStepBox from '../components/TwoStepBox'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  Heart, MessageSquare, Clock, User, MapPin, CalendarDays, Bell, ArrowRight, Scale, Pencil, Send, Eye, MessageCircle, ImageOff, AlertCircle,
  CheckCircle2, Trash2, Search, ShieldCheck, Lock, Download,
  ClipboardList,
} from 'lucide-react'
import api, { fileUrl, downloadUrl } from '../lib/api'
import Devices from '../components/Devices'
import SavedNote from '../components/SavedNote'
import ShareShortlist from '../components/ShareShortlist'
import ChatBox from '../components/ChatBox'
import { projectLink, propertyLink } from '../lib/search'
import { useAuth } from '../context/AuthContext'
import { useShortlist } from '../context/ShortlistContext'
import PropertyCard from '../components/PropertyCard'
import VisitsList from '../components/VisitsList'

const NAVY = '#193C06'
const BLUE = '#1E88E5'

const TABS = [
  { id: 'shortlist', label: 'Shortlist', icon: Heart },
  { id: 'enquiries', label: 'My enquiries', icon: MessageSquare },
  { id: 'visits', label: 'My visits', icon: CalendarDays },
  { id: 'searches', label: 'Saved searches', icon: Bell },
  { id: 'requirements', label: 'My requirements', icon: ClipboardList },
  { id: 'recent', label: 'Recently viewed', icon: Clock },
  { id: 'profile', label: 'Profile', icon: User },
]

const day = (date) => new Date(date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })

const ErrorNote = ({ children }) => (
  <div role="alert" className="flex items-start gap-2 px-5 py-4 mb-6 rounded-2xl border border-red-200 bg-red-50 text-red-700 text-sm font-medium">
    <AlertCircle size={16} className="flex-shrink-0 mt-0.5" />
    {children}
  </div>
)

const Empty = ({ icon: Icon, title, text }) => (
  <div className="text-center py-16 bg-white rounded-2xl border border-slate-100 shadow-sm px-6">
    <Icon size={56} className="mx-auto text-slate-300 mb-4" />
    <h3 className="text-xl font-semibold text-slate-600 mb-2">{title}</h3>
    <p className="text-slate-400 max-w-md mx-auto mb-6">{text}</p>
    <Link to="/filter?type=buy" className="inline-flex items-center gap-2 px-5 py-3 rounded-lg text-white text-sm font-semibold" style={{ backgroundColor: NAVY }}>
      <Search size={16} />
      Browse properties
    </Link>
  </div>
)

const Loading = () => (
  <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
    {[0, 1, 2].map((i) => <div key={i} className="h-80 rounded-2xl bg-slate-100 animate-pulse" />)}
  </div>
)

// Loads one list from the API; reloads when `key` changes
const useList = (path, key = 0) => {
  const [state, setState] = useState({ data: null, error: '' })
  useEffect(() => {
    let cancelled = false
    api
      .get(path)
      .then((data) => { if (!cancelled) setState({ data, error: '' }) })
      .catch((err) => { if (!cancelled) setState({ data: null, error: err.message }) })
    return () => { cancelled = true }
  }, [path, key])
  return state
}

/* ---------- Shortlist ---------- */

const ShortlistTab = () => {
  const { data, error } = useList('/me/shortlist')
  const { isSaved, toggle } = useShortlist()
  const navigate = useNavigate()
  // Up to three properties ticked for the side-by-side comparison
  const [picked, setPicked] = useState([])
  const pick = (id) => setPicked((current) => (current.includes(id) ? current.filter((x) => x !== id) : current.length < 3 ? [...current, id] : current))
  if (error) return <ErrorNote>Could not load your shortlist: {error}</ErrorNote>
  if (!data) return <Loading />

  // A listing un-hearted on this screen disappears at once
  const saved = data.properties.filter((p) => isSaved(p.id))
  if (saved.length === 0) {
    return <Empty icon={Heart} title="No saved properties yet" text="Tap the heart on any property to keep it here, compare later, and hear from us if its price comes down." />
  }
  const open = saved.filter((p) => p.available)
  const closed = saved.filter((p) => !p.available)
  const chosen = picked.filter((id) => open.some((p) => p.id === id))

  return (
    <>
      {open.length > 0 && <ShareShortlist />}
      {open.length > 0 && (
        <p className="flex items-center gap-2 mb-5 px-4 py-3 rounded-xl bg-slate-50 border border-slate-100 text-sm text-slate-600">
          <Bell size={16} className="flex-shrink-0 text-[#1E88E5]" />
          We will tell you if the price of a property you saved comes down.
        </p>
      )}
      {open.length > 0 && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {open.map((p) => (
            <div key={p.id} className="flex flex-col">
              <div className="flex-1"><PropertyCard property={p} /></div>
              <SavedNote propertyId={p.id} initial={p.note} />
              {open.length > 1 && (
                <label className={`flex items-center gap-2 mt-3 px-4 py-2.5 rounded-xl border text-sm font-semibold cursor-pointer transition-colors ${chosen.includes(p.id) ? 'border-[#193C06] bg-[#193C06]/5 text-[#193C06]' : 'border-slate-200 bg-white text-slate-600'} ${!chosen.includes(p.id) && chosen.length >= 3 ? 'opacity-50 cursor-not-allowed' : ''}`}>
                  <input type="checkbox" checked={chosen.includes(p.id)} disabled={!chosen.includes(p.id) && chosen.length >= 3} onChange={() => pick(p.id)} className="w-4 h-4 accent-[#193C06]" />
                  Compare
                </label>
              )}
            </div>
          ))}
        </div>
      )}
      {chosen.length > 0 && (
        <div className="sticky bottom-4 z-20 mt-6 flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 rounded-2xl bg-slate-900 text-white shadow-xl">
          <p className="text-sm font-medium">
            {chosen.length} of 3 selected{chosen.length < 2 ? '. Tick one more to compare.' : ''}
          </p>
          <div className="flex gap-2">
            <button onClick={() => setPicked([])} className="px-4 py-2 rounded-lg border border-white/30 text-sm font-semibold hover:bg-white/10">Clear</button>
            <button onClick={() => navigate(`/compare?ids=${chosen.join(',')}`)} disabled={chosen.length < 2} className="flex items-center gap-2 px-4 py-2 rounded-lg bg-white text-slate-900 text-sm font-semibold disabled:opacity-40">
              <Scale size={15} />
              Compare
            </button>
          </div>
        </div>
      )}
      {closed.length > 0 && (
        <div className="mt-8">
          <h2 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">No longer available</h2>
          <div className="space-y-3">
            {closed.map((p) => (
              <div key={p.id} className="flex items-center justify-between gap-4 bg-white rounded-2xl border border-slate-100 shadow-sm px-5 py-4">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-600 truncate">{p.title}</p>
                  <p className="text-sm text-slate-400 truncate">{p.location} · {p.priceDisplay} · sold, rented or taken down</p>
                </div>
                <button onClick={() => toggle(p.id)} className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50 flex-shrink-0">
                  <Trash2 size={14} />
                  Remove
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  )
}

/* ---------- Enquiries ---------- */

const EnquiriesTab = () => {
  const { data, error } = useList('/me/enquiries')
  if (error) return <ErrorNote>Could not load your enquiries: {error}</ErrorNote>
  if (!data) return <div className="h-40 rounded-2xl bg-slate-100 animate-pulse" />
  if (data.enquiries.length === 0) {
    return <Empty icon={MessageSquare} title="No enquiries yet" text="When you send an enquiry or view an owner's phone number, the property is listed here." />
  }

  return (
    <div className="space-y-4">
      {data.enquiries.map((e) => {
        // An enquiry is about a listing or about a builder project as a whole
        const p = e.property || (e.project && { ...e.project, coverImage: e.project.coverThumb, isProject: true })
        const ways = [
          e.enquiredAt && [Send, `Enquiry sent ${day(e.enquiredAt)}`],
          e.phoneViewedAt && [Eye, `Number viewed ${day(e.phoneViewedAt)}`],
          e.whatsappAt && [MessageCircle, `WhatsApp opened ${day(e.whatsappAt)}`],
        ].filter(Boolean)
        return (
          <div key={e.id} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 sm:p-5 flex flex-col sm:flex-row gap-4">
            <div className="w-full sm:w-40 h-36 sm:h-28 rounded-xl overflow-hidden bg-slate-100 flex-shrink-0 flex items-center justify-center text-slate-400">
              {p?.coverImage ? <img src={fileUrl(p.coverImage)} alt={e.propertyTitle} loading="lazy" className="w-full h-full object-cover" /> : <ImageOff size={24} />}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                <div className="min-w-0">
                  {p ? (
                    <Link to={p.isProject ? projectLink(p) : propertyLink(p)} className="font-bold text-lg hover:underline break-words" style={{ color: NAVY }}>{e.propertyTitle}</Link>
                  ) : (
                    <p className="font-bold text-lg text-slate-500 break-words">{e.propertyTitle}</p>
                  )}
                  {p ? (
                    <p className="flex items-center gap-1.5 text-sm text-slate-500 mt-1"><MapPin size={13} className="flex-shrink-0" /><span className="truncate">{p.location}</span></p>
                  ) : (
                    <p className="text-sm text-slate-400 mt-1">No longer available: sold, rented or taken down</p>
                  )}
                </div>
                {p?.priceDisplay && <p className="font-bold whitespace-nowrap" style={{ color: NAVY }}>{p.priceDisplay}</p>}
                {p?.isProject && <span className="self-start px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 text-slate-600">PROJECT</span>}
              </div>
              <div className="flex flex-wrap gap-2 mt-3">
                {ways.map(([Icon, label]) => (
                  <span key={label} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600">
                    <Icon size={11} />
                    {label}
                  </span>
                ))}
              </div>
              {e.message && <p className="mt-3 px-4 py-3 rounded-xl bg-slate-50 border border-slate-100 text-sm text-slate-700 whitespace-pre-line break-words">“{e.message}”</p>}
              <ChatBox leadId={e.id} unread={e.unreadMessages} />
            </div>
          </div>
        )
      })}
    </div>
  )
}

/* ---------- Saved searches ---------- */

const SearchesTab = () => {
  const navigate = useNavigate()
  const [searches, setSearches] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    api.get('/me/searches')
      .then((res) => { if (!cancelled) setSearches(res.searches) })
      .catch((err) => { if (!cancelled) setError(err.message) })
    return () => { cancelled = true }
  }, [])

  const attempt = async (send) => {
    setError('')
    try {
      await send()
    } catch (err) {
      setError(err.message)
    }
  }
  // Opening the results clears the "new" count
  const open = (search) => attempt(async () => {
    await api.post(`/me/searches/${search.id}/seen`).catch(() => {})
    navigate(`/filter?${search.query}`)
  })
  // The tick changes at once and goes back if the server refuses
  const setFrequency = (search, frequency) => {
    const before = search.frequency || 'daily'
    const show = (value) => setSearches((current) => current.map((s) => (s.id === search.id ? { ...s, frequency: value } : s)))
    show(frequency)
    api.patch(`/me/searches/${search.id}`, { frequency }).catch((err) => {
      show(before)
      setError(err.message)
    })
  }
  const setAlerts = (search, alerts) => {
    const show = (value) => setSearches((current) => current.map((s) => (s.id === search.id ? { ...s, alerts: value } : s)))
    show(alerts)
    setError('')
    api.patch(`/me/searches/${search.id}`, { alerts }).catch((err) => {
      show(!alerts)
      setError(err.message)
    })
  }
  const rename = (search) => attempt(async () => {
    const name = window.prompt('Name for this saved search:', search.name)
    if (name === null || !name.trim() || name.trim() === search.name) return
    const { search: updated } = await api.patch(`/me/searches/${search.id}`, { name: name.trim().slice(0, 120) })
    setSearches((current) => current.map((s) => (s.id === updated.id ? updated : s)))
  })
  const remove = (search) => attempt(async () => {
    if (!window.confirm(`Delete the saved search "${search.name}"?`)) return
    await api.delete(`/me/searches/${search.id}`)
    setSearches((current) => current.filter((s) => s.id !== search.id))
  })

  if (!searches && error) return <ErrorNote>Could not load your saved searches: {error}</ErrorNote>
  if (!searches) return <div className="h-40 rounded-2xl bg-slate-100 animate-pulse" />
  if (searches.length === 0) {
    return <Empty icon={Bell} title="No saved searches yet" text={'Search for properties, then use "Save this search". We will email you when new ones match.'} />
  }

  return (
    <div className="space-y-4 max-w-4xl">
      {error && <ErrorNote>{error}</ErrorNote>}
      {searches.map((search) => (
        <div key={search.id} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-bold text-lg break-words" style={{ color: NAVY }}>{search.name}</h3>
              <button onClick={() => rename(search)} aria-label={`Rename ${search.name}`} title="Rename" className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100">
                <Pencil size={14} />
              </button>
              {search.newCount > 0 && <span className="px-2.5 py-1 rounded-full text-[11px] font-bold text-white" style={{ backgroundColor: BLUE }}>{search.newCount} new</span>}
            </div>
            <p className="text-sm text-slate-400 mt-0.5">Saved on {day(search.createdAt)}</p>
            <label className="inline-flex items-center gap-2 mt-3 text-sm text-slate-600 cursor-pointer">
              <input type="checkbox" checked={search.alerts} onChange={(e) => setAlerts(search, e.target.checked)} className="w-4 h-4 accent-[#193C06]" />
              Email me when new properties match
            </label>
            {search.alerts && (
              <label className="flex flex-wrap items-center gap-2 mt-2 text-sm text-slate-600">
                How often:
                <select data-frequency value={search.frequency || 'daily'} onChange={(e) => setFrequency(search, e.target.value)} aria-label={`How often to email about ${search.name}`}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-sm text-slate-700 focus:outline-none focus:border-[#1E88E5]">
                  <option value="instant">As they come (within an hour)</option>
                  <option value="daily">Once a day</option>
                  <option value="weekly">Once a week</option>
                </select>
              </label>
            )}
          </div>
          <div className="flex gap-2 flex-shrink-0">
            <button onClick={() => open(search)} className="flex items-center gap-2 px-4 py-2.5 rounded-lg text-white text-sm font-semibold" style={{ backgroundColor: NAVY }}>
              View results
              <ArrowRight size={15} />
            </button>
            <button onClick={() => remove(search)} aria-label={`Delete ${search.name}`} className="px-3 py-2.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50">
              <Trash2 size={15} />
            </button>
          </div>
        </div>
      ))}
    </div>
  )
}

/* ---------- Recently viewed ---------- */

const RecentTab = () => {
  const [reload, setReload] = useState(0)
  const { data, error } = useList('/me/recent', reload)
  const [failed, setFailed] = useState('')
  if (error) return <ErrorNote>Could not load your history: {error}</ErrorNote>
  if (!data) return <Loading />
  if (data.properties.length === 0) {
    return <Empty icon={Clock} title="Nothing viewed yet" text="Properties you open while signed in are kept here so you can find them again." />
  }
  const clear = async () => {
    try {
      await api.delete('/me/recent')
      setReload((n) => n + 1)
    } catch (err) {
      setFailed(err.message)
    }
  }
  return (
    <>
      {failed && <ErrorNote>{failed}</ErrorNote>}
      <div className="flex justify-end mb-4">
        <button onClick={clear} className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-600 hover:bg-slate-50">
          <Trash2 size={14} />
          Clear history
        </button>
      </div>
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
        {data.properties.map((p) => <PropertyCard key={p.id} property={p} />)}
      </div>
    </>
  )
}

/* ---------- Profile ---------- */

const inputClass = 'w-full bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 text-sm text-slate-700 placeholder-slate-400 focus:outline-none focus:border-[#1E88E5] disabled:text-slate-500 disabled:bg-slate-100'
const labelClass = 'block text-xs font-semibold text-slate-500 mb-1.5'

const Card = ({ title, text, children, danger }) => (
  <div className={`bg-white rounded-2xl border shadow-sm p-6 sm:p-7 ${danger ? 'border-red-200' : 'border-slate-100'}`}>
    <h2 className={`text-lg font-bold ${danger ? 'text-red-700' : ''}`} style={danger ? undefined : { color: NAVY }}>{title}</h2>
    {text && <p className="text-sm text-slate-500 mt-1">{text}</p>}
    <div className="mt-5">{children}</div>
  </div>
)

// One small form: shows the server's message, green on success and red on failure
const useForm = (send) => {
  const [state, setState] = useState({ busy: false, ok: '', error: '' })
  const submit = async (e) => {
    e.preventDefault()
    setState({ busy: true, ok: '', error: '' })
    try {
      setState({ busy: false, ok: (await send()) || 'Saved.', error: '' })
    } catch (err) {
      setState({ busy: false, ok: '', error: err.message })
    }
  }
  const note = state.ok ? (
    <p role="status" className="flex items-center gap-1.5 text-sm font-medium text-emerald-700"><CheckCircle2 size={15} />{state.ok}</p>
  ) : state.error ? (
    <p role="alert" className="flex items-center gap-1.5 text-sm font-medium text-red-600"><AlertCircle size={15} />{state.error}</p>
  ) : null
  return { submit, busy: state.busy, note }
}

const Verified = ({ yes }) => (
  yes ? <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700"><ShieldCheck size={12} />Verified</span> : null
)

// Under an email or phone that is not verified yet: sends a 6-digit code and checks it.
// It sits inside the profile form, so its buttons are plain buttons and Enter is handled here.
const VerifyBox = ({ channel, onVerified }) => {
  const [step, setStep] = useState('idle') // idle -> sent
  const [code, setCode] = useState('')
  const [hint, setHint] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const run = async (work) => {
    setBusy(true)
    setError('')
    try {
      await work()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  const send = () => run(async () => {
    const res = await api.post('/me/verify/send', { channel })
    // While real email and SMS are not set up, the server shows the code here
    setHint(res.devCode ? `Test mode: your code is ${res.devCode}` : res.message)
    setCode('')
    setStep('sent')
  })
  const check = () => run(async () => {
    onVerified((await api.post('/me/verify', { channel, code })).user)
  })

  return (
    <div className="mt-2">
      {step === 'idle' ? (
        <button type="button" onClick={send} disabled={busy} className="text-xs font-semibold underline disabled:opacity-50" style={{ color: BLUE }}>
          {busy ? 'Sending...' : `Not verified. Verify this ${channel}`}
        </button>
      ) : (
        <div className="space-y-2">
          <p className="text-xs text-slate-500">{hint}</p>
          <div className="flex flex-wrap gap-2">
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (code.length === 6) check() } }}
              inputMode="numeric"
              autoComplete="one-time-code"
              aria-label={`6-digit code for your ${channel}`}
              placeholder="6-digit code"
              className="w-36 bg-white border border-slate-200 rounded-lg px-3 py-2 text-sm tracking-widest focus:outline-none focus:border-[#1E88E5]"
            />
            <button type="button" onClick={check} disabled={busy || code.length !== 6} className="px-4 py-2 rounded-lg text-white text-sm font-semibold disabled:opacity-50" style={{ backgroundColor: NAVY }}>
              {busy ? 'Checking...' : 'Verify'}
            </button>
            <button type="button" onClick={send} disabled={busy} className="px-3 py-2 text-xs font-semibold text-slate-500 underline disabled:opacity-50">Send a new code</button>
          </div>
        </div>
      )}
      {error && <p role="alert" className="flex items-center gap-1.5 text-xs font-medium text-red-600 mt-1.5"><AlertCircle size={13} />{error}</p>}
    </div>
  )
}

const ProfileTab = () => {
  const { user, login, logout } = useAuth()
  const navigate = useNavigate()
  const [names, setNames] = useState({ firstName: user.firstName, middleName: user.middleName || '', lastName: user.lastName })
  const [passwords, setPasswords] = useState({ currentPassword: '', newPassword: '', again: '' })
  const [deleting, setDeleting] = useState(false)
  const [deletePassword, setDeletePassword] = useState('')
  const isTeam = ['admin', 'moderator', 'support'].includes(user.role)
  const isLister = ['owner', 'builder', 'consultant'].includes(user.role)

  const profile = useForm(async () => {
    const res = await api.patch('/me/profile', names)
    login(res.user)
    return 'Your name has been updated.'
  })
  const password = useForm(async () => {
    if (passwords.newPassword !== passwords.again) throw new Error('The two new passwords do not match.')
    const res = await api.post('/me/password', { currentPassword: passwords.currentPassword, newPassword: passwords.newPassword })
    setPasswords({ currentPassword: '', newPassword: '', again: '' })
    return res.message
  })
  const remove = useForm(async () => {
    await api.post('/me/delete', { password: deletePassword })
    await logout()
    navigate('/', { replace: true })
    return 'Deleted.'
  })

  const set = (setter, field) => (e) => setter((current) => ({ ...current, [field]: e.target.value }))

  return (
    <div className="space-y-6 max-w-3xl">
      <Card title="Your details">
        <form onSubmit={profile.submit} className="space-y-4">
          <div className="grid sm:grid-cols-3 gap-4">
            <div>
              <label className={labelClass} htmlFor="acc-first">First name</label>
              <input id="acc-first" className={inputClass} value={names.firstName} onChange={set(setNames, 'firstName')} required maxLength={60} />
            </div>
            <div>
              <label className={labelClass} htmlFor="acc-middle">Middle name (optional)</label>
              <input id="acc-middle" className={inputClass} value={names.middleName} onChange={set(setNames, 'middleName')} maxLength={60} />
            </div>
            <div>
              <label className={labelClass} htmlFor="acc-last">Last name</label>
              <input id="acc-last" className={inputClass} value={names.lastName} onChange={set(setNames, 'lastName')} required maxLength={60} />
            </div>
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <div className="flex items-center justify-between"><label className={labelClass} htmlFor="acc-email">Email</label><Verified yes={user.emailVerified} /></div>
              <input id="acc-email" className={inputClass} value={user.email} disabled />
              {!user.emailVerified && <VerifyBox channel="email" onVerified={login} />}
            </div>
            <div>
              <div className="flex items-center justify-between"><label className={labelClass} htmlFor="acc-phone">Phone</label><Verified yes={user.phoneVerified} /></div>
              <input id="acc-phone" className={inputClass} value={[user.countryCode, user.phone].filter(Boolean).join(' ')} disabled />
              {!user.phoneVerified && user.phone && <VerifyBox channel="phone" onVerified={login} />}
            </div>
          </div>
          <p className="text-xs text-slate-400">
            Email and phone are used to sign in, so they cannot be edited here. To change them, please <Link to="/contact" className="underline" style={{ color: BLUE }}>contact us</Link>.
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <button type="submit" disabled={profile.busy} className="px-5 py-2.5 rounded-lg text-white text-sm font-semibold disabled:opacity-50" style={{ backgroundColor: NAVY }}>
              {profile.busy ? 'Saving...' : 'Save changes'}
            </button>
            {profile.note}
          </div>
        </form>
      </Card>

      {['builder', 'consultant'].includes(user.role) && (
        <Card title="Business profile" text="Shown on your public profile page and on your listings. It helps buyers trust you.">
          <BusinessProfile />
        </Card>
      )}

      <Card title="Notifications" text="Choose what we tell you about, by email and in the bell at the top of the page.">
        <NotificationSettings isLister={['owner', 'builder', 'consultant'].includes(user.role)} isBusiness={['builder', 'consultant'].includes(user.role)} />
      </Card>

      <Card title="Two-step login" text="After your password, signing in also asks for a 6-digit code from an app on your phone. A stolen password alone can then not open your account.">
        <TwoStepBox onChange={(on) => login({ ...user, twoStep: on })} />
      </Card>

      <Card title="Change password">
        <form onSubmit={password.submit} className="space-y-4">
          <div className="grid sm:grid-cols-3 gap-4">
            <div>
              <label className={labelClass} htmlFor="acc-current">Current password</label>
              <input id="acc-current" type="password" autoComplete="current-password" className={inputClass} value={passwords.currentPassword} onChange={set(setPasswords, 'currentPassword')} required />
            </div>
            <div>
              <label className={labelClass} htmlFor="acc-new">New password</label>
              <input id="acc-new" type="password" autoComplete="new-password" className={inputClass} value={passwords.newPassword} onChange={set(setPasswords, 'newPassword')} required minLength={8} maxLength={72} />
            </div>
            <div>
              <label className={labelClass} htmlFor="acc-again">New password again</label>
              <input id="acc-again" type="password" autoComplete="new-password" className={inputClass} value={passwords.again} onChange={set(setPasswords, 'again')} required minLength={8} maxLength={72} />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <button type="submit" disabled={password.busy} className="flex items-center gap-2 px-5 py-2.5 rounded-lg text-white text-sm font-semibold disabled:opacity-50" style={{ backgroundColor: NAVY }}>
              <Lock size={14} />
              {password.busy ? 'Changing...' : 'Change password'}
            </button>
            {password.note}
          </div>
        </form>
      </Card>

      <Card title="Where you are signed in" text="Every phone and computer where your account is open right now.">
        <Devices />
      </Card>

      <Card title="Download my data" text="Get one file with everything Nestnbest holds about you: your profile, listings, saved properties, enquiries, visits, searches and reviews. Your password is never included.">
        <a href={downloadUrl('/me/export')} download className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg border border-slate-200 text-slate-700 text-sm font-semibold hover:bg-slate-50">
          <Download size={14} />
          Download my data
        </a>
        <p className="text-xs text-slate-400 mt-3">The file is in JSON format. It opens in any browser or in Notepad.</p>
      </Card>

      {!isTeam && (
        <Card
          danger
          title="Delete account"
          text={`This removes your account, shortlist and enquiries for good${isLister ? ', together with all your listings and their photos' : ''}. It cannot be undone.`}
        >
          {!deleting ? (
            <button onClick={() => setDeleting(true)} className="flex items-center gap-2 px-5 py-2.5 rounded-lg border border-red-200 text-red-600 text-sm font-semibold hover:bg-red-50">
              <Trash2 size={14} />
              Delete my account
            </button>
          ) : (
            <form onSubmit={remove.submit} className="space-y-4">
              <div className="max-w-xs">
                <label className={labelClass} htmlFor="acc-delete">Enter your password to confirm</label>
                <input id="acc-delete" type="password" autoComplete="current-password" className={inputClass} value={deletePassword} onChange={(e) => setDeletePassword(e.target.value)} required />
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <button type="submit" disabled={remove.busy} className="px-5 py-2.5 rounded-lg bg-red-600 text-white text-sm font-semibold hover:bg-red-700 disabled:opacity-50">
                  {remove.busy ? 'Deleting...' : 'Delete for good'}
                </button>
                <button type="button" onClick={() => { setDeleting(false); setDeletePassword('') }} className="px-5 py-2.5 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600 hover:bg-slate-50">
                  Keep my account
                </button>
                {remove.note}
              </div>
            </form>
          )}
        </Card>
      )}
    </div>
  )
}

/* ---------- Page ---------- */

const Account = () => {
  const { user } = useAuth()
  const { count } = useShortlist()
  const [params, setParams] = useSearchParams()
  // The open tab lives in the address (/account?tab=profile) so a refresh keeps it
  const tab = TABS.some((t) => t.id === params.get('tab')) ? params.get('tab') : 'shortlist'

  return (
    <div className="w-full min-h-screen bg-slate-50 pt-36 pb-16">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-4 mb-8">
          <img src={user.avatar} alt="" className="w-14 h-14 rounded-full flex-shrink-0" />
          <div className="min-w-0">
            <h1 className="text-2xl sm:text-3xl font-bold truncate" style={{ color: NAVY }}>My Account</h1>
            <p className="text-slate-500 truncate">{user.name} · <span className="capitalize">{user.role}</span></p>
          </div>
        </div>

        <div className="flex gap-2 mb-8 overflow-x-auto pb-1 -mx-4 px-4 sm:mx-0 sm:px-0">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setParams(t.id === 'shortlist' ? {} : { tab: t.id })}
              aria-pressed={tab === t.id}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold whitespace-nowrap transition-all duration-200 flex-shrink-0"
              style={{
                backgroundColor: tab === t.id ? NAVY : '#fff',
                color: tab === t.id ? '#fff' : '#334155',
                border: `1px solid ${tab === t.id ? NAVY : '#E2E8F0'}`,
              }}
            >
              <t.icon size={16} />
              {t.label}{t.id === 'shortlist' && count > 0 ? ` (${count})` : ''}
            </button>
          ))}
        </div>

        {tab === 'shortlist' && <ShortlistTab />}
        {tab === 'enquiries' && <EnquiriesTab />}
        {tab === 'visits' && <VisitsList side="buyer" />}
        {tab === 'searches' && <SearchesTab />}
        {tab === 'requirements' && <MyRequirements />}
        {tab === 'recent' && <RecentTab />}
        {tab === 'profile' && <ProfileTab />}
      </div>
    </div>
  )
}

export default Account
