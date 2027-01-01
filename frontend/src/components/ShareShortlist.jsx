import React, { useEffect, useState } from 'react'
import { Share2, Copy, Check, MessageCircle } from 'lucide-react'
import api from '../lib/api'

const NAVY = '#193C06'

// Account → Shortlist: share the saved properties with family through a private link
const ShareShortlist = () => {
  const [link, setLink] = useState(undefined)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    api.get('/me/shortlist/share').then((data) => setLink(data.link)).catch(() => setLink(null))
  }, [])

  const run = async (work) => {
    setBusy(true)
    setError('')
    try {
      setLink((await work()).link)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setError('Could not copy. Select the link and copy it yourself.')
    }
  }

  if (link === undefined) return null
  return (
    <div className="mb-5 px-4 py-3 rounded-xl bg-white border border-slate-100 shadow-sm">
      {!link ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-slate-600">Deciding with family? Send them one link to everything you saved. Your notes stay private.</p>
          <button type="button" onClick={() => run(() => api.post('/me/shortlist/share'))} disabled={busy}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-white text-sm font-semibold disabled:opacity-50" style={{ backgroundColor: NAVY }}>
            <Share2 size={15} />Share my shortlist
          </button>
        </div>
      ) : (
        <>
          <p className="text-sm font-semibold text-slate-700">Your shortlist is shared. Anyone with this link can see your saved properties, not your notes.</p>
          <div className="flex flex-wrap items-center gap-2 mt-2">
            <input readOnly value={link} onFocus={(e) => e.target.select()} aria-label="Link to your shortlist"
              className="flex-1 min-w-[12rem] px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-sm text-slate-700" />
            <button type="button" onClick={copy} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50">
              {copied ? <Check size={15} className="text-emerald-600" /> : <Copy size={15} />}{copied ? 'Copied' : 'Copy'}
            </button>
            {/* A button, not a link: some ad blockers hide links that open WhatsApp with a ready message */}
            <button type="button" onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(`Properties I saved on Nestnbest: ${link}`)}`, '_blank', 'noopener')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50">
              <MessageCircle size={15} className="text-emerald-600" />WhatsApp
            </button>
            <button type="button" onClick={() => run(() => api.delete('/me/shortlist/share'))} disabled={busy} className="px-2 py-2 text-sm font-semibold text-red-600 hover:underline disabled:opacity-50">
              Stop sharing
            </button>
          </div>
        </>
      )}
      {error && <p className="text-sm text-red-600 mt-2">{error}</p>}
    </div>
  )
}

export default ShareShortlist
