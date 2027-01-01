import React, { useCallback, useContext, useEffect, useState } from 'react'
import { ThumbsUp, ThumbsDown } from 'lucide-react'
import api from '../lib/api'
import { useAuth } from '../context/AuthContext'
import { AppContext } from '../context/AppContext'
import Stars, { RatingLine } from './Stars'

const NAVY = '#193C06'
const input = 'w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#1E88E5]'
const when = (iso) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
const CONNECTIONS = [['live', 'I live here'], ['lived', 'I lived here before'], ['work', 'I work here'], ['visit', 'I visit often']]
const CONNECTION_WORDS = { live: 'Lives here', lived: 'Lived here', work: 'Works here', visit: 'Visits often' }
const WHY_NOT = {
  staff: 'Staff accounts cannot write reviews.',
  hidden: 'Your review of this place was removed by our team.',
}

// On a locality page: what people say about living there, and a form to add your own
const AreaReviews = ({ path, name }) => {
  const { user } = useAuth()
  const { openSignup } = useContext(AppContext)
  const [data, setData] = useState(null)
  const [reviews, setReviews] = useState([])
  const [page, setPage] = useState(1)
  const [writing, setWriting] = useState(false)
  const [form, setForm] = useState({ rating: 0, connection: '', good: '', bad: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  // "/property-in/noida/sector-62" -> "/areas/noida/sector-62/reviews"
  const address = `${path.replace('/property-in', '/areas')}/reviews`

  const load = useCallback(async () => {
    const res = await api.get(address)
    setData(res)
    setReviews(res.reviews)
    setPage(1)
  }, [address])
  useEffect(() => { setData(null); load().catch(() => {}) }, [load, user?.id])

  const more = async () => {
    const res = await api.get(`${address}?page=${page + 1}`)
    setReviews((old) => [...old, ...res.reviews])
    setPage(page + 1)
  }
  const start = () => {
    if (!user) return openSignup?.()
    setForm({ rating: data.mine?.rating || 0, connection: data.mine?.connection || '', good: data.mine?.good || '', bad: data.mine?.bad || '' })
    setError('')
    setWriting(true)
  }
  const send = async (event) => {
    event.preventDefault()
    if (!form.rating) return setError('Please choose 1 to 5 stars.')
    if (!form.connection) return setError('Please say how you know this place.')
    setBusy(true)
    setError('')
    try {
      await api.post(address, form)
      setWriting(false)
      await load()
    } catch (err) {
      setError(err.fields?.[0]?.message || err.message)
    } finally {
      setBusy(false)
    }
  }
  const remove = async () => {
    if (!window.confirm('Remove your review of this place?')) return
    await api.delete(address).catch(() => {})
    setWriting(false)
    await load()
  }

  if (!data) return null
  const canWrite = data.canWrite === 'ok' || data.canWrite === 'sign_in'
  return (
    <section className="mb-12" aria-labelledby="area-reviews-title">
      <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
        <div>
          <h2 id="area-reviews-title" className="text-2xl font-bold" style={{ color: NAVY }}>Living in {name}</h2>
          <p className="text-slate-500 mt-1">
            {data.rating.count > 0 ? <RatingLine rating={data.rating} className="text-sm" /> : 'No reviews yet. If you know this place, be the first to describe it.'}
          </p>
        </div>
        {canWrite && !writing && (
          <button type="button" onClick={start} className="px-5 py-2.5 rounded-xl text-white text-sm font-semibold" style={{ backgroundColor: NAVY }}>
            {data.mine ? 'Change my review' : 'Write a review'}
          </button>
        )}
      </div>
      {!canWrite && user && <p className="text-sm text-slate-500 mb-4">{WHY_NOT[data.canWrite]}</p>}

      {writing && (
        <form onSubmit={send} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 sm:p-6 mb-5 space-y-4 max-w-3xl">
          <div>
            <p className="text-sm font-semibold text-slate-700 mb-1.5">Your rating of {name}</p>
            <Stars value={form.rating} size={26} onChange={(rating) => setForm((f) => ({ ...f, rating }))} />
          </div>
          <div>
            <p className="text-sm font-semibold text-slate-700 mb-1.5">How do you know this place?</p>
            <div className="flex flex-wrap gap-2">
              {CONNECTIONS.map(([id, label]) => (
                <button key={id} type="button" onClick={() => setForm((f) => ({ ...f, connection: id }))} aria-pressed={form.connection === id}
                  className={`px-3 py-2 rounded-xl text-sm font-medium border ${form.connection === id ? 'text-white border-transparent' : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'}`}
                  style={form.connection === id ? { backgroundColor: NAVY } : undefined}>
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="area-good" className="block text-sm font-semibold text-slate-700 mb-1.5">What is good here?</label>
              <textarea id="area-good" rows={4} maxLength={1000} value={form.good} onChange={(e) => setForm((f) => ({ ...f, good: e.target.value }))}
                placeholder="Parks, metro, schools, markets, safety…" className={input} />
            </div>
            <div>
              <label htmlFor="area-bad" className="block text-sm font-semibold text-slate-700 mb-1.5">What could be better?</label>
              <textarea id="area-bad" rows={4} maxLength={1000} value={form.bad} onChange={(e) => setForm((f) => ({ ...f, bad: e.target.value }))}
                placeholder="Traffic, water, power cuts, noise…" className={input} />
            </div>
          </div>
          <p className="text-xs text-slate-500">Your first name and the first letter of your surname are shown with the review. Write about the place, not about a person or a listing.</p>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" disabled={busy} className="px-6 py-2.5 rounded-xl text-white text-sm font-semibold disabled:opacity-50" style={{ backgroundColor: NAVY }}>{busy ? 'Saving…' : 'Post my review'}</button>
            <button type="button" onClick={() => setWriting(false)} className="px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50">Cancel</button>
            {data.mine && <button type="button" onClick={remove} className="text-sm font-semibold text-red-600 hover:underline">Remove my review</button>}
          </div>
        </form>
      )}

      {reviews.length > 0 && (
        <div className="grid md:grid-cols-2 gap-4">
          {reviews.map((r) => (
            <article key={r.id} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Stars value={r.rating} />
                <span className="text-xs text-slate-400">{when(r.at)}</span>
              </div>
              {r.good && <p className="flex gap-2 mt-3 text-sm text-slate-700 leading-relaxed break-words"><ThumbsUp size={15} className="mt-1 shrink-0 text-emerald-600" /><span>{r.good}</span></p>}
              {r.bad && <p className="flex gap-2 mt-2 text-sm text-slate-700 leading-relaxed break-words"><ThumbsDown size={15} className="mt-1 shrink-0 text-amber-600" /><span>{r.bad}</span></p>}
              <p className="text-xs text-slate-500 mt-3">{r.author} · {CONNECTION_WORDS[r.connection]}</p>
            </article>
          ))}
        </div>
      )}
      {data.rating.count > reviews.length && (
        <button type="button" onClick={more} className="mt-4 px-5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50">Show more reviews</button>
      )}
    </section>
  )
}

export default AreaReviews
