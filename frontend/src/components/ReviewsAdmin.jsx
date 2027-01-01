import React, { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { EyeOff, Eye, ChevronLeft, ChevronRight } from 'lucide-react'
import api from '../lib/api'
import Stars from './Stars'

const NAVY = '#193C06'
const when = (iso) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })

// Admin → Reviews: read what people wrote about builders and consultants, and take a bad one off the site.
const ReviewsAdmin = () => {
  // 'listers': reviews of builders and consultants; 'areas': reviews of localities
  const [about, setAbout] = useState('listers')
  const base = about === 'areas' ? '/admin/area-reviews' : '/admin/reviews'
  const [status, setStatus] = useState('published')
  const [page, setPage] = useState(1)
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState(null)

  const load = useCallback(() => api.get(`${base}?status=${status}&page=${page}`).then(setData).catch((err) => setError(err.message)), [base, status, page])
  useEffect(() => { load() }, [load])

  const change = async (review, next) => {
    setBusyId(review.id)
    setError('')
    try {
      await api.post(`${base}/${review.id}/status`, { status: next })
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusyId(null)
    }
  }

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1
  return (
    <>
      <div className="mb-6">
        <h1 className="text-2xl sm:text-3xl font-bold" style={{ color: NAVY }}>Reviews</h1>
        <p className="text-slate-500 mt-1">{about === 'areas'
          ? 'What people wrote about living in a locality. Hide a review that is abusive, false, or about a person or a listing.'
          : 'What buyers wrote about builders and consultants. Hide a review that is abusive, false or not from a real customer.'}</p>
      </div>
      <div className="inline-flex p-1 mb-4 rounded-xl bg-slate-100" role="group" aria-label="Reviews about">
        {[['listers', 'About builders and consultants'], ['areas', 'About localities']].map(([id, label]) => (
          <button key={id} onClick={() => { setAbout(id); setData(null); setPage(1); setError('') }} aria-pressed={about === id}
            className={`px-4 py-2 rounded-lg text-sm font-semibold ${about === id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}>
            {label}
          </button>
        ))}
      </div>
      <div />
      <div className="flex flex-wrap gap-2 mb-6">
        {[['published', 'On the site'], ['hidden', 'Hidden']].map(([id, label]) => (
          <button key={id} onClick={() => { setStatus(id); setPage(1) }} aria-pressed={status === id} className="px-4 py-2.5 rounded-xl text-sm font-semibold transition-all duration-200" style={{ backgroundColor: status === id ? NAVY : '#fff', color: status === id ? '#fff' : '#334155', border: `1px solid ${status === id ? NAVY : '#E2E8F0'}` }}>
            {label}
          </button>
        ))}
      </div>
      {error && <p className="mb-4 px-4 py-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">{error}</p>}

      {!data ? (
        <div className="h-40 rounded-2xl bg-slate-100 animate-pulse" />
      ) : data.reviews.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-10 text-center">
          <h3 className="text-xl font-semibold text-slate-600 mb-2">{status === 'published' ? 'No reviews yet' : 'No hidden reviews'}</h3>
          <p className="text-slate-400">{status === 'published' ? 'Reviews appear here as soon as buyers write them.' : 'Reviews you hide are kept here, so you can put one back.'}</p>
        </div>
      ) : (
        <div className="space-y-4">
          {data.reviews.map((r) => (
            <div key={r.id} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                    <Stars value={r.rating} />
                    <span className="text-slate-500">about</span>
                    {r.area
                      ? <Link to={r.area.path} target="_blank" className="font-semibold text-[#1E88E5] hover:underline">{r.area.name}</Link>
                      : <Link to={`/lister/${r.lister.id}`} target="_blank" className="font-semibold text-[#1E88E5] hover:underline">{r.lister.companyName || r.lister.name}</Link>}
                  </p>
                  {r.area ? (
                    <>
                      {r.good && <p className="text-sm text-slate-700 mt-3 leading-relaxed break-words"><span className="font-semibold text-emerald-700">Good: </span>{r.good}</p>}
                      {r.bad && <p className="text-sm text-slate-700 mt-2 leading-relaxed break-words"><span className="font-semibold text-amber-700">Could be better: </span>{r.bad}</p>}
                    </>
                  ) : <p className="text-sm text-slate-700 mt-3 leading-relaxed break-words">{r.comment}</p>}
                  <p className="text-xs text-slate-500 mt-3 break-all">By {r.author.name} ({r.author.email}) · {when(r.at)}</p>
                </div>
                {r.status === 'published' ? (
                  <button onClick={() => change(r, 'hidden')} disabled={busyId === r.id} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-amber-200 bg-white text-amber-700 text-sm font-semibold hover:bg-amber-50 disabled:opacity-50 whitespace-nowrap"><EyeOff size={15} /> Hide</button>
                ) : (
                  <button onClick={() => change(r, 'published')} disabled={busyId === r.id} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"><Eye size={15} /> Put back</button>
                )}
              </div>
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

export default ReviewsAdmin
