import React, { useCallback, useEffect, useState } from 'react'
import { Trash2, ChevronLeft, ChevronRight, MessageSquare } from 'lucide-react'
import api from '../lib/api'
import { summary, when } from '../lib/requirements'

const NAVY = '#193C06'
const STATES = { open: ['Open', 'bg-emerald-100 text-emerald-700'], closed: ['Closed by buyer', 'bg-slate-100 text-slate-600'], ended: ['Ended after 60 days', 'bg-slate-100 text-slate-600'] }
const rupees = (n) => (n >= 10_000_000 ? `₹${Number((n / 10_000_000).toFixed(2))} Crore` : n >= 100_000 ? `₹${Number((n / 100_000).toFixed(2))} Lakh` : `₹${Math.round(n).toLocaleString('en-IN')}`)

// Admin → Requirements: what buyers have asked for, and a way to remove an unsuitable request.
const RequirementsAdmin = () => {
  const [page, setPage] = useState(1)
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState(null)

  const load = useCallback(() => api.get(`/admin/requirements?page=${page}`).then(setData).catch((err) => setError(err.message)), [page])
  useEffect(() => { load() }, [load])

  const remove = async (r) => {
    if (!window.confirm(`Delete this requirement from ${r.buyer.name}? The answers to it are deleted too. This cannot be undone.`)) return
    setBusyId(r.id)
    setError('')
    try {
      await api.delete(`/requirements/${r.id}`)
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
        <h1 className="text-2xl sm:text-3xl font-bold" style={{ color: NAVY }}>Requirements</h1>
        <p className="text-slate-500 mt-1">What buyers and tenants have asked for. Delete a request that is spam or contains a phone number or abuse.</p>
      </div>
      {error && <p className="mb-4 px-4 py-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">{error}</p>}

      {!data ? (
        <div className="h-40 rounded-2xl bg-slate-100 animate-pulse" />
      ) : data.requirements.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-10 text-center">
          <h3 className="text-xl font-semibold text-slate-600 mb-2">No requirements yet</h3>
          <p className="text-slate-400">They appear here when buyers post what they are looking for.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {data.requirements.map((r) => {
            const [label, tone] = STATES[r.state]
            return (
              <div key={r.id} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-bold text-slate-800 first-letter:uppercase">{summary(r)}</p>
                    <p className="text-sm text-slate-600 mt-1">Up to <b>{rupees(r.budgetMax)}{r.listingFor === 'rent' ? ' /month' : ''}</b> · Posted {when(r.createdAt)}</p>
                    {r.note && <p className="text-sm text-slate-500 mt-2 break-words">"{r.note}"</p>}
                    <p className="text-xs text-slate-500 mt-3 break-all">
                      By {r.buyer.name} ({r.buyer.email}){r.buyer.suspended ? ' · account suspended' : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 text-blue-700 text-xs font-semibold whitespace-nowrap"><MessageSquare size={12} />{r.answers} {r.answers === 1 ? 'answer' : 'answers'}</span>
                    <span className={`px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap ${tone}`}>{label}</span>
                    <button onClick={() => remove(r)} disabled={busyId === r.id} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50"><Trash2 size={14} /> Delete</button>
                  </div>
                </div>
              </div>
            )
          })}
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

export default RequirementsAdmin
