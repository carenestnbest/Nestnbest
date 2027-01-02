import React, { useState } from 'react'
import { Clock, AlertCircle } from 'lucide-react'
import api from '../lib/api'
import { TIME_SLOTS, VISIT_DAYS, describeVisitHours } from '../lib/visits'

const NAVY = '#193C06'
const SELECT = 'w-full bg-white border border-slate-200 rounded-lg px-2.5 py-2 text-sm text-slate-700 focus:outline-none focus:border-[#1E88E5]'
const ALL_DAYS = VISIT_DAYS.map(([id]) => id)

// On the lister's dashboard: the days and hours when one listing can be visited (F8.2).
// Buyers can ask for a visit only inside them. Changing them does not send the listing to review.
const VisitHours = ({ property }) => {
  const [hours, setHours] = useState(property.visitHours?.days?.length ? property.visitHours : null)
  const [open, setOpen] = useState(false)
  const [days, setDays] = useState(ALL_DAYS)
  const [from, setFrom] = useState('08:00')
  const [to, setTo] = useState('20:00')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const start = () => {
    setDays(hours?.days || ALL_DAYS)
    setFrom(hours?.from || '08:00')
    setTo(hours?.to || '20:00')
    setError('')
    setOpen(true)
  }
  const save = async (body) => {
    setError('')
    if (!body.any && body.days.length === 0) return setError('Please choose at least one day.')
    if (!body.any && body.from >= body.to) return setError('The closing time must be after the opening time.')
    setBusy(true)
    try {
      setHours((await api.put(`/properties/${property.id}/visit-hours`, body)).visitHours)
      setOpen(false)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
    return undefined
  }

  if (!open) {
    return (
      <button type="button" data-visit-hours onClick={start}
        className="w-full px-3 py-2.5 mb-2 rounded-lg border border-slate-200 text-left text-sm hover:bg-slate-50 transition-colors flex items-start gap-2">
        <Clock size={15} className="flex-shrink-0 mt-0.5 text-slate-400" />
        <span className="min-w-0">
          <span className="block text-xs font-semibold text-slate-500">Visiting hours <span className="font-medium text-[#1E88E5]">· Change</span></span>
          <span className="block font-medium text-slate-700">{describeVisitHours(hours)}</span>
        </span>
      </button>
    )
  }

  return (
    <div data-visit-hours className="mb-2 p-3 rounded-lg border border-slate-200 bg-slate-50 space-y-3">
      <p className="text-xs font-semibold text-slate-600">When can buyers visit?</p>
      <div className="flex flex-wrap gap-1.5">
        {VISIT_DAYS.map(([id, label]) => {
          const on = days.includes(id)
          return (
            <button key={id} type="button" aria-pressed={on} onClick={() => setDays(on ? days.filter((d) => d !== id) : [...days, id])}
              className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${on ? 'border-[#1E88E5] bg-blue-50 text-[#1E88E5]' : 'border-slate-200 bg-white text-slate-500'}`}>
              {label}
            </button>
          )
        })}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="block text-xs font-semibold text-slate-500">From
          <select value={from} onChange={(e) => setFrom(e.target.value)} className={`${SELECT} mt-1`}>
            {TIME_SLOTS.slice(0, -1).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="block text-xs font-semibold text-slate-500">To
          <select value={to} onChange={(e) => setTo(e.target.value)} className={`${SELECT} mt-1`}>
            {TIME_SLOTS.slice(1).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
      </div>
      {error && (
        <p role="alert" className="flex items-start gap-1.5 text-xs font-medium text-red-600"><AlertCircle size={13} className="flex-shrink-0 mt-0.5" />{error}</p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => save({ days, from, to })} disabled={busy} className="px-3 py-2 rounded-lg text-white text-xs font-semibold disabled:opacity-60" style={{ backgroundColor: NAVY }}>
          {busy ? 'Saving...' : 'Save'}
        </button>
        <button type="button" onClick={() => setOpen(false)} disabled={busy} className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-600">Cancel</button>
        {hours && (
          <button type="button" onClick={() => save({ any: true })} disabled={busy} className="px-3 py-2 rounded-lg text-xs font-semibold text-slate-500 hover:text-slate-800">Allow any day and time</button>
        )}
      </div>
    </div>
  )
}

export default VisitHours
