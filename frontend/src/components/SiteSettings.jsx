import React, { useEffect, useState } from 'react'
import { CheckCircle2, AlertCircle } from 'lucide-react'
import api from '../lib/api'

const NAVY = '#193C06'
const input = 'w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#1E88E5]'
const when = (iso) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })

// The number settings, in the order shown
const NUMBERS = [
  { key: 'listingDays', label: 'Days a listing stays live', unit: 'days', help: 'After this many days a listing stops showing and the lister is asked to renew it. Listings already live follow the new number too.' },
  { key: 'listingsPerDay', label: 'Listings one account can post in 24 hours', unit: 'listings', help: 'Stops one account from flooding the site. The team is not limited.' },
  { key: 'contactsPerDay', label: 'New listings one buyer can contact in 24 hours', unit: 'listings', help: 'Stops one account from collecting phone numbers in bulk.' },
  { key: 'maxImagesPerProperty', label: 'Photos allowed on one listing', unit: 'photos', help: 'Listings that already have more keep their photos.' },
]

// Admin → Settings: a few limits the admin can change without touching the server
const SiteSettings = () => {
  const [info, setInfo] = useState(null)
  const [form, setForm] = useState(null)
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  const take = (data) => {
    setInfo(data)
    setForm({ ...Object.fromEntries(NUMBERS.map((n) => [n.key, String(data.settings[n.key])])), watermarkPhotos: data.settings.watermarkPhotos })
  }
  useEffect(() => {
    api.get('/admin/settings').then(take).catch((err) => setError(err.message))
  }, [])

  const set = (key, value) => {
    setForm((f) => ({ ...f, [key]: value }))
    setFieldErrors((e) => ({ ...e, [key]: undefined }))
    setNotice('')
  }

  const save = async (event) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    setFieldErrors({})
    setNotice('')
    try {
      const data = await api.put('/admin/settings', {
        ...Object.fromEntries(NUMBERS.map((n) => [n.key, form[n.key].trim() === '' ? null : Number(form[n.key])])),
        watermarkPhotos: form.watermarkPhotos,
      })
      take(data)
      setNotice(data.message)
    } catch (err) {
      setError(err.message)
      setFieldErrors(Object.fromEntries((err.fields || []).map((f) => [f.field, f.message])))
    } finally {
      setBusy(false)
    }
  }

  const changed = info && form && (NUMBERS.some((n) => form[n.key] !== String(info.settings[n.key])) || form.watermarkPhotos !== info.settings.watermarkPhotos)

  return (
    <>
      <div className="mb-6">
        <h1 className="text-2xl sm:text-3xl font-bold" style={{ color: NAVY }}>Settings</h1>
        <p className="text-slate-500 mt-1">Limits for the whole website. A change is in use as soon as you save it.</p>
      </div>

      {error && !Object.values(fieldErrors).some(Boolean) && (
        <div className="mb-4 flex items-start gap-2 rounded-xl bg-red-50 border border-red-100 text-red-700 text-sm px-4 py-3"><AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />{error}</div>
      )}
      {notice && (
        <div className="mb-4 flex items-start gap-2 rounded-xl bg-emerald-50 border border-emerald-100 text-emerald-700 text-sm px-4 py-3"><CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />{notice}</div>
      )}

      {!form ? (
        !error && <p className="text-slate-500 text-sm">Loading…</p>
      ) : (
        <form onSubmit={save} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 sm:p-6 max-w-3xl space-y-6">
          {NUMBERS.map((n) => (
            <div key={n.key} className="grid sm:grid-cols-[1fr_11rem] gap-x-6 gap-y-2 sm:items-start">
              <div>
                <label htmlFor={`set-${n.key}`} className="block text-sm font-semibold text-slate-700">{n.label}</label>
                <p className="text-xs text-slate-500 mt-1">{n.help}</p>
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <input id={`set-${n.key}`} type="number" inputMode="numeric" min={info.limits[n.key].min} max={info.limits[n.key].max} step="1"
                    value={form[n.key]} onChange={(e) => set(n.key, e.target.value)} className={`${input} tabular-nums`} />
                  <span className="text-sm text-slate-500 shrink-0">{n.unit}</span>
                </div>
                {fieldErrors[n.key]
                  ? <p className="text-xs text-red-600 mt-1">{fieldErrors[n.key]}</p>
                  : <p className="text-xs text-slate-400 mt-1">{info.limits[n.key].min} to {info.limits[n.key].max}. Usual: {info.defaults[n.key]}</p>}
              </div>
            </div>
          ))}

          <label className="flex items-start gap-3 cursor-pointer pt-5 border-t border-slate-100">
            <input type="checkbox" checked={form.watermarkPhotos} onChange={(e) => set('watermarkPhotos', e.target.checked)} className="w-5 h-5 mt-0.5 accent-[#193C06]" />
            <span>
              <span className="block text-sm font-semibold text-slate-700">Put the Nestnbest name on new photos</span>
              <span className="block text-xs text-slate-500 mt-1">A light "Nestnbest" in the middle of listing and project photos, so they are not copied to other sites. Photos already uploaded stay as they are.</span>
            </span>
          </label>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1">
            <button type="submit" disabled={busy || !changed} className="px-6 py-2.5 rounded-xl text-white text-sm font-semibold disabled:opacity-50" style={{ backgroundColor: NAVY }}>
              {busy ? 'Saving…' : 'Save settings'}
            </button>
            {info.updatedAt && <p className="text-xs text-slate-400">Last changed {when(info.updatedAt)}{info.updatedBy ? ` by ${info.updatedBy}` : ''}</p>}
          </div>
        </form>
      )}
    </>
  )
}

export default SiteSettings
