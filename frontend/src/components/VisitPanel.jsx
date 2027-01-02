import React, { useState, useEffect, useContext } from 'react'
import { Link } from 'react-router-dom'
import { CalendarDays, Clock, CheckCircle2, AlertCircle, Phone } from 'lucide-react'
import api from '../lib/api'
import { useAuth } from '../context/AuthContext'
import { AppContext } from '../context/AppContext'
import { VISIT_STATUS, formatVisit, indiaDate, describeVisitHours, slotsFor, firstVisitDay, weekdayOf } from '../lib/visits'

const NAVY = '#193C06'
const BLUE = '#1E88E5'
const FIELD = 'w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5 text-sm text-slate-700 focus:outline-none focus:border-[#1E88E5]'

// "Schedule a visit" on a live listing. Visitors are asked to sign in first, then the request is sent by itself.
const VisitPanel = ({ property }) => {
  const { user } = useAuth()
  const { openSignup } = useContext(AppContext)
  const [visit, setVisit] = useState(null)
  const [loaded, setLoaded] = useState(false)
  // The lister's visiting days and hours, if they set any
  const hours = property.visitHours?.days?.length ? property.visitHours : null
  const slots = slotsFor(hours)
  const [date, setDate] = useState(() => firstVisitDay(hours))
  const [time, setTime] = useState(() => (slots.some(([v]) => v === '11:00') ? '11:00' : slots[0][0]))
  const wrongDay = Boolean(hours && date && !hours.days.includes(weekdayOf(date)))
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false) // a request waiting for sign-in

  const path = `/properties/${property.id}/visits`

  useEffect(() => {
    if (!user) {
      setVisit(null)
      setLoaded(false)
      return undefined
    }
    let cancelled = false
    api
      .get(`${path}/mine`)
      .then((res) => { if (!cancelled) setVisit(res.visit) })
      .catch(() => {})
      .finally(() => { if (!cancelled) setLoaded(true) })
    return () => { cancelled = true }
  }, [user, path])

  const request = async () => {
    setError('')
    if (!date) return setError('Please choose a date.')
    if (wrongDay) return setError('Please choose one of the visiting days.')
    if (!user) {
      setPending(true)
      openSignup('login')
      return undefined
    }
    setBusy(true)
    try {
      setVisit((await api.post(path, { date, time, note: note.trim() || undefined })).visit)
    } catch (err) {
      setError(err.code === 'own_listing' ? 'This is your own listing.' : err.message)
    } finally {
      setBusy(false)
    }
    return undefined
  }

  const change = async (action) => {
    setError('')
    setBusy(true)
    try {
      const updated = (await api.patch(`/visits/${visit.id}`, { action })).visit
      setVisit(action === 'cancel' ? null : updated)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  // Carry on after sign-in, unless this person already has a visit here
  useEffect(() => {
    if (!user || !pending || !loaded) return
    setPending(false)
    if (!visit) request()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, pending, loaded])

  // The lister and the team see the listing with its contact details; they do not book visits to it
  if (property.contactPhone !== undefined) return null

  const status = visit && VISIT_STATUS[visit.status]

  return (
    <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6">
      <h2 className="flex items-center gap-2 font-bold text-lg mb-1" style={{ color: NAVY }}>
        <CalendarDays size={18} />
        Schedule a visit
      </h2>

      {visit ? (
        <>
          <div className={`mt-3 px-4 py-3.5 rounded-xl border ${visit.status === 'confirmed' ? 'border-emerald-200 bg-emerald-50' : visit.status === 'proposed' ? 'border-blue-200 bg-blue-50' : 'border-amber-200 bg-amber-50'}`}>
            <span className={`inline-block px-2.5 py-1 rounded-full text-[11px] font-semibold ${status.className}`}>{status.label}</span>
            <p className="flex items-center gap-2 text-sm font-semibold text-slate-800 mt-2">
              <Clock size={15} className="flex-shrink-0" />
              {formatVisit(visit.visitAt)}
            </p>
            <p className="text-sm text-slate-600 mt-1.5">
              {visit.status === 'requested' && 'Your request was sent. You will get an email when the lister replies.'}
              {visit.status === 'proposed' && 'The lister suggested this time instead. Accept it, or cancel the visit.'}
              {visit.status === 'confirmed' && 'Your visit is confirmed. See you there!'}
            </p>
            {visit.ownerNote && <p className="text-sm text-slate-700 mt-2 break-words">Lister's note: “{visit.ownerNote}”</p>}
            {visit.contact && (
              <a href={`tel:${visit.contact.phone.replace(/[^\d+]/g, '')}`} className="inline-flex items-center gap-1.5 mt-3 text-sm font-semibold" style={{ color: NAVY }}>
                <Phone size={14} />
                {visit.contact.name}: {visit.contact.phone}
              </a>
            )}
          </div>
          <div className="flex flex-wrap gap-2 mt-3">
            {visit.status === 'proposed' && (
              <button type="button" onClick={() => change('accept')} disabled={busy} className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-white text-sm font-semibold disabled:opacity-60" style={{ backgroundColor: NAVY }}>
                <CheckCircle2 size={15} />
                Accept this time
              </button>
            )}
            <button type="button" onClick={() => { if (window.confirm('Cancel this visit?')) change('cancel') }} disabled={busy} className="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-60">
              Cancel visit
            </button>
          </div>
          <Link to="/account?tab=visits" className="inline-block mt-3 text-xs font-semibold hover:underline" style={{ color: BLUE }}>See all my visits</Link>
        </>
      ) : (
        <form className="space-y-3 mt-1" onSubmit={(e) => { e.preventDefault(); request() }}>
          <p className="text-slate-500 text-sm">Pick a day and time to see this property. The lister confirms or suggests another time.</p>
          {hours && (
            <p data-visit-hours className="flex items-start gap-2 px-3 py-2 rounded-lg bg-slate-50 border border-slate-100 text-sm text-slate-700">
              <Clock size={15} className="flex-shrink-0 mt-0.5 text-slate-400" />
              <span><span className="font-semibold">Visiting hours:</span> {describeVisitHours(hours)}</span>
            </p>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="visit-date" className="block text-xs font-semibold text-slate-500 mb-1">Date</label>
              <input id="visit-date" type="date" value={date} min={indiaDate(0)} max={indiaDate(30)} onChange={(e) => setDate(e.target.value)} required className={FIELD} />
            </div>
            <div>
              <label htmlFor="visit-time" className="block text-xs font-semibold text-slate-500 mb-1">Time</label>
              <select id="visit-time" value={time} onChange={(e) => setTime(e.target.value)} className={FIELD}>
                {slots.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </div>
          </div>
          {wrongDay && <p className="text-xs font-medium text-amber-700">This day is not a visiting day. Please choose another date.</p>}
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={500}
            aria-label="Note for the lister"
            placeholder="Note for the lister (optional)"
            className={FIELD}
          />
          <button type="submit" disabled={busy} className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-lg text-white text-sm font-semibold transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg disabled:opacity-60" style={{ backgroundColor: NAVY }}>
            <CalendarDays size={15} />
            {busy ? 'Sending...' : 'Request a visit'}
          </button>
        </form>
      )}

      {error && (
        <p role="alert" className="flex items-start gap-2 text-xs font-medium text-red-600 mt-3">
          <AlertCircle size={14} className="flex-shrink-0 mt-0.5" />
          {error}
        </p>
      )}
    </div>
  )
}

export default VisitPanel
