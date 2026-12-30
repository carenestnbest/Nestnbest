import React, { useEffect, useState } from 'react'
import { CheckCircle2, AlertCircle, Megaphone } from 'lucide-react'
import api from '../lib/api'
import { AnnouncementStrip, TONES } from './AnnouncementBar'

const NAVY = '#193C06'
const LIMIT = 160
const input = 'w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#1E88E5]'
// "2026-12-31T18:30" in the admin's own time zone, as the date-and-time box wants it
const toLocalInput = (iso) => {
  if (!iso) return ''
  const d = new Date(iso)
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}
const when = (iso) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })

// Admin → Announcement: one short message at the top of every public page
const AnnouncementAdmin = () => {
  const [form, setForm] = useState(null)
  const [saved, setSaved] = useState(null)
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  const take = (a) => {
    setSaved(a)
    setForm({ message: a.message, linkUrl: a.linkUrl, linkLabel: a.linkLabel, tone: a.tone, active: a.active, endsAt: toLocalInput(a.endsAt) })
  }
  useEffect(() => {
    api.get('/admin/announcement').then((data) => take(data.announcement)).catch((err) => setError(err.message))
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
      const data = await api.put('/admin/announcement', {
        message: form.message, linkUrl: form.linkUrl.trim(), linkLabel: form.linkLabel, tone: form.tone, active: form.active,
        endsAt: form.endsAt ? new Date(form.endsAt).toISOString() : null,
      })
      take(data.announcement)
      setNotice(data.message)
    } catch (err) {
      setError(err.message)
      setFieldErrors(Object.fromEntries((err.fields || []).map((f) => [f.field, f.message])))
    } finally {
      setBusy(false)
    }
  }

  const fieldError = (key) => fieldErrors[key] && <p className="text-xs text-red-600 mt-1">{fieldErrors[key]}</p>

  return (
    <>
      <div className="mb-6">
        <h1 className="text-2xl sm:text-3xl font-bold" style={{ color: NAVY }}>Announcement</h1>
        <p className="text-slate-500 mt-1">One short message at the top of every public page: an offer, a new city, or planned maintenance. Visitors can close it, and see it again only when you write a new one.</p>
      </div>

      {error && !Object.keys(fieldErrors).length && (
        <div className="mb-4 flex items-start gap-2 rounded-xl bg-red-50 border border-red-100 text-red-700 text-sm px-4 py-3"><AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />{error}</div>
      )}
      {notice && (
        <div className="mb-4 flex items-start gap-2 rounded-xl bg-emerald-50 border border-emerald-100 text-emerald-700 text-sm px-4 py-3"><CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />{notice}</div>
      )}

      {!form ? (
        !error && <p className="text-slate-500 text-sm">Loading…</p>
      ) : (
        <form onSubmit={save} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 sm:p-6 max-w-3xl space-y-5">
          <div className={`flex items-center gap-2 text-sm font-semibold ${saved.showing ? 'text-emerald-700' : 'text-slate-500'}`}>
            <Megaphone className="w-4 h-4" />
            {saved.showing ? 'Showing on the website now' : saved.active && saved.endsAt ? 'Not showing: its end time has passed' : 'Not showing'}
            {saved.showing && saved.endsAt && <span className="font-normal text-slate-500">until {when(saved.endsAt)}</span>}
          </div>

          <div>
            <label htmlFor="ann-message" className="block text-sm font-semibold text-slate-700 mb-1.5">Message</label>
            <textarea id="ann-message" rows={2} maxLength={LIMIT} value={form.message} onChange={(e) => set('message', e.target.value)}
              placeholder="For example: New projects in Greater Noida West this week" className={input} />
            <div className="flex justify-between gap-3">
              <div>{fieldError('message')}</div>
              <p className="text-xs text-slate-400 mt-1">{form.message.length} / {LIMIT}</p>
            </div>
          </div>

          <div>
            <p className="block text-sm font-semibold text-slate-700 mb-1.5">Colour</p>
            <div className="flex flex-wrap gap-2">
              {Object.entries(TONES).map(([id, tone]) => (
                <button key={id} type="button" onClick={() => set('tone', id)} aria-pressed={form.tone === id}
                  className={`px-4 py-2 rounded-xl text-sm font-semibold border-2 ${tone.bar} ${form.tone === id ? 'border-slate-900' : 'border-transparent opacity-70'}`}>
                  {tone.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="ann-link" className="block text-sm font-semibold text-slate-700 mb-1.5">Button link <span className="font-normal text-slate-400">(optional)</span></label>
              <input id="ann-link" value={form.linkUrl} onChange={(e) => set('linkUrl', e.target.value)} placeholder="/projects" className={input} />
              {fieldError('linkUrl')}
              <p className="text-xs text-slate-400 mt-1">A page on this site, like /projects, or a full address starting with https://</p>
            </div>
            <div>
              <label htmlFor="ann-label" className="block text-sm font-semibold text-slate-700 mb-1.5">Button text</label>
              <input id="ann-label" maxLength={30} value={form.linkLabel} onChange={(e) => set('linkLabel', e.target.value)} placeholder="See projects" className={input} />
              {fieldError('linkLabel')}
            </div>
          </div>

          <div className="sm:max-w-xs">
            <label htmlFor="ann-ends" className="block text-sm font-semibold text-slate-700 mb-1.5">Stop showing at <span className="font-normal text-slate-400">(optional)</span></label>
            <input id="ann-ends" type="datetime-local" value={form.endsAt} onChange={(e) => set('endsAt', e.target.value)} className={input} />
            {fieldError('endsAt')}
            <p className="text-xs text-slate-400 mt-1">Leave empty to show it until you switch it off.</p>
          </div>

          <div>
            <p className="block text-sm font-semibold text-slate-700 mb-1.5">Preview</p>
            <div className="rounded-xl overflow-hidden border border-slate-200">
              {form.message.trim()
                ? <AnnouncementStrip announcement={{ ...form, linkUrl: form.linkUrl.trim() }} />
                : <p className="text-sm text-slate-400 px-4 py-2 text-center">Write a message to see how it will look.</p>}
            </div>
          </div>

          <label className="flex items-center gap-3 cursor-pointer">
            <input type="checkbox" checked={form.active} onChange={(e) => set('active', e.target.checked)} className="w-5 h-5 accent-[#193C06]" />
            <span className="text-sm font-semibold text-slate-700">Show this message on the website</span>
          </label>

          <button type="submit" disabled={busy} className="px-6 py-3 rounded-xl text-white text-sm font-semibold disabled:opacity-60" style={{ backgroundColor: NAVY }}>
            {busy ? 'Saving…' : 'Save'}
          </button>
        </form>
      )}
    </>
  )
}

export default AnnouncementAdmin
