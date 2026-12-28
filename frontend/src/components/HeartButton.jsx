import React from 'react'
import { Heart } from 'lucide-react'
import { useShortlist } from '../context/ShortlistContext'

// Saves a listing to the shortlist. "round" sits on a photo; "pill" sits beside the Share button.
const HeartButton = ({ propertyId, variant = 'round', className = '' }) => {
  const { isSaved, toggle } = useShortlist()
  const saved = isSaved(propertyId)

  const onClick = (e) => {
    // Cards are links; the heart must not open the listing
    e.preventDefault()
    e.stopPropagation()
    toggle(propertyId)
  }

  const heart = <Heart size={variant === 'pill' ? 16 : 17} className={saved ? 'fill-red-500 text-red-500' : ''} />

  if (variant === 'pill') {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-pressed={saved}
        className={`flex items-center gap-2 px-4 h-11 rounded-full border text-sm font-medium transition-colors ${saved ? 'border-red-200 bg-red-50 text-red-600' : 'border-slate-200 text-slate-600 hover:bg-slate-50'} ${className}`}
      >
        {heart}
        {saved ? 'Saved' : 'Save'}
      </button>
    )
  }

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={saved}
      aria-label={saved ? 'Remove from shortlist' : 'Save to shortlist'}
      title={saved ? 'Remove from shortlist' : 'Save to shortlist'}
      className={`w-9 h-9 rounded-full bg-white/95 shadow-md flex items-center justify-center text-slate-600 hover:scale-110 transition-transform duration-200 ${className}`}
    >
      {heart}
    </button>
  )
}

export default HeartButton
