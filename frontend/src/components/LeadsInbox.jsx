import React, { useState, useEffect } from 'react'
import ChatBox from './ChatBox'
import TeamPanel from './TeamPanel'
import { useAuth } from '../context/AuthContext'
import { Link } from 'react-router-dom'
import DownloadButton from './DownloadButton'
import { Phone, Mail, MessageCircle, Send, Eye, Users, AlertCircle, ChevronLeft, ChevronRight, Check, Ban, FileDown, Timer, PhoneIncoming, BellRing } from 'lucide-react'
import api from '../lib/api'
import { projectLink, propertyLink } from '../lib/search'

const NAVY = '#193C06'
const BLUE = '#1E88E5'

const STATUSES = [
  { id: 'new', label: 'New', className: 'bg-blue-50 text-[#1E88E5] border-blue-200' },
  { id: 'contacted', label: 'Contacted', className: 'bg-amber-50 text-amber-700 border-amber-200' },
  { id: 'visit_planned', label: 'Visit planned', className: 'bg-purple-50 text-purple-700 border-purple-200' },
  { id: 'closed', label: 'Deal closed', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  { id: 'lost', label: 'Not interested', className: 'bg-slate-100 text-slate-600 border-slate-200' },
]

const when = (date) => {
  const d = new Date(date)
  const today = new Date().toDateString() === d.toDateString()
  return today
    ? `Today, ${d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}`
    : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

// Today's date in India as YYYY-MM-DD, or so many days later
const todayIn = (days = 0) => new Date(Date.now() + 5.5 * 3600_000 + days * 86_400_000).toISOString().slice(0, 10)

// A 10-digit number is taken as Indian for the WhatsApp link
const whatsappNumber = (phone) => {
  const digits = (phone || '').replace(/\D/g, '')
  return digits.length === 10 ? `91${digits}` : digits
}

// What the lister sends to a team member on WhatsApp about one lead
const handOver = (lead) => [
  `Lead from Nestnbest: ${lead.buyer.name}`,
  lead.buyer.phone && `Phone: ${lead.buyer.phone}`,
  `About: ${lead.propertyTitle}`,
  lead.message && `Message: ${lead.message}`,
].filter(Boolean).join('\n')

const Lead = ({ lead, onChange, team }) => {
  const [notes, setNotes] = useState(lead.notes)
  const [saving, setSaving] = useState('')
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')

  const save = async (change, what) => {
    setSaving(what)
    setError('')
    try {
      const { lead: updated } = await api.patch(`/leads/${lead.id}`, change)
      onChange(updated, what === 'status' || what === 'team' || what === 'callback' || what === 'follow')
      if (what === 'notes') {
        setSaved(true)
        setTimeout(() => setSaved(false), 2000)
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving('')
    }
  }

  // Block: this person can no longer send enquiries, see the number or book visits on my listings
  const setBlocked = async (block) => {
    if (block && !window.confirm(`Block ${lead.buyer.name}? They will not be able to contact you again on any of your listings. You can unblock them later.`)) return
    setSaving('block')
    setError('')
    try {
      const { lead: updated } = block ? await api.post(`/leads/${lead.id}/block`) : await api.delete(`/leads/${lead.id}/block`)
      onChange(updated, false)
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving('')
    }
  }

  const status = STATUSES.find((s) => s.id === lead.status)
  const { buyer } = lead
  const ways = [
    lead.enquiredAt && [Send, 'Sent an enquiry'],
    lead.phoneViewedAt && [Eye, 'Viewed your number'],
    lead.whatsappAt && [MessageCircle, 'Opened WhatsApp'],
    lead.brochureAt && [FileDown, 'Downloaded the brochure'],
    lead.callback && [PhoneIncoming, 'Asked for a call back'],
  ].filter(Boolean)
  const action = 'inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors'

  return (
    <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 sm:p-6">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-bold text-lg break-words" style={{ color: NAVY }}>{buyer.name}</h3>
          <p className="text-sm text-slate-500 mt-0.5 break-words">
            About{' '}
            {lead.project ? (
              <>
                <Link to={projectLink(lead.project)} className="font-medium hover:underline" style={{ color: BLUE }}>{lead.propertyTitle}</Link>
                <span className="ml-2 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 align-middle">PROJECT</span>
              </>
            ) : lead.property ? (
              <Link to={propertyLink(lead.property)} className="font-medium hover:underline" style={{ color: BLUE }}>{lead.propertyTitle}</Link>
            ) : (
              <span className="font-medium text-slate-700">{lead.propertyTitle} (listing deleted)</span>
            )}
          </p>
        </div>
        <div className="flex items-center gap-3 flex-shrink-0">
          <span className="text-xs text-slate-400 whitespace-nowrap">{when(lead.updatedAt)}</span>
          <select
            value={lead.status}
            onChange={(e) => save({ status: e.target.value }, 'status')}
            disabled={saving === 'status'}
            aria-label={`Status of ${buyer.name}`}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold border cursor-pointer focus:outline-none ${status.className}`}
          >
            {STATUSES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 mt-3">
        {ways.map(([Icon, label]) => (
          <span key={label} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600">
            <Icon size={11} />
            {label}
          </span>
        ))}
      </div>

      {lead.callback && (
        <div data-callback className={`mt-4 px-4 py-3 rounded-xl border flex flex-wrap items-center gap-x-4 gap-y-2 ${lead.callback.doneAt ? 'bg-slate-50 border-slate-100' : 'bg-amber-50 border-amber-200'}`}>
          <p className={`flex-1 min-w-[12rem] text-sm ${lead.callback.doneAt ? 'text-slate-600' : 'text-amber-900'}`}>
            <PhoneIncoming size={14} className="inline mr-1.5 -mt-0.5" />
            {lead.callback.doneAt ? (
              <>Called back on {new Date(lead.callback.doneAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}.</>
            ) : (
              <><span className="font-semibold">Wants a call back.</span> Best time: {lead.callback.timeLabel}. Asked {when(lead.callback.requestedAt).replace(/^Today/, 'today')}.</>
            )}
          </p>
          <button type="button" onClick={() => save({ callbackDone: !lead.callback.doneAt }, 'callback')} disabled={saving === 'callback'}
            className={`px-3 py-2 rounded-lg text-sm font-semibold disabled:opacity-50 ${lead.callback.doneAt ? 'border border-slate-200 text-slate-600 hover:bg-white' : 'text-white'}`}
            style={lead.callback.doneAt ? undefined : { backgroundColor: NAVY }}>
            {saving === 'callback' ? 'Please wait...' : lead.callback.doneAt ? 'Not called yet' : 'Mark as called'}
          </button>
        </div>
      )}

      {lead.message && (
        <p className="mt-4 px-4 py-3 rounded-xl bg-slate-50 border border-slate-100 text-sm text-slate-700 whitespace-pre-line break-words">“{lead.message}”</p>
      )}

      <div className="flex flex-wrap gap-2 mt-4">
        {buyer.phone && (
          <a href={`tel:${buyer.phone.replace(/[^\d+]/g, '')}`} className={action}>
            <Phone size={14} />
            {buyer.phone}
          </a>
        )}
        {buyer.phone && (
          <a href={`https://wa.me/${whatsappNumber(buyer.phone)}`} target="_blank" rel="noopener noreferrer" className={action}>
            <MessageCircle size={14} />
            WhatsApp
          </a>
        )}
        <a href={`mailto:${buyer.email}`} className={`${action} min-w-0`}>
          <Mail size={14} className="flex-shrink-0" />
          <span className="truncate">{buyer.email}</span>
        </a>
        <button type="button" onClick={() => setBlocked(!lead.blocked)} disabled={saving === 'block'}
          className={`sm:ml-auto inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-sm font-medium transition-colors disabled:opacity-50 ${lead.blocked ? 'border-slate-200 text-slate-700 hover:bg-slate-50' : 'border-red-200 text-red-600 hover:bg-red-50'}`}>
          <Ban size={14} />
          {saving === 'block' ? 'Please wait...' : lead.blocked ? 'Unblock' : 'Block this person'}
        </button>
      </div>
      {team && team.members.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 mt-4 text-sm">
          <label htmlFor={`give-${lead.id}`} className="font-semibold text-slate-600">Give this lead to</label>
          <select id={`give-${lead.id}`} value={lead.assignedTo?.id || ''} disabled={saving === 'team'}
            onChange={(e) => save({ assignedTo: e.target.value || null }, 'team')}
            className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm text-slate-700 focus:outline-none focus:border-[#1E88E5]">
            <option value="">Nobody (I follow up)</option>
            {team.members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
          {lead.assignedTo && (
            // A button, not a link: some ad blockers hide links that open WhatsApp with a ready message
            <button type="button" data-hand-over
              onClick={() => window.open(`https://wa.me/${whatsappNumber(lead.assignedTo.phone)}?text=${encodeURIComponent(handOver(lead))}`, '_blank', 'noopener')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white font-medium text-slate-700 hover:bg-slate-50">
              <MessageCircle size={14} className="text-emerald-600" />Send to {lead.assignedTo.name.split(' ')[0]} on WhatsApp
            </button>
          )}
        </div>
      )}
      <ChatBox leadId={lead.id} unread={lead.unreadMessages} />
      {lead.blocked && (
        <p className="mt-3 px-4 py-2.5 rounded-xl bg-red-50 border border-red-100 text-xs font-medium text-red-700">
          You have blocked this person. They cannot send you enquiries, see your number or book visits on your listings.
        </p>
      )}

      {/* Follow-up reminder */}
      <div data-follow-up className="mt-4 pt-4 border-t border-slate-100 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
        <label htmlFor={`follow-${lead.id}`} className="inline-flex items-center gap-1.5 font-semibold text-slate-600">
          <BellRing size={14} className={lead.followUpDue ? 'text-amber-600' : 'text-slate-400'} />
          Remind me on
        </label>
        <input id={`follow-${lead.id}`} type="date" value={lead.followUpOn || ''} min={todayIn()} max={todayIn(366)} disabled={saving === 'follow'}
          onChange={(e) => { if (e.target.value !== (lead.followUpOn || '')) save({ followUpOn: e.target.value || null }, 'follow') }}
          className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm text-slate-700 focus:outline-none focus:border-[#1E88E5]" />
        {lead.followUpOn && (
          <button type="button" onClick={() => save({ followUpOn: null }, 'follow')} disabled={saving === 'follow'} className="text-xs font-semibold text-slate-500 hover:text-red-600 disabled:opacity-50">Remove</button>
        )}
        {lead.followUpDue ? (
          <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800">{lead.followUpOn === todayIn() ? 'FOLLOW UP TODAY' : 'FOLLOW-UP OVERDUE'}</span>
        ) : lead.followUpOn ? (
          <span className="text-xs text-slate-500">You will get an email that morning.</span>
        ) : null}
      </div>

      <div className="mt-4 pt-4 border-t border-slate-100">
        <label className="block text-xs font-semibold text-slate-500 mb-1.5" htmlFor={`notes-${lead.id}`}>Your notes (only you can see these)</label>
        <div className="flex flex-col sm:flex-row gap-2">
          <textarea
            id={`notes-${lead.id}`}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
            maxLength={2000}
            placeholder="E.g. Called on Monday, wants to visit this weekend"
            className="flex-1 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-700 placeholder-slate-400 focus:outline-none focus:border-[#1E88E5]"
          />
          <button
            type="button"
            onClick={() => save({ notes }, 'notes')}
            disabled={saving === 'notes' || notes.trim() === lead.notes}
            className="self-start inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-white text-sm font-semibold disabled:opacity-40"
            style={{ backgroundColor: NAVY }}
          >
            {saved ? <><Check size={14} />Saved</> : saving === 'notes' ? 'Saving...' : 'Save'}
          </button>
        </div>
        {error && (
          <p role="alert" className="flex items-center gap-1.5 text-xs font-medium text-red-600 mt-2">
            <AlertCircle size={13} />
            {error}
          </p>
        )}
      </div>
    </div>
  )
}

// Everyone who contacted the lister about their listings, for follow-up
const LeadsInbox = () => {
  const [status, setStatus] = useState('all')
  const [page, setPage] = useState(1)
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  // Builders and consultants can keep a team and give leads to its people
  const { user } = useAuth()
  const hasTeam = ['builder', 'consultant', 'admin'].includes(user?.role)
  const [team, setTeam] = useState(null)
  // '' = everyone, 'none' = given to nobody, or the id of one person
  const [member, setMember] = useState('')
  // Only the leads whose follow-up day has come (the reminder email links here with ?due=1)
  const [due, setDue] = useState(() => new URLSearchParams(window.location.search).get('due') === '1')
  useEffect(() => {
    if (hasTeam) api.get('/team').then(setTeam).catch(() => {})
  }, [hasTeam])
  const onTeam = (next) => {
    setTeam(next)
    if (member && member !== 'none' && !next.members.some((m) => m.id === member)) setMember('')
    setReload((n) => n + 1)
  }

  useEffect(() => {
    let cancelled = false
    api
      .get(`/leads?status=${status}&page=${page}${member ? `&member=${member}` : ''}${due ? '&due=1' : ''}`)
      .then((res) => { if (!cancelled) { setData(res); setError('') } })
      .catch((err) => { if (!cancelled) setError(err.message) })
    return () => { cancelled = true }
  }, [status, page, reload, member, due])

  const onChange = (updated, statusChanged) => {
    setData((current) => ({ ...current, leads: current.leads.map((l) => (l.id === updated.id ? updated : l)) }))
    if (statusChanged) {
      setReload((n) => n + 1) // refresh the counts on the filter buttons
      if (hasTeam) api.get('/team').then(setTeam).catch(() => {})
    }
  }

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1
  const filters = [{ id: 'all', label: 'All' }, ...STATUSES]

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold" style={{ color: NAVY }}>Leads</h1>
          <p className="text-slate-500 mt-1">Buyers who sent an enquiry or asked for your phone number</p>
          {data?.response && (data.response.words || data.response.waiting > 0) && (
            <p className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 mt-3 px-3 py-2 rounded-xl bg-slate-50 border border-slate-100 text-sm text-slate-600">
              <Timer className="w-4 h-4 text-slate-400 shrink-0" />
              {data.response.words && <span>You usually answer a new lead <span className="font-semibold text-slate-800">{data.response.words}</span>.</span>}
              {data.response.waiting > 0 && <span><span className="font-semibold text-amber-700">{data.response.waiting} still marked New.</span> Buyers usually choose the lister who answers first.</span>}
            </p>
          )}
        </div>
        {data?.counts.all > 0 && (
          <DownloadButton path={`/leads/export.csv${status === 'all' ? '' : `?status=${status}`}`} />
        )}
      </div>

      {hasTeam && team && <TeamPanel team={team} onTeam={onTeam} />}
      {hasTeam && team?.members.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 mb-3 text-sm">
          <span className="font-semibold text-slate-500">Show the leads of:</span>
          {[['', 'Everyone'], ['none', 'Not given to anyone'], ...team.members.map((m) => [m.id, m.name])].map(([id, label]) => (
            <button key={id || 'all'} type="button" onClick={() => { setMember(id); setPage(1) }} aria-pressed={member === id}
              className={`px-3 py-1.5 rounded-full border font-medium ${member === id ? 'bg-slate-800 text-white border-slate-800' : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'}`}>
              {label}
            </button>
          ))}
        </div>
      )}

      <div className="flex flex-wrap gap-2 mb-6">
        {filters.map((f) => (
          <button
            key={f.id}
            onClick={() => { setStatus(f.id); setPage(1) }}
            aria-pressed={status === f.id}
            className="px-4 py-2.5 rounded-xl text-sm font-semibold transition-all duration-200"
            style={{
              backgroundColor: status === f.id ? NAVY : '#fff',
              color: status === f.id ? '#fff' : '#334155',
              border: `1px solid ${status === f.id ? NAVY : '#E2E8F0'}`,
            }}
          >
            {f.label}{data ? ` (${data.counts[f.id]})` : ''}
          </button>
        ))}
        {(due || data?.dueCount > 0) && (
          <button type="button" data-due onClick={() => { setDue(!due); setPage(1) }} aria-pressed={due}
            className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-semibold border transition-all duration-200 ${due ? 'bg-amber-500 border-amber-500 text-white' : 'bg-amber-50 border-amber-200 text-amber-800'}`}>
            <BellRing size={14} />
            Follow-up due{data ? ` (${data.dueCount})` : ''}
          </button>
        )}
      </div>

      {error && (
        <div className="flex items-start gap-2 px-5 py-4 mb-6 rounded-2xl border border-red-200 bg-red-50 text-red-700 text-sm font-medium">
          <AlertCircle size={16} className="flex-shrink-0 mt-0.5" />
          Could not load your leads: {error}
        </div>
      )}

      {!data && !error && <div className="h-40 rounded-2xl bg-slate-100 animate-pulse" />}

      <div className="space-y-4">
        {data?.leads.map((lead) => <Lead key={lead.id} lead={lead} onChange={onChange} team={hasTeam ? team : null} />)}
      </div>

      {data && data.leads.length === 0 && (
        <div className="text-center py-16">
          <Users size={64} className="mx-auto text-slate-300 mb-4" />
          {due ? (
            <>
              <h3 className="text-xl font-semibold text-slate-600 mb-2">No follow-up is due</h3>
              <p className="text-slate-400 max-w-md mx-auto">To be reminded about a lead, choose a day in its "Remind me on" box.</p>
              <button type="button" onClick={() => { setDue(false); setPage(1) }} className="mt-5 px-5 py-2.5 rounded-xl text-white text-sm font-semibold" style={{ backgroundColor: NAVY }}>Show all leads</button>
            </>
          ) : member && member !== 'none' ? (
            <>
              {/* Looking at one person's leads, and they have none (with this status) */}
              <h3 className="text-xl font-semibold text-slate-600 mb-2">No leads given to {team?.members.find((m) => m.id === member)?.name || 'this person'}{status === 'all' ? ' yet' : ' with this status'}</h3>
              <p className="text-slate-400 max-w-md mx-auto">To give them one: show everyone's leads, then use the "Give this lead to" box inside a lead.</p>
              <button type="button" onClick={() => { setMember(''); setStatus('all'); setPage(1) }} className="mt-5 px-5 py-2.5 rounded-xl text-white text-sm font-semibold" style={{ backgroundColor: NAVY }}>Show everyone's leads</button>
            </>
          ) : (
            <>
              <h3 className="text-xl font-semibold text-slate-600 mb-2">{status !== 'all' ? 'No leads with this status' : member === 'none' ? 'Every lead is given to someone' : 'No leads yet'}</h3>
              <p className="text-slate-400 max-w-md mx-auto">
                {status !== 'all' ? 'Choose another status above.' : member === 'none' ? 'There is no lead left without a person.' : 'When a buyer sends an enquiry or asks for your number on a live listing, they appear here.'}
              </p>
            </>
          )}
        </div>
      )}

      {pages > 1 && (
        <div className="flex items-center justify-between mt-6">
          <p className="text-sm text-slate-500">Page {page} of {pages}</p>
          <div className="flex gap-2">
            <button onClick={() => setPage(page - 1)} disabled={page <= 1} className="flex items-center gap-1 px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40">
              <ChevronLeft size={16} />
              Previous
            </button>
            <button onClick={() => setPage(page + 1)} disabled={page >= pages} className="flex items-center gap-1 px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40">
              Next
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

export default LeadsInbox
