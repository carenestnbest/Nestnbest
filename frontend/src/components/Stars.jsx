import React from 'react'
import { Star } from 'lucide-react'

// Five stars, filled up to `value`. With onChange they become buttons to choose a rating.
const Stars = ({ value = 0, size = 16, onChange }) => (
  <span className="inline-flex items-center gap-0.5" role={onChange ? 'radiogroup' : 'img'} aria-label={onChange ? 'Your rating' : `${value} out of 5 stars`}>
    {[1, 2, 3, 4, 5].map((n) => {
      const star = <Star size={size} className={n <= Math.round(value) ? 'text-amber-500' : 'text-slate-300'} fill={n <= Math.round(value) ? 'currentColor' : 'none'} />
      return onChange ? (
        <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} ${n === 1 ? 'star' : 'stars'}`} onClick={() => onChange(n)} className="p-0.5 rounded hover:scale-110 transition-transform">
          {star}
        </button>
      ) : <span key={n}>{star}</span>
    })}
  </span>
)

// "★ 4.5 (12 reviews)" in one line; nothing when there are no reviews yet
export const RatingLine = ({ rating, className = '' }) =>
  rating?.count > 0 ? (
    <span className={`inline-flex items-center gap-1.5 ${className}`}>
      <Star size={14} className="text-amber-500" fill="currentColor" />
      <b>{rating.average.toFixed(1)}</b>
      <span className="text-slate-500">({rating.count} {rating.count === 1 ? 'review' : 'reviews'})</span>
    </span>
  ) : null

export default Stars
