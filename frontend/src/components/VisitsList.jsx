import React, { useState, useEffect } from 'react'
import VisitFeedback from './VisitFeedback'
import { Link } from 'react-router-dom'
import { CalendarDays, Clock, Phone, Mail, MessageCircle, CheckCircle2, XCircle, AlertCircle, CalendarClock } from 'lucide-react'
import api from '../lib/api'
import { propertyLink } from '../lib/search'
import { TIME_SLOTS, VISIT_STATUS, formatVisit, indiaDate, isOpen } from '../lib/visits'

const NAVY = '#193C06'
const BLUE = '#1E88E5'
const FIELD = 'bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-700 focus:outline-none focus:border-[#1E88E5]'
const PLAIN = 'flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60'

const whatsappNumber = (phone) => {
  const digits = (phone || '').replace(/\D/g, '')
  return digits.length === 10 ? `91${digits}` : digits
}

const Visit = ({ visit, onChange }) => {
  const lister = visit.role === 'lister'
  // 'decline' or 'propose' while the lister fills in the small form for it
  const [form, setForm] = useState(null)
  const [note, setNote] = useState('')
  const [date, setDate] = useState(indiaDate(1))
  const [time, setTime] = useState('11:00')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const run = async (body) => {
    setBusy(true)
    setError('')
    try {
      onChange((await api.patch(`/visits/${visit.id}`, body)).visit)
      setForm(null)
      setNote('')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const status = VISIT_STATUS[visit.status]
  const past = new Date(visit.visitAt).getTime() < Date.now()
  const person = lister ? visit.buyer : visit.contact
  const chip = 'inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50'

  return (
    <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 sm:p-6">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 font-bold text-lg" style={{ color: NAVY }}>
            <Clock size={17} className="flex-shrink-0" />
            {formatVisit(visit.visitAt)}
          </p>
          <p className="text-sm text-slate-500 mt-1 break-words">
            {lister ? `${visit.buyer.name} wants to see ` : 'Visit to '}
            {visit.property && visit.property.status === 'live' ? (
              <Link to={propertyLink(visit.property)} className="font-medium hover:underline" style={{ color: BLUE }}>{visit.propertyTitle}</Link>
            ) : (
              <span className="font-medium text-slate-700">{visit.propertyTitle}</span>
            )}
            {visit.property?.location ? `, ${visit.property.location}` : ''}
          </p>
        </div>
        <span className={`self-start px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap ${status.className}`}>
          {lister && visit.status === 'requested' ? 'New request' : lister && visit.status === 'proposed' ? 'Waiting for buyer' : status.label}
        </span>
      </div>

      {visit.note && <p className="mt-3 px-4 py-3 rounded-xl bg-slate-50 border border-slate-100 text-sm text-slate-700 break-words">{lister ? 'Buyer' : 'Your note'}: “{visit.note}”</p>}
      {visit.ownerNote && <p className="mt-3 px-4 py-3 rounded-xl bg-slate-50 border border-slate-100 text-sm text-slate-700 break-words">{lister ? 'Your note' : 'Lister'}: “{visit.ownerNote}”</p>}
      {!lister && visit.status === 'requested' && <p className="text-sm text-slate-500 mt-3">Waiting for the lister to reply. You will get an email.</p>}
      {!lister && visit.status === 'proposed' && <p className="text-sm text-slate-600 mt-3">The lister suggested this time instead. Accept it, or cancel the visit.</p>}

      {person && (
        <div className="flex flex-wrap gap-2 mt-4">
          {person.phone && <a href={`tel:${person.phone.replace(/[^\d+]/g, '')}`} className={chip}><Phone size={14} />{lister ? person.phone : `${person.name}: ${person.phone}`}</a>}
          {person.phone && <a href={`https://wa.me/${person.whatsappNumber || whatsappNumber(person.phone)}`} target="_blank" rel="noopener noreferrer" className={chip}><MessageCircle size={14} />WhatsApp</a>}
          {person.email && <a href={`mailto:${person.email}`} className={`${chip} min-w-0`}><Mail size={14} className="flex-shrink-0" /><span className="truncate">{person.email}</span></a>}
        </div>
      )}

      {form ? (
        <div className="mt-4 pt-4 border-t border-slate-100 space-y-3">
          <p className="text-sm font-semibold text-slate-700">{form === 'propose' ? 'Which time suits you? The buyer will be asked to accept it.' : 'Decline this visit? You can tell the buyer why.'}</p>
          {form === 'propose' && (
            <div className="flex flex-wrap gap-3">
              <input type="date" aria-label="New date" value={date} min={indiaDate(0)} max={indiaDate(30)} onChange={(e) => setDate(e.target.value)} className={FIELD} />
              <select aria-label="New time" value={time} onChange={(e) => setTime(e.target.value)} className={FIELD}>
                {TIME_SLOTS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </div>
          )}
          <input type="text" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} aria-label="Note for the buyer" placeholder="Note for the buyer (optional)" className={`${FIELD} w-full`} />
          <div className="flex flex-wrap justify-end gap-3">
            <button type="button" onClick={() => { setForm(null); setError('') }} disabled={busy} className={PLAIN}>Back</button>
            <button
              type="button"
              disabled={busy}
              onClick={() => run(form === 'propose' ? { action: 'propose', date, time, note: note.trim() || undefined } : { action: 'decline', note: note.trim() || undefined })}
              className={`px-4 py-2 rounded-lg text-white text-sm font-semibold disabled:opacity-60 ${form === 'decline' ? 'bg-red-600 hover:bg-red-700' : ''}`}
              style={form === 'propose' ? { backgroundColor: NAVY } : undefined}
            >
              {busy ? 'Saving...' : form === 'propose' ? 'Suggest this time' : 'Decline visit'}
            </button>
          </div>
        </div>
      ) : isOpen(visit) && (
        <div className="flex flex-wrap items-center gap-2 mt-4 pt-4 border-t border-slate-100">
          {lister && visit.status === 'requested' && !past && (
            <button type="button" onClick={() => run({ action: 'confirm' })} disabled={busy} className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-white text-sm font-semibold disabled:opacity-60" style={{ backgroundColor: NAVY }}>
              <CheckCircle2 size={15} />
              Confirm
            </button>
          )}
          {lister && visit.status === 'confirmed' && past && (
            <button type="button" onClick={() => run({ action: 'complete' })} disabled={busy} className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-white text-sm font-semibold disabled:opacity-60" style={{ backgroundColor: NAVY }}>
              <CheckCircle2 size={15} />
              Mark visit as done
            </button>
          )}
          {lister && (
            <>
              <button type="button" onClick={() => setForm('propose')} disabled={busy} className={PLAIN}>
                <CalendarClock size={15} />
                Suggest another time
              </button>
              <button type="button" onClick={() => setForm('decline')} disabled={busy} className="sm:ml-auto flex items-center gap-1.5 px-4 py-2 rounded-lg border border-red-200 text-red-600 text-sm font-semibold hover:bg-red-50 disabled:opacity-60">
                <XCircle size={15} />
                Decline
              </button>
            </>
          )}
          {!lister && visit.status === 'proposed' && !past && (
            <button type="button" onClick={() => run({ action: 'accept' })} disabled={busy} className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-white text-sm font-semibold disabled:opacity-60" style={{ backgroundColor: NAVY }}>
              <CheckCircle2 size={15} />
              Accept this time
            </button>
          )}
          {!lister && (
            <button type="button" onClick={() => { if (window.confirm('Cancel this visit?')) run({ action: 'cancel' }) }} disabled={busy} className={PLAIN}>
              Cancel visit
            </button>
          )}
        </div>
      )}

      <VisitFeedback visit={visit} onChange={onChange} />

      {error && (
        <p role="alert" className="flex items-center gap-1.5 text-xs font-medium text-red-600 mt-3">
          <AlertCircle size={13} />
          {error}
        </p>
      )}
    </div>
  )
}

// side="lister": visits asked for on my listings (dashboard). side="buyer": visits I asked for (my account).
const VisitsList = ({ side, onCount }) => {
  const lister = side === 'lister'
  const [visits, setVisits] = useState(null)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState('open')

  useEffect(() => {
    let cancelled = false
    api
      .get(lister ? '/visits/received' : '/visits/mine')
      .then((res) => { if (!cancelled) setVisits(res.visits) })
      .catch((err) => { if (!cancelled) setError(err.message) })
    return () => { cancelled = true }
  }, [lister])

  // Tell the dashboard how many requests still wait, for the badge in its menu
  const waiting = visits ? visits.filter((v) => v.status === 'requested').length : null
  useEffect(() => {
    if (onCount && waiting !== null) onCount(waiting)
  }, [waiting, onCount])

  const onChange = (updated) => setVisits((current) => current.map((v) => (v.id === updated.id ? updated : v)))
  const open = visits?.filter(isOpen) || []
  const closed = visits?.filter((v) => !isOpen(v)) || []
  const shown = filter === 'open' ? open : closed

  return (
    <div>
      {lister && (
        <div className="mb-6">
          <h1 className="text-2xl sm:text-3xl font-bold" style={{ color: NAVY }}>Visits</h1>
          <p className="text-slate-500 mt-1">Buyers who asked to see your properties</p>
        </div>
      )}

      <div className="flex flex-wrap gap-2 mb-6">
        {[['open', 'Upcoming', open.length], ['closed', 'Past and cancelled', closed.length]].map(([id, label, count]) => (
          <button
            key={id}
            onClick={() => setFilter(id)}
            aria-pressed={filter === id}
            className="px-4 py-2.5 rounded-xl text-sm font-semibold transition-all duration-200"
            style={{ backgroundColor: filter === id ? NAVY : '#fff', color: filter === id ? '#fff' : '#334155', border: `1px solid ${filter === id ? NAVY : '#E2E8F0'}` }}
          >
            {label}{visits ? ` (${count})` : ''}
          </button>
        ))}
      </div>

      {error && (
        <div role="alert" className="flex items-start gap-2 px-5 py-4 mb-6 rounded-2xl border border-red-200 bg-red-50 text-red-700 text-sm font-medium">
          <AlertCircle size={16} className="flex-shrink-0 mt-0.5" />
          Could not load the visits: {error}
        </div>
      )}
      {!visits && !error && <div className="h-40 rounded-2xl bg-slate-100 animate-pulse" />}

      <div className="space-y-4">
        {shown.map((visit) => <Visit key={visit.id} visit={visit} onChange={onChange} />)}
      </div>

      {visits && shown.length === 0 && (
        <div className="text-center py-16 bg-white rounded-2xl border border-slate-100 shadow-sm px-6">
          <CalendarDays size={56} className="mx-auto text-slate-300 mb-4" />
          <h3 className="text-xl font-semibold text-slate-600 mb-2">{filter === 'open' ? 'No upcoming visits' : 'Nothing here yet'}</h3>
          <p className="text-slate-400 max-w-md mx-auto">
            {lister
              ? 'When a buyer asks to see one of your live listings, the request appears here.'
              : 'Open a property and use "Schedule a visit" to pick a day and time.'}
          </p>
        </div>
      )}
    </div>
  )
}

export default VisitsList
