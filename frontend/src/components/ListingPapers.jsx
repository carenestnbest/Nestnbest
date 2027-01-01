import React, { useCallback, useEffect, useState } from 'react'
import { ShieldCheck, FileText, Upload, Trash2, Download } from 'lucide-react'
import api, { downloadUrl } from '../lib/api'

const day = (iso) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })

// Fetches a private file with the login cookie and saves it; a refusal becomes a message
const saveFile = async (path, name) => {
  const response = await fetch(downloadUrl(path), { credentials: 'include' })
  if (!response.ok) {
    const body = await response.json().catch(() => null)
    throw new Error(body?.error?.message || 'The file could not be opened. Please try again.')
  }
  const address = URL.createObjectURL(await response.blob())
  const link = document.createElement('a')
  link.href = address
  link.download = name
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(address), 10_000)
}

// Ownership papers of one listing and its "Verified" badge (F12.3, F12.4).
// mode="lister": upload and remove papers. mode="team": open them and give or remove the badge.
const ListingPapers = ({ propertyId, mode, onVerifiedChange }) => {
  const team = mode === 'team'
  const [data, setData] = useState(null)
  const [kind, setKind] = useState('')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const load = useCallback(
    () => api.get(`/properties/${propertyId}/documents`).then((res) => { setData(res); setKind((k) => k || res.kinds[0]) }).catch((err) => setError(err.message)),
    [propertyId],
  )
  useEffect(() => { load() }, [load])

  const run = async (key, action, done) => {
    setBusy(key)
    setError('')
    setNotice('')
    try {
      await action()
      if (done) setNotice(done)
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy('')
    }
  }
  const upload = (event) => {
    const file = event.target.files[0]
    event.target.value = ''
    if (!file) return
    if (file.size > 5 * 1024 * 1024) return setError('Each paper must be 5 MB or smaller.')
    const form = new FormData()
    form.append('kind', kind)
    form.append('document', file)
    run('upload', () => api.post(`/properties/${propertyId}/documents`, form), 'Uploaded. Our team will check it and add the Verified badge.')
  }
  const verify = (verified) =>
    run('verify', async () => {
      const res = await api.post(`/admin/properties/${propertyId}/verify`, { verified })
      onVerifiedChange?.(res.property.verified)
    }, verified ? 'This listing now shows the Verified badge.' : 'The Verified badge was removed.')

  return (
    <div className="rounded-2xl border border-slate-200 p-5">
      <div className="flex flex-wrap items-center gap-2">
        <ShieldCheck size={18} className={data?.verified ? 'text-emerald-600' : 'text-slate-400'} />
        <h3 className="font-bold text-slate-800">Ownership papers</h3>
        {data?.verified
          ? <span className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold">Verified{data.verifiedAt ? ` on ${day(data.verifiedAt)}` : ''}</span>
          : data && <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 text-xs font-semibold">{data.documents.length > 0 ? 'Waiting to be checked' : 'Not verified'}</span>}
      </div>
      <p className="text-sm text-slate-500 mt-1.5">
        {team
          ? 'Open each paper and compare the name and address with the listing before giving the badge. Only the lister and the team can see these files.'
          : 'Upload a paper that shows the property is yours (a PDF or a photo). After our team checks it, buyers see a Verified badge on your listing. Only you and our team can see these files.'}
      </p>

      {error && <p role="alert" className="text-sm font-medium text-red-600 mt-3">{error}</p>}
      {notice && <p role="status" className="text-sm font-medium text-emerald-700 mt-3">{notice}</p>}
      {!data && !error && <p className="text-sm text-slate-400 mt-3">Loading…</p>}

      {data && data.documents.length > 0 && (
        <ul className="mt-4 divide-y divide-slate-100">
          {data.documents.map((doc) => (
            <li key={doc.id} className="py-2.5 flex flex-wrap items-center gap-3">
              <FileText size={16} className="text-slate-400 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-slate-800 break-words">{doc.kind}</p>
                <p className="text-xs text-slate-500">Uploaded {day(doc.uploadedAt)}</p>
              </div>
              <button type="button" disabled={!!busy} onClick={() => run(doc.id, () => saveFile(`/properties/${propertyId}/documents/${doc.id}/file`, doc.name))}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                <Download size={13} /> {busy === doc.id ? 'Opening...' : 'Open'}
              </button>
              {!team && (
                <button type="button" disabled={!!busy} onClick={() => { if (window.confirm('Remove this paper?')) run(`del-${doc.id}`, () => api.delete(`/properties/${propertyId}/documents/${doc.id}`)) }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50">
                  <Trash2 size={13} /> Remove
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {data && team && data.documents.length === 0 && <p className="text-sm text-slate-500 mt-3">The lister has not uploaded any papers.</p>}

      {data && !team && data.documents.length < 5 && (
        <div className="flex flex-wrap items-center gap-2 mt-4">
          <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="What kind of paper is it" className="px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white max-w-full">
            {data.kinds.map((k) => <option key={k} value={k}>{k}</option>)}
          </select>
          <label className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-white text-sm font-semibold cursor-pointer bg-[#193C06] ${busy ? 'opacity-50 pointer-events-none' : ''}`}>
            <Upload size={14} /> {busy === 'upload' ? 'Uploading...' : 'Upload a paper'}
            <input type="file" accept="application/pdf,.pdf,image/jpeg,image/png,image/webp" className="hidden" onChange={upload} />
          </label>
          <span className="text-xs text-slate-400">PDF, JPG, PNG or WebP, up to 5 MB</span>
        </div>
      )}

      {data && team && (
        <div className="mt-4">
          {data.verified ? (
            <button type="button" disabled={!!busy} onClick={() => verify(false)} className="px-4 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
              {busy === 'verify' ? 'Saving...' : 'Remove the Verified badge'}
            </button>
          ) : (
            <button type="button" disabled={!!busy || data.documents.length === 0} onClick={() => verify(true)} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-white text-sm font-semibold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50">
              <ShieldCheck size={15} /> {busy === 'verify' ? 'Saving...' : 'Papers checked: give the Verified badge'}
            </button>
          )}
        </div>
      )}
    </div>
  )
}

export default ListingPapers
