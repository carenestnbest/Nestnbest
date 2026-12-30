import React, { useCallback, useEffect, useState } from 'react'
import { MapPin, Wallet, CheckCircle2, ChevronLeft, ChevronRight, Send } from 'lucide-react'
import api from '../lib/api'
import { useLocations } from '../lib/locations'
import { KINDS, summary, when } from '../lib/requirements'

const NAVY = '#193C06'
const BLUE = '#1E88E5'
const FIELD = 'px-3 py-2.5 rounded-lg border border-slate-200 bg-white text-sm text-slate-700 focus:outline-none focus:border-[#1E88E5]'

// Dashboard → Buyer requests: what buyers are looking for, and a way to answer them.
const BuyerRequests = () => {
  const { launchCities } = useLocations()
  const [filters, setFilters] = useState({ city: '', for: '', category: '' })
  const [page, setPage] = useState(1)
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [listings, setListings] = useState([]) // my live listings, to attach to an answer
  const [answering, setAnswering] = useState(null) // the request being answered
  const [message, setMessage] = useState('')
  const [propertyId, setPropertyId] = useState('')
  const [sending, setSending] = useState(false)
  const [formError, setFormError] = useState('')

  const load = useCallback(() => {
    const params = new URLSearchParams({ page: String(page) })
    Object.entries(filters).forEach(([key, value]) => value && params.set(key, value))
    return api.get(`/requirements?${params}`).then(setData).catch((err) => setError(err.message))
  }, [filters, page])
  useEffect(() => { load() }, [load])
  useEffect(() => {
    api.get('/properties/mine').then((res) => setListings(res.properties.filter((p) => p.status === 'live'))).catch(() => {})
  }, [])

  const change = (key) => (e) => { setFilters((f) => ({ ...f, [key]: e.target.value })); setPage(1) }
  const start = (r) => { setAnswering(r.id); setMessage(''); setPropertyId(''); setFormError('') }
  const send = async (e) => {
    e.preventDefault()
    setSending(true)
    setFormError('')
    try {
      await api.post(`/requirements/${answering}/respond`, { message, propertyId: propertyId || null })
      setAnswering(null)
      await load()
    } catch (err) {
      setFormError(err.message)
    } finally {
      setSending(false)
    }
  }

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1
  return (
    <>
      <div className="mb-6">
        <h1 className="text-2xl sm:text-3xl font-bold" style={{ color: NAVY }}>Buyer requests</h1>
        <p className="text-slate-500 mt-1">What buyers and tenants are looking for. Answer the ones you can help with.</p>
      </div>

      <div className="flex flex-wrap gap-3 mb-6">
        <select className={FIELD} value={filters.city} onChange={change('city')} aria-label="City">
          <option value="">All cities</option>
          {launchCities.map((c) => <option key={c}>{c}</option>)}
        </select>
        <select className={FIELD} value={filters.for} onChange={change('for')} aria-label="Buy or rent">
          <option value="">Buy and rent</option>
          <option value="sale">To buy</option>
          <option value="rent">To rent</option>
        </select>
        <select className={FIELD} value={filters.category} onChange={change('category')} aria-label="Kind of property">
          <option value="">All kinds</option>
          {KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
        </select>
      </div>

      {error && <p className="mb-4 px-4 py-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">{error}</p>}

      {!data ? (
        <div className="h-40 rounded-2xl bg-slate-100 animate-pulse" />
      ) : data.requirements.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-10 text-center">
          <h3 className="text-xl font-semibold text-slate-600 mb-2">No open requests</h3>
          <p className="text-slate-400">When a buyer posts what they are looking for, it appears here.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {data.requirements.map((r) => (
            <div key={r.id} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-bold text-slate-800 first-letter:uppercase">{summary(r)}</p>
                  <p className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate-600 mt-2">
                    <span className="inline-flex items-center gap-1.5"><Wallet size={14} className="text-slate-400" />Up to <b>{r.budgetDisplay}</b></span>
                    <span className="inline-flex items-center gap-1.5"><MapPin size={14} className="text-slate-400" />{r.city}</span>
                    <span>{r.buyerName} · {when(r.createdAt)}</span>
                  </p>
                  {r.note && <p className="text-sm text-slate-500 mt-2 break-words">"{r.note}"</p>}
                  {r.myMatches > 0 && !r.answeredAt && (
                    <p className="inline-flex items-center gap-1.5 mt-3 px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-semibold">
                      <CheckCircle2 size={13} /> {r.myMatches === 1 ? 'One of your listings may fit' : `${r.myMatches} of your listings may fit`}
                    </p>
                  )}
                </div>
                {r.answeredAt ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-100 text-emerald-700 text-xs font-semibold whitespace-nowrap"><CheckCircle2 size={14} />Answered {when(r.answeredAt)}</span>
                ) : answering !== r.id && (
                  <button onClick={() => start(r)} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-white text-sm font-semibold hover:shadow-lg whitespace-nowrap" style={{ backgroundColor: NAVY }}>
                    <Send size={15} /> I have this
                  </button>
                )}
              </div>

              {answering === r.id && (
                <form onSubmit={send} className="mt-4 pt-4 border-t border-slate-100 space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-500 mb-1.5" htmlFor="answer-message">Your message to {r.buyerName}</label>
                    <textarea id="answer-message" className={`${FIELD} w-full`} rows={3} value={message} onChange={(e) => setMessage(e.target.value)} minLength={10} maxLength={600} required placeholder="I have a 2 BHK in Sector 62 for 75 Lakh, ready to move..." />
                  </div>
                  {listings.length > 0 && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-500 mb-1.5" htmlFor="answer-listing">Attach one of your live listings (optional)</label>
                      <select id="answer-listing" className={`${FIELD} w-full max-w-md`} value={propertyId} onChange={(e) => setPropertyId(e.target.value)}>
                        <option value="">No listing</option>
                        {listings.map((p) => <option key={p.id} value={p.id}>{p.title} · {p.priceDisplay}</option>)}
                      </select>
                    </div>
                  )}
                  <p className="text-xs text-slate-500">Your name and phone number are sent to the buyer with this message, so they can call you. You can answer each request once.</p>
                  {formError && <p role="alert" className="px-3 py-2.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">{formError}</p>}
                  <div className="flex flex-wrap gap-3">
                    <button type="submit" disabled={sending} className="px-5 py-2.5 rounded-lg text-white text-sm font-semibold disabled:opacity-50" style={{ backgroundColor: BLUE }}>{sending ? 'Sending...' : 'Send to buyer'}</button>
                    <button type="button" onClick={() => setAnswering(null)} className="px-5 py-2.5 rounded-lg border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50">Cancel</button>
                  </div>
                </form>
              )}
            </div>
          ))}
        </div>
      )}

      {data && pages > 1 && (
        <div className="flex items-center justify-between mt-6">
          <button disabled={page <= 1} onClick={() => setPage(page - 1)} className="inline-flex items-center gap-1 px-4 py-2 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"><ChevronLeft size={16} /> Newer</button>
          <span className="text-sm text-slate-500">Page {page} of {pages}</span>
          <button disabled={page >= pages} onClick={() => setPage(page + 1)} className="inline-flex items-center gap-1 px-4 py-2 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40">Older <ChevronRight size={16} /></button>
        </div>
      )}
    </>
  )
}

export default BuyerRequests
