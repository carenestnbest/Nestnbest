import React, { useEffect, useState } from 'react'
import { HardHat, Trash2, ImagePlus, X } from 'lucide-react'
import api, { fileUrl } from '../lib/api'

const day = (iso) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })

// A thin bar showing how far the work is
const Progress = ({ value }) => (
  <div className="flex items-center gap-2 mt-2" aria-label={`${value}% complete`}>
    <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden max-w-xs"><div className="h-full rounded-full bg-[#193C06]" style={{ width: `${value}%` }} /></div>
    <span className="text-xs font-semibold text-slate-600">{value}% complete</span>
  </div>
)

// The dated list of updates, for the public project page and for the builder
export const UpdatesList = ({ updates, onDelete, busyId }) => (
  <ol className="space-y-5">
    {updates.map((u) => (
      <li key={u.id} className="flex gap-4">
        <div className="flex flex-col items-center">
          <span className="w-9 h-9 rounded-full bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0"><HardHat size={16} /></span>
          <span className="flex-1 w-px bg-slate-200 mt-1" />
        </div>
        <div className="min-w-0 flex-1 pb-1">
          <p className="text-xs font-semibold text-slate-500">{day(u.at)}</p>
          <p className="text-sm text-slate-700 mt-1 leading-relaxed whitespace-pre-line break-words">{u.note}</p>
          {u.progress !== null && <Progress value={u.progress} />}
          {u.image && (
            <a href={fileUrl(u.image)} target="_blank" rel="noopener noreferrer" className="inline-block mt-3">
              <img src={fileUrl(u.thumb)} alt={`Construction photo from ${day(u.at)}`} loading="lazy" className="w-full max-w-xs h-44 object-cover rounded-xl border border-slate-200" />
            </a>
          )}
          {onDelete && (
            <div>
              <button type="button" disabled={busyId === u.id} onClick={() => onDelete(u)} className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-red-600 hover:underline disabled:opacity-50">
                <Trash2 size={12} /> {busyId === u.id ? 'Deleting...' : 'Delete this update'}
              </button>
            </div>
          )}
        </div>
      </li>
    ))}
  </ol>
)

// Dashboard → Projects: the builder posts a construction update and sees the earlier ones (F5.6)
export const ProjectUpdatesManager = ({ projectId, live }) => {
  const [updates, setUpdates] = useState(null)
  const [note, setNote] = useState('')
  const [progress, setProgress] = useState('')
  const [photo, setPhoto] = useState(null)
  const [busy, setBusy] = useState(false)
  const [busyId, setBusyId] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    api.get(`/projects/${projectId}`).then((data) => setUpdates(data.updates || [])).catch((err) => setError(err.message))
  }, [projectId])

  const choose = (event) => {
    const file = event.target.files[0]
    event.target.value = ''
    if (!file) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) return setError('Please choose a JPG, PNG or WebP photo up to 5 MB.')
    setError('')
    setPhoto(file)
  }
  const post = async (event) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const form = new FormData()
      form.append('note', note)
      form.append('progress', progress)
      if (photo) form.append('images', photo)
      const data = await api.post(`/projects/${projectId}/updates`, form)
      setUpdates((list) => [data.update, ...(list || [])])
      setNote('')
      setProgress('')
      setPhoto(null)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  const remove = async (update) => {
    if (!window.confirm('Delete this update?')) return
    setBusyId(update.id)
    setError('')
    try {
      await api.delete(`/projects/${projectId}/updates/${update.id}`)
      setUpdates((list) => list.filter((u) => u.id !== update.id))
    } catch (err) {
      setError(err.message)
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="mt-4 pt-4 border-t border-slate-100">
      <form onSubmit={post} className="space-y-3">
        <label htmlFor={`update-note-${projectId}`} className="block text-sm font-semibold text-slate-700">Post a construction update</label>
        <textarea id={`update-note-${projectId}`} rows={2} maxLength={600} value={note} onChange={(e) => setNote(e.target.value)} required minLength={5}
          placeholder="E.g., Tower A has reached the 12th floor. Plastering has started in Tower B." className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#1E88E5]" />
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm text-slate-600">
            Work complete
            <input type="number" min="0" max="100" value={progress} onChange={(e) => setProgress(e.target.value)} placeholder="0-100" aria-label="Percent of work complete" className="w-24 px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-[#1E88E5]" />
            %
          </label>
          {photo ? (
            <span className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-100 text-sm text-slate-700 max-w-full">
              <span className="truncate max-w-[10rem]">{photo.name}</span>
              <button type="button" onClick={() => setPhoto(null)} aria-label="Remove the photo"><X size={14} /></button>
            </span>
          ) : (
            <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
              <ImagePlus size={14} /> Add a photo
              <input type="file" accept="image/jpeg,image/png,image/webp" onChange={choose} className="hidden" />
            </label>
          )}
          <button type="submit" disabled={busy || note.trim().length < 5} className="px-4 py-2 rounded-lg text-white text-sm font-semibold disabled:opacity-50 bg-[#193C06]">{busy ? 'Posting...' : 'Post update'}</button>
        </div>
        <p className="text-xs text-slate-400">{live ? 'Updates show on the project page at once.' : 'Updates will show on the project page once the project is live.'}</p>
        {error && <p role="alert" className="text-xs font-medium text-red-600">{error}</p>}
      </form>
      {updates === null ? !error && <p className="text-sm text-slate-400 mt-4">Loading…</p>
        : updates.length > 0 && <div className="mt-5"><UpdatesList updates={updates} onDelete={remove} busyId={busyId} /></div>}
    </div>
  )
}
