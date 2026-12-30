import React, { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ImagePlus, Trash2, ExternalLink } from 'lucide-react'
import api, { fileUrl } from '../lib/api'

const NAVY = '#193C06'
const FIELD = 'w-full px-4 py-2.5 rounded-lg border border-slate-200 text-sm text-slate-800 focus:outline-none focus:border-[#1E88E5]'
const LABEL = 'block text-xs font-semibold text-slate-500 mb-1.5'

// Account → Profile, for builders and consultants: what buyers see on their public profile page.
const BusinessProfile = () => {
  const [form, setForm] = useState(null)
  const [logo, setLogo] = useState(null)
  const [profilePath, setProfilePath] = useState('')
  const [errors, setErrors] = useState({})
  const [note, setNote] = useState(null) // { ok, text }
  const [busy, setBusy] = useState(false)
  const file = useRef(null)

  const take = (business) => {
    setForm({ companyName: business.companyName, about: business.about, reraNumber: business.reraNumber })
    setLogo(business.logo)
  }
  useEffect(() => {
    api.get('/me/business').then((res) => { take(res.business); setProfilePath(res.profilePath) }).catch((err) => setNote({ ok: false, text: err.message }))
  }, [])

  const run = async (work, done) => {
    setBusy(true)
    setNote(null)
    setErrors({})
    try {
      await work()
      setNote({ ok: true, text: done })
    } catch (err) {
      setErrors(Object.fromEntries((err.fields || []).map((f) => [f.field, f.message])))
      setNote({ ok: false, text: err.message })
    } finally {
      setBusy(false)
    }
  }
  const save = (e) => {
    e.preventDefault()
    run(async () => take((await api.put('/me/business', form)).business), 'Saved. Your profile page is updated.')
  }
  const addLogo = (e) => {
    const picked = e.target.files?.[0]
    e.target.value = ''
    if (!picked) return
    const data = new FormData()
    data.append('image', picked)
    run(async () => setLogo((await api.post('/me/business/logo', data)).business.logo), 'Logo saved.')
  }
  const removeLogo = () => run(async () => setLogo((await api.delete('/me/business/logo')).business.logo), 'Logo removed.')

  if (!form) return note ? <p className="text-sm text-red-600">{note.text}</p> : <div className="h-32 rounded-xl bg-slate-100 animate-pulse" />
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }))

  return (
    <form onSubmit={save} className="space-y-5">
      <div className="flex flex-wrap items-center gap-4">
        {logo ? (
          <img src={fileUrl(logo)} alt="Your logo" className="w-20 h-20 rounded-xl object-contain border border-slate-200 bg-white" />
        ) : (
          <div className="w-20 h-20 rounded-xl bg-slate-100 flex items-center justify-center text-[11px] text-slate-500 text-center px-1">No logo</div>
        )}
        <div className="flex flex-wrap gap-2">
          <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={addLogo} />
          <button type="button" disabled={busy} onClick={() => file.current.click()} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
            <ImagePlus size={15} /> {logo ? 'Change logo' : 'Add logo'}
          </button>
          {logo && (
            <button type="button" disabled={busy} onClick={removeLogo} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50">
              <Trash2 size={15} /> Remove
            </button>
          )}
        </div>
      </div>

      <div className="grid sm:grid-cols-2 gap-4">
        <div>
          <label className={LABEL} htmlFor="biz-company">Company or firm name</label>
          <input id="biz-company" className={FIELD} value={form.companyName} onChange={set('companyName')} maxLength={100} placeholder="Green Homes Pvt Ltd" />
          {errors.companyName && <p className="text-xs text-red-600 mt-1">{errors.companyName}</p>}
        </div>
        <div>
          <label className={LABEL} htmlFor="biz-rera">Your RERA registration number (optional)</label>
          <input id="biz-rera" className={FIELD} value={form.reraNumber} onChange={set('reraNumber')} maxLength={60} placeholder="UPRERAAGT12345" />
          {errors.reraNumber && <p className="text-xs text-red-600 mt-1">{errors.reraNumber}</p>}
        </div>
      </div>
      <div>
        <label className={LABEL} htmlFor="biz-about">About your business</label>
        <textarea id="biz-about" className={FIELD} rows={4} value={form.about} onChange={set('about')} maxLength={800} placeholder="How long you have worked in this area, what kind of property you deal in..." />
        <p className="text-xs text-slate-500 mt-1">{form.about.length} of 800. Do not write a phone number here; buyers contact you through your listings.</p>
        {errors.about && <p className="text-xs text-red-600 mt-1">{errors.about}</p>}
      </div>

      {note && <p role="status" className={`px-3 py-2.5 rounded-lg text-sm font-medium border ${note.ok ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-red-50 border-red-200 text-red-700'}`}>{note.text}</p>}
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={busy} className="px-5 py-2.5 rounded-lg text-white text-sm font-semibold disabled:opacity-50" style={{ backgroundColor: NAVY }}>{busy ? 'Saving...' : 'Save business profile'}</button>
        {profilePath && <Link to={profilePath} className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#1E88E5] hover:underline"><ExternalLink size={14} /> See my public page</Link>}
      </div>
    </form>
  )
}

export default BusinessProfile
