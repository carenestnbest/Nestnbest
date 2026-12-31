import React, { useState } from 'react'
import { CornerDownRight } from 'lucide-react'
import api from '../lib/api'

const when = (iso) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
const LIMIT = 600

// Under a review: the lister's answer, and for the lister a way to write, change or remove it (F11.3)
const ReviewReply = ({ listerId, review, name, canReply, onChange }) => {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(review.reply || '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const save = async (event) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const data = await api.put(`/listers/${listerId}/reviews/${review.id}/reply`, { reply: text })
      onChange({ reply: data.reply, repliedAt: data.repliedAt })
      setEditing(false)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  const remove = async () => {
    setBusy(true)
    setError('')
    try {
      await api.delete(`/listers/${listerId}/reviews/${review.id}/reply`)
      onChange({ reply: null, repliedAt: null })
      setText('')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  if (editing) {
    return (
      <form onSubmit={save} className="mt-4 pt-4 border-t border-slate-100">
        <label htmlFor={`reply-${review.id}`} className="block text-xs font-semibold text-slate-500 mb-1.5">Your reply (everyone can read it)</label>
        <textarea id={`reply-${review.id}`} rows={3} maxLength={LIMIT} value={text} onChange={(e) => setText(e.target.value)} autoFocus
          placeholder="Thank the person, or calmly explain your side." className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#1E88E5]" />
        {error && <p className="text-xs text-red-600 mt-1">{error}</p>}
        <div className="flex flex-wrap items-center gap-2 mt-2">
          <button type="submit" disabled={busy || text.trim().length < 2} className="px-4 py-2 rounded-lg text-white text-xs font-semibold disabled:opacity-50 bg-[#193C06]">{busy ? 'Saving…' : 'Post reply'}</button>
          <button type="button" onClick={() => { setEditing(false); setText(review.reply || ''); setError('') }} className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600">Cancel</button>
          <span className="ml-auto text-xs text-slate-400">{text.length} / {LIMIT}</span>
        </div>
      </form>
    )
  }

  if (!review.reply) {
    if (!canReply) return null
    return (
      <button type="button" onClick={() => setEditing(true)} className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[#1E88E5] hover:underline">
        <CornerDownRight size={13} /> Reply to this review
      </button>
    )
  }

  return (
    <div className="mt-4 pl-3 border-l-2 border-[#193C06]/30">
      <p className="text-xs font-semibold text-slate-500 flex items-center gap-1.5"><CornerDownRight size={13} /> Reply from {name}{review.repliedAt ? ` · ${when(review.repliedAt)}` : ''}</p>
      <p className="text-sm text-slate-700 mt-1 leading-relaxed break-words">{review.reply}</p>
      {error && <p className="text-xs text-red-600 mt-1">{error}</p>}
      {canReply && (
        <div className="flex items-center gap-3 mt-2">
          <button type="button" disabled={busy} onClick={() => setEditing(true)} className="text-xs font-semibold text-[#1E88E5] hover:underline">Edit reply</button>
          <button type="button" disabled={busy} onClick={remove} className="text-xs font-semibold text-red-600 hover:underline">Remove reply</button>
        </div>
      )}
    </div>
  )
}

export default ReviewReply
