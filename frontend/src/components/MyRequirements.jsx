import React, { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus, Phone, Trash2, ClipboardList, ExternalLink } from 'lucide-react'
import api from '../lib/api'
import { useLocations } from '../lib/locations'
import { KINDS, summary, when } from '../lib/requirements'

const NAVY = '#193C06'
const BLUE = '#1E88E5'
const FIELD = 'w-full px-4 py-2.5 rounded-lg border border-slate-200 bg-white text-sm text-slate-800 focus:outline-none focus:border-[#1E88E5]'
const LABEL = 'block text-xs font-semibold text-slate-500 mb-1.5'
const EMPTY = { listingFor: 'sale', category: 'residential', city: '', locality: '', bedrooms: '', budget: '', budgetUnit: 'Lakh', note: '' }

// Account → My requirements: say what you are looking for and read the answers from owners and agents.
const MyRequirements = () => {
  const { launchCities, popularCities } = useLocations()
  const [data, setData] = useState(null)
  const [form, setForm] = useState(null) // null while the form is closed
  const [errors, setErrors] = useState({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => api.get('/requirements/mine').then(setData).catch((err) => setError(err.message)), [])
  useEffect(() => { load() }, [load])

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }))
  const cities = launchCities.length ? launchCities : popularCities.map((c) => c.name)
  const open = () => { setForm({ ...EMPTY, city: cities[0] || '' }); setErrors({}); setError('') }

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    setErrors({})
    try {
      await api.post('/requirements', { ...form, bedrooms: form.bedrooms || null })
      setForm(null)
      await load()
    } catch (err) {
      setErrors(Object.fromEntries((err.fields || []).map((f) => [f.field, f.message])))
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  const act = async (work) => {
    setError('')
    try {
      await work()
      await load()
    } catch (err) {
      setError(err.message)
    }
  }
  const setStatus = (r, status) => act(() => api.post(`/requirements/${r.id}/status`, { status }))
  const remove = (r) => {
    if (window.confirm('Delete this requirement and the answers to it?')) act(() => api.delete(`/requirements/${r.id}`))
  }

  if (!data) return error ? <p className="text-sm text-red-600">{error}</p> : <div className="h-40 rounded-2xl bg-slate-100 animate-pulse" />

  const homes = form && ['residential', 'pg'].includes(form.category)
  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
        <p className="text-sm text-slate-600 max-w-2xl">
          Tell owners and agents what you are looking for. They cannot see your phone number or email; when one of them has something suitable, they write to you here and you decide whom to call.
        </p>
        {!form && (
          <button onClick={open} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-white text-sm font-semibold hover:shadow-lg" style={{ backgroundColor: NAVY }}>
            <Plus size={16} /> Post a requirement
          </button>
        )}
      </div>

      {form && (
        <form onSubmit={submit} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 sm:p-6 mb-6">
          <h2 className="text-lg font-bold mb-4" style={{ color: NAVY }}>What are you looking for?</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className={LABEL} htmlFor="req-for">I want to</label>
              <select id="req-for" className={FIELD} value={form.listingFor} onChange={set('listingFor')}>
                <option value="sale">Buy</option>
                <option value="rent">Rent</option>
              </select>
            </div>
            <div>
              <label className={LABEL} htmlFor="req-kind">Kind of property</label>
              <select id="req-kind" className={FIELD} value={form.category} onChange={set('category')}>
                {KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
              </select>
            </div>
            {homes && (
              <div>
                <label className={LABEL} htmlFor="req-beds">Bedrooms (at least)</label>
                <select id="req-beds" className={FIELD} value={form.bedrooms} onChange={set('bedrooms')}>
                  <option value="">Any</option>
                  {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </div>
            )}
            <div>
              <label className={LABEL} htmlFor="req-city">City</label>
              <select id="req-city" className={FIELD} value={form.city} onChange={set('city')} required>
                {cities.map((c) => <option key={c}>{c}</option>)}
              </select>
              {errors.city && <p className="text-xs text-red-600 mt-1">{errors.city}</p>}
            </div>
            <div>
              <label className={LABEL} htmlFor="req-area">Preferred areas (optional)</label>
              <input id="req-area" className={FIELD} value={form.locality} onChange={set('locality')} maxLength={150} placeholder="Sector 62 or Sector 63" />
            </div>
            <div>
              <label className={LABEL} htmlFor="req-budget">{form.listingFor === 'rent' ? 'Highest rent per month' : 'Highest budget'}</label>
              <div className="flex gap-2">
                <input id="req-budget" className={FIELD} type="number" min="0" step="any" value={form.budget} onChange={set('budget')} required placeholder={form.listingFor === 'rent' ? '25' : '80'} />
                <select className={`${FIELD} w-auto`} value={form.budgetUnit} onChange={set('budgetUnit')} aria-label="Budget unit">
                  <option>Thousand</option>
                  <option>Lakh</option>
                  <option>Crore</option>
                </select>
              </div>
              {errors.budget && <p className="text-xs text-red-600 mt-1">{errors.budget}</p>}
            </div>
          </div>
          <div className="mt-4">
            <label className={LABEL} htmlFor="req-note">Anything else (optional)</label>
            <textarea id="req-note" className={FIELD} rows={2} value={form.note} onChange={set('note')} maxLength={500} placeholder="Near the metro, ready to move, covered parking..." />
            <p className="text-xs text-slate-500 mt-1">Do not write your phone number or email here. Listers reach you through Nestnbest.</p>
          </div>
          {error && <p role="alert" className="mt-4 px-3 py-2.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">{error}</p>}
          <div className="flex flex-wrap gap-3 mt-5">
            <button type="submit" disabled={busy} className="px-5 py-2.5 rounded-lg text-white text-sm font-semibold disabled:opacity-50" style={{ backgroundColor: NAVY }}>{busy ? 'Posting...' : 'Post requirement'}</button>
            <button type="button" onClick={() => setForm(null)} className="px-5 py-2.5 rounded-lg border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50">Cancel</button>
          </div>
        </form>
      )}

      {!form && error && <p role="alert" className="mb-4 px-3 py-2.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">{error}</p>}

      {data.requirements.length === 0 && !form ? (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-10 text-center">
          <ClipboardList size={40} className="mx-auto mb-3 text-slate-300" />
          <h3 className="text-xl font-semibold text-slate-600 mb-2">No requirements yet</h3>
          <p className="text-slate-400">Cannot find what you want? Post a requirement and let owners and agents come to you.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {data.requirements.map((r) => {
            const shown = r.status === 'open' && !r.expired
            return (
              <div key={r.id} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-bold text-slate-800 first-letter:uppercase">{summary(r)}</p>
                    <p className="text-sm text-slate-600 mt-1">Up to <b>{r.budgetDisplay}</b> · Posted {when(r.createdAt)}</p>
                    {r.note && <p className="text-sm text-slate-500 mt-1 break-words">"{r.note}"</p>}
                  </div>
                  <span className={`px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap ${shown ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                    {shown ? 'Open' : r.expired ? 'Ended after 60 days' : 'Closed'}
                  </span>
                </div>

                <div className="mt-4 pt-4 border-t border-slate-100">
                  {r.responses.length === 0 ? (
                    <p className="text-sm text-slate-500">{shown ? 'No answers yet. We will tell you when someone writes.' : 'No answers were received.'}</p>
                  ) : (
                    <>
                      <p className="text-sm font-semibold text-slate-700 mb-3">{r.responses.length} {r.responses.length === 1 ? 'answer' : 'answers'}</p>
                      <ul className="space-y-3">
                        {r.responses.map((a, i) => (
                          <li key={i} className="rounded-xl bg-slate-50 border border-slate-100 p-4">
                            <p className="text-sm font-semibold text-slate-800">
                              {a.lister.profileId ? <Link to={`/lister/${a.lister.profileId}`} className="hover:underline">{a.lister.name}</Link> : a.lister.name}
                              <span className="font-normal text-slate-500 capitalize"> · {a.lister.role} · {when(a.at)}</span>
                            </p>
                            <p className="text-sm text-slate-700 mt-1.5 break-words">{a.message}</p>
                            <div className="flex flex-wrap gap-x-5 gap-y-2 mt-3 text-sm font-semibold">
                              <a href={`tel:${a.lister.phone.replace(/\s/g, '')}`} className="inline-flex items-center gap-1.5 hover:underline" style={{ color: NAVY }}><Phone size={14} />{a.lister.phone}</a>
                              {a.property && <Link to={a.property.path} className="inline-flex items-center gap-1.5 hover:underline" style={{ color: BLUE }}><ExternalLink size={14} />{a.property.title}</Link>}
                            </div>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </div>

                <div className="flex flex-wrap gap-4 mt-4 text-sm font-semibold">
                  {shown
                    ? <button onClick={() => setStatus(r, 'closed')} className="text-slate-600 hover:underline">I found what I needed. Close it</button>
                    : <button onClick={() => setStatus(r, 'open')} className="hover:underline" style={{ color: BLUE }}>Open it again for 60 days</button>}
                  <button onClick={() => remove(r)} className="inline-flex items-center gap-1.5 text-red-600 hover:underline"><Trash2 size={14} />Delete</button>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

export default MyRequirements
