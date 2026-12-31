import React, { useCallback, useContext, useEffect, useState } from 'react'
import ReviewReply from './ReviewReply'
import api from '../lib/api'
import { useAuth } from '../context/AuthContext'
import { AppContext } from '../context/AppContext'
import Stars from './Stars'

const NAVY = '#193C06'
const when = (iso) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })

const WHY_NOT = {
  not_contacted: 'You can write a review after you have contacted this person about one of their properties.',
  own_profile: 'This is your own profile. Reviews are written by people who contacted you.',
  staff: 'Staff accounts cannot write reviews.',
}

// The reviews section of a builder's or consultant's profile page.
const ListerReviews = ({ listerId, name, onRating }) => {
  const { user } = useAuth()
  const { openSignup } = useContext(AppContext)
  const [data, setData] = useState(null)
  const [page, setPage] = useState(1)
  const [reviews, setReviews] = useState([])
  const [writing, setWriting] = useState(false)
  const [rating, setRating] = useState(0)
  const [comment, setComment] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const res = await api.get(`/listers/${listerId}/reviews`)
    setData(res)
    setReviews(res.reviews)
    setPage(1)
    onRating?.(res.rating)
  }, [listerId]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load().catch(() => {}) }, [load, user?.id])

  const more = async () => {
    const res = await api.get(`/listers/${listerId}/reviews?page=${page + 1}`)
    setReviews((old) => [...old, ...res.reviews])
    setPage(page + 1)
  }
  const start = () => {
    setRating(data.mine?.rating || 0)
    setComment(data.mine?.comment || '')
    setError('')
    setWriting(true)
  }
  const send = async (e) => {
    e.preventDefault()
    if (!rating) { setError('Please choose 1 to 5 stars.'); return }
    setBusy(true)
    setError('')
    try {
      await api.post(`/listers/${listerId}/reviews`, { rating, comment })
      setWriting(false)
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  const remove = async () => {
    if (!window.confirm('Delete your review?')) return
    await api.delete(`/listers/${listerId}/reviews`).catch(() => {})
    await load()
  }

  if (!data) return null
  const hiddenMine = data.mine?.status === 'hidden'
  return (
    <section className="mt-10" aria-label="Reviews">
      <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
        <div>
          <h2 className="text-2xl font-bold" style={{ color: NAVY }}>Reviews</h2>
          {data.rating.count > 0 ? (
            <p className="flex items-center gap-2 mt-1 text-slate-600">
              <Stars value={data.rating.average} />
              <b className="text-slate-800">{data.rating.average.toFixed(1)}</b> from {data.rating.count} {data.rating.count === 1 ? 'review' : 'reviews'}
            </p>
          ) : (
            <p className="mt-1 text-slate-500">No reviews yet.</p>
          )}
        </div>
        {!writing && !hiddenMine && (
          data.canReview ? (
            <button onClick={start} className="px-4 py-2.5 rounded-lg text-white text-sm font-semibold hover:shadow-lg" style={{ backgroundColor: NAVY }}>{data.mine ? 'Change my review' : 'Write a review'}</button>
          ) : data.whyNot === 'signed_out' ? (
            <button onClick={() => openSignup('login')} className="px-4 py-2.5 rounded-lg border border-slate-200 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50">Log in to write a review</button>
          ) : null
        )}
      </div>

      {!writing && !data.canReview && WHY_NOT[data.whyNot] && <p className="mb-5 text-sm text-slate-500">{WHY_NOT[data.whyNot]}</p>}
      {hiddenMine && <p className="mb-5 px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-900">Your review of {name} was removed by our team because it did not follow our rules.</p>}

      {writing && (
        <form onSubmit={send} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 mb-6">
          <p className="text-sm font-semibold text-slate-700 mb-2">How was your experience with {name}?</p>
          <Stars value={rating} size={28} onChange={setRating} />
          <label className="block text-xs font-semibold text-slate-500 mt-4 mb-1.5" htmlFor="review-comment">Your review</label>
          <textarea id="review-comment" rows={4} value={comment} onChange={(e) => setComment(e.target.value)} minLength={20} maxLength={800} required className="w-full px-4 py-2.5 rounded-lg border border-slate-200 text-sm text-slate-800 focus:outline-none focus:border-[#1E88E5]" placeholder="Were they helpful and honest? Did they answer quickly?" />
          <p className="text-xs text-slate-500 mt-1">Shown with your first name. Please be fair and write only what happened to you.</p>
          {error && <p role="alert" className="mt-3 px-3 py-2.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">{error}</p>}
          <div className="flex flex-wrap gap-3 mt-4">
            <button type="submit" disabled={busy} className="px-5 py-2.5 rounded-lg text-white text-sm font-semibold disabled:opacity-50" style={{ backgroundColor: NAVY }}>{busy ? 'Saving...' : 'Post review'}</button>
            <button type="button" onClick={() => setWriting(false)} className="px-5 py-2.5 rounded-lg border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50">Cancel</button>
            {data.mine && <button type="button" onClick={remove} className="px-5 py-2.5 rounded-lg text-sm font-semibold text-red-600 hover:bg-red-50">Delete my review</button>}
          </div>
        </form>
      )}

      {reviews.length > 0 && (
        <ul className="grid gap-4 md:grid-cols-2">
          {reviews.map((r) => (
            <li key={r.id} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
              <div className="flex items-center justify-between gap-3">
                <Stars value={r.rating} />
                <span className="text-xs text-slate-400">{when(r.at)}{r.edited ? ' · edited' : ''}</span>
              </div>
              <p className="text-sm text-slate-700 mt-3 leading-relaxed break-words">{r.comment}</p>
              <p className="text-sm font-semibold text-slate-800 mt-3">{r.author}</p>
              <ReviewReply
                listerId={listerId}
                review={r}
                name={name}
                canReply={Boolean(data.canReply)}
                onChange={(change) => setReviews((old) => old.map((x) => (x.id === r.id ? { ...x, ...change } : x)))}
              />
            </li>
          ))}
        </ul>
      )}
      {reviews.length < data.rating.count && (
        <div className="text-center mt-6">
          <button onClick={more} className="px-6 py-2.5 rounded-lg border border-slate-200 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50">Show more reviews</button>
        </div>
      )}
    </section>
  )
}

export default ListerReviews
