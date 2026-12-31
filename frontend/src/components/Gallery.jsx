import React, { useState, useEffect } from 'react'
import { Camera, ChevronLeft, ChevronRight, ImageOff, X } from 'lucide-react'
import { fileUrl } from '../lib/api'

const NAVY = '#193C06'
const ROOM_NAMES = { bedroom: 'Bedroom', bathroom: 'Bathroom', livingRoom: 'Living room', kitchen: 'Kitchen', balcony: 'Balcony', parking: 'Parking', floorPlan: 'Floor plan' }

// Large photo with up to four smaller ones beside it. Clicking opens all photos full screen.
const Gallery = ({ images, title, badge }) => {
  const [active, setActive] = useState(0)
  const [full, setFull] = useState(false)
  const count = images.length
  const go = (step) => setActive((now) => (now + step + count) % count)

  useEffect(() => {
    if (!full) return undefined
    const onKey = (e) => {
      if (e.key === 'Escape') setFull(false)
      if (e.key === 'ArrowLeft') setActive((now) => (now - 1 + count) % count)
      if (e.key === 'ArrowRight') setActive((now) => (now + 1) % count)
    }
    window.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [full, count])

  if (count === 0) {
    return (
      <div className="h-[220px] sm:h-[300px] rounded-2xl bg-slate-200 flex flex-col items-center justify-center text-slate-500">
        <ImageOff size={36} />
        <p className="text-sm mt-3">The owner has not added photos yet</p>
      </div>
    )
  }

  const caption = (img) => (ROOM_NAMES[img.category] ? `${ROOM_NAMES[img.category]} · ` : '')
  const arrows = (
    <>
      <button onClick={(e) => { e.stopPropagation(); go(-1) }} aria-label="Previous photo" className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 flex items-center justify-center rounded-full bg-white/80 hover:bg-white shadow-md">
        <ChevronLeft size={18} style={{ color: NAVY }} />
      </button>
      <button onClick={(e) => { e.stopPropagation(); go(1) }} aria-label="Next photo" className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 flex items-center justify-center rounded-full bg-white/80 hover:bg-white shadow-md">
        <ChevronRight size={18} style={{ color: NAVY }} />
      </button>
    </>
  )
  const side = images.slice(1, 5)

  return (
    <>
      <div className={`grid grid-cols-1 gap-3 ${side.length ? 'lg:grid-cols-[1.6fr_1fr]' : ''}`}>
        <div className="relative h-[280px] sm:h-[420px] rounded-2xl overflow-hidden bg-slate-200">
          <button onClick={() => setFull(true)} aria-label="Open photos full screen" className="w-full h-full block cursor-zoom-in">
            <img src={fileUrl(images[active].url)} alt={title} className="w-full h-full object-cover" />
          </button>
          {count > 1 && arrows}
          <span className="absolute top-3 left-3 px-3 py-1 rounded-full text-xs font-bold text-white bg-[#1E88E5]">{badge}</span>
          <span className="absolute bottom-3 right-3 px-3 py-1.5 rounded-lg text-xs font-semibold bg-black/60 text-white flex items-center gap-1.5 pointer-events-none">
            <Camera size={13} />
            {caption(images[active])}{active + 1} / {count}
          </span>
        </div>
        {side.length > 0 && (
          <div className={`hidden lg:grid gap-3 h-[420px] ${side.length > 2 ? 'grid-cols-2' : 'grid-cols-1'}`}>
            {side.map((img, i) => (
              <button key={img.id} onClick={() => { setActive(i + 1); if (i === 3 && count > 5) setFull(true) }} className="relative rounded-xl overflow-hidden min-h-0">
                <img src={fileUrl(img.thumbUrl || img.url)} loading="lazy" alt={`${title}, photo ${i + 2}`} className="w-full h-full object-cover hover:scale-105 transition-transform duration-300" />
                {i === 3 && count > 5 && <span className="absolute inset-0 bg-black/50 text-white font-bold flex items-center justify-center">+{count - 5} photos</span>}
              </button>
            ))}
          </div>
        )}
      </div>

      {full && (
        <div role="dialog" aria-label="Photos" className="fixed inset-0 z-[80] bg-black flex items-center justify-center" onClick={() => setFull(false)}>
          <img src={fileUrl(images[active].url)} alt={title} className="max-w-full max-h-full object-contain" onClick={(e) => e.stopPropagation()} />
          {count > 1 && arrows}
          <button onClick={() => setFull(false)} aria-label="Close photos" className="absolute top-4 right-4 w-11 h-11 rounded-full bg-white/90 flex items-center justify-center"><X size={20} /></button>
          <span className="absolute bottom-5 left-1/2 -translate-x-1/2 px-3 py-1.5 rounded-lg text-sm bg-black/60 text-white">{caption(images[active])}{active + 1} / {count}</span>
        </div>
      )}
    </>
  )
}

export default Gallery
