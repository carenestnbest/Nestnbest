import React, { useState } from 'react'
import { StickyNote, Check } from 'lucide-react'
import api from '../lib/api'

const LIMIT = 500

// Under a saved property: the person's own note, for example "good light, small kitchen" (F9.2).
// Nobody else sees it.
const SavedNote = ({ propertyId, initial }) => {
  const [saved, setSaved] = useState(initial || '')
  const [text, setText] = useState(initial || '')
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const save = async (event) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const data = await api.put(`/me/shortlist/${propertyId}/note`, { note: text })
      setSaved(data.note)
      setText(data.note)
      setEditing(false)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  if (!editing) {
    return saved ? (
      <button type="button" onClick={() => setEditing(true)} title="Change your note" className="mt-3 w-full text-left px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-100 text-sm text-slate-700 hover:border-amber-300">
        <span className="flex items-center gap-1.5 text-xs font-semibold text-amber-700 mb-0.5"><StickyNote size={13} /> Your note (only you see this)</span>
        <span className="break-words whitespace-pre-line">{saved}</span>
      </button>
    ) : (
      <button type="button" onClick={() => setEditing(true)} className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-[#1E88E5] hover:underline">
        <StickyNote size={14} /> Add a private note
      </button>
    )
  }

  return (
    <form onSubmit={save} className="mt-3">
      <label htmlFor={`note-${propertyId}`} className="block text-xs font-semibold text-slate-500 mb-1.5">Your note (only you see this)</label>
      <textarea id={`note-${propertyId}`} rows={2} maxLength={LIMIT} autoFocus value={text} onChange={(e) => setText(e.target.value)}
        placeholder="E.g. Good light, small kitchen. Visit again on Sunday." className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#1E88E5]" />
      {error && <p role="alert" className="text-xs font-medium text-red-600 mt-1">{error}</p>}
      <div className="flex items-center gap-2 mt-2">
        <button type="submit" disabled={busy} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-white text-xs font-semibold disabled:opacity-50 bg-[#193C06]"><Check size={13} />{busy ? 'Saving...' : 'Save note'}</button>
        <button type="button" onClick={() => { setEditing(false); setText(saved); setError('') }} className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600">Cancel</button>
        <span className="ml-auto text-xs text-slate-400">{text.length} / {LIMIT}</span>
      </div>
    </form>
  )
}

export default SavedNote
