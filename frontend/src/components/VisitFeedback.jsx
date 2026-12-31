import React, { useState } from 'react'
import { CheckCircle2, AlertCircle, HelpCircle } from 'lucide-react'
import api from '../lib/api'

export const MATCH = {
  yes: { label: 'Yes, it matched', short: 'Matched the listing', icon: CheckCircle2, className: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
  partly: { label: 'Partly', short: 'Partly matched the listing', icon: HelpCircle, className: 'text-amber-700 bg-amber-50 border-amber-200' },
  no: { label: 'No, it was different', short: 'Did not match the listing', icon: AlertCircle, className: 'text-red-700 bg-red-50 border-red-200' },
}

// On a visit that has taken place: the buyer says whether the property matched its photos and
// details (F8.7). The lister sees the answer on their side.
const VisitFeedback = ({ visit, onChange }) => {
  const lister = visit.role === 'lister'
  const [editing, setEditing] = useState(false)
  const [match, setMatch] = useState(visit.feedback?.match || '')
  const [note, setNote] = useState(visit.feedback?.note || '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const send = async (event) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      onChange((await api.post(`/visits/${visit.id}/feedback`, { match, note: note.trim() || undefined })).visit)
      setEditing(false)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  if (visit.feedback && !editing) {
    const answer = MATCH[visit.feedback.match]
    const Icon = answer.icon
    return (
      <div className={`mt-4 px-4 py-3 rounded-xl border text-sm ${answer.className}`}>
        <p className="font-semibold flex items-center gap-1.5"><Icon size={15} /> {lister ? 'The visitor said: ' : 'You said: '}{answer.short}</p>
        {visit.feedback.note && <p className="mt-1 break-words text-slate-700">“{visit.feedback.note}”</p>}
        {!lister && <button type="button" onClick={() => setEditing(true)} className="mt-1 text-xs font-semibold underline">Change my answer</button>}
      </div>
    )
  }
  if (lister || !visit.canGiveFeedback) return null

  return (
    <form onSubmit={send} className="mt-4 pt-4 border-t border-slate-100">
      <p className="text-sm font-semibold text-slate-800">Did the property match its photos and details?</p>
      <p className="text-xs text-slate-500 mt-0.5">Your answer helps other buyers. The lister can see it too.</p>
      <div className="flex flex-wrap gap-2 mt-3">
        {Object.entries(MATCH).map(([id, option]) => (
          <button key={id} type="button" onClick={() => setMatch(id)} aria-pressed={match === id}
            className={`px-3.5 py-2 rounded-lg border text-sm font-medium ${match === id ? option.className : 'border-slate-200 text-slate-700 hover:bg-slate-50'}`}>
            {option.label}
          </button>
        ))}
      </div>
      {match && (
        <>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={500} placeholder="Anything to add? (optional)"
            aria-label="Anything to add" className="mt-3 w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#1E88E5]" />
          <div className="flex items-center gap-2 mt-2">
            <button type="submit" disabled={busy} className="px-4 py-2 rounded-lg text-white text-sm font-semibold disabled:opacity-50 bg-[#193C06]">{busy ? 'Sending...' : 'Send my answer'}</button>
            {editing && <button type="button" onClick={() => setEditing(false)} className="px-4 py-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-600">Cancel</button>}
          </div>
        </>
      )}
      {error && <p role="alert" className="text-xs font-medium text-red-600 mt-2">{error}</p>}
    </form>
  )
}

export default VisitFeedback
