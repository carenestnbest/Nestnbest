import React, { useEffect, useState } from 'react'
import { Play, X, Maximize2, Rotate3d, ExternalLink } from 'lucide-react'
import { fileUrl } from '../lib/api'

// Floor plan drawings of a listing: small pictures that open full screen
export const FloorPlans = ({ plans, title }) => {
  const [open, setOpen] = useState(null)
  useEffect(() => {
    if (open === null) return undefined
    const onKey = (e) => { if (e.key === 'Escape') setOpen(null) }
    window.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [open])

  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {plans.map((plan, index) => (
          <button key={plan.id} type="button" onClick={() => setOpen(index)} className="group relative rounded-xl border border-slate-200 bg-slate-50 overflow-hidden">
            <img src={fileUrl(plan.thumbUrl || plan.url)} alt={`Floor plan ${index + 1} of ${title}`} loading="lazy" className="w-full h-56 object-contain" />
            <span className="absolute bottom-2 right-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/95 border border-slate-200 text-xs font-semibold text-slate-700">
              <Maximize2 size={12} /> View larger
            </span>
          </button>
        ))}
      </div>
      {open !== null && (
        <div className="fixed inset-0 z-[1500] bg-black/90 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Floor plan" onClick={() => setOpen(null)}>
          <button type="button" onClick={() => setOpen(null)} aria-label="Close" className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/15 text-white flex items-center justify-center hover:bg-white/25"><X size={20} /></button>
          <img src={fileUrl(plans[open].url)} alt={`Floor plan of ${title}`} className="max-w-full max-h-full object-contain bg-white rounded-lg" onClick={(e) => e.stopPropagation()} />
        </div>
      )}
    </>
  )
}

// A YouTube video of the listing. Nothing is loaded from YouTube until the visitor presses play,
// and then it plays from YouTube's "no cookie" address.
export const VideoTour = ({ videoId, title }) => {
  const [playing, setPlaying] = useState(false)
  return (
    <div className="relative w-full rounded-xl overflow-hidden bg-slate-900 aspect-video">
      {playing ? (
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&rel=0`}
          title={`Video of ${title}`}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          className="absolute inset-0 w-full h-full"
        />
      ) : (
        <button type="button" onClick={() => setPlaying(true)} aria-label={`Play the video of ${title}`} className="absolute inset-0 w-full h-full flex flex-col items-center justify-center gap-3 text-white hover:bg-white/5">
          <span className="w-16 h-16 rounded-full bg-white/95 flex items-center justify-center shadow-lg"><Play size={26} className="text-[#193C06] ml-1" fill="currentColor" /></span>
          <span className="text-sm font-semibold">Watch the video tour</span>
          <span className="text-xs text-white/60">Plays from YouTube</span>
        </button>
      )}
    </div>
  )
}

// A 360° walk-through made on Kuula or Matterport. Like the video, nothing is loaded from the
// other site until the visitor asks for it.
export const VirtualTour = ({ url, title }) => {
  const [open, setOpen] = useState(false)
  const from = url.includes('matterport.com') ? 'Matterport' : 'Kuula'
  return (
    <div>
      <div className="relative w-full rounded-xl overflow-hidden bg-slate-900 aspect-video">
        {open ? (
          <iframe
            src={url}
            title={`360° tour of ${title}`}
            allow="xr-spatial-tracking; gyroscope; accelerometer; fullscreen"
            allowFullScreen
            className="absolute inset-0 w-full h-full"
          />
        ) : (
          <button type="button" onClick={() => setOpen(true)} aria-label={`Open the 360° tour of ${title}`} className="absolute inset-0 w-full h-full flex flex-col items-center justify-center gap-3 text-white hover:bg-white/5">
            <span className="w-16 h-16 rounded-full bg-white/95 flex items-center justify-center shadow-lg"><Rotate3d size={28} className="text-[#193C06]" /></span>
            <span className="text-sm font-semibold">Look around in 360°</span>
            <span className="text-xs text-white/60">Opens from {from}</span>
          </button>
        )}
      </div>
      <a href={url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1.5 mt-3 text-sm font-semibold text-[#1E88E5] hover:underline">
        <ExternalLink size={14} />Open the tour in a new tab
      </a>
    </div>
  )
}
