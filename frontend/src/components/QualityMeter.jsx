import React from 'react'
import { Link } from 'react-router-dom'
import { Lightbulb, Pencil, CheckCircle2 } from 'lucide-react'
import { listingQuality } from '../lib/quality'

const NAVY = '#193C06'
const COLORS = { good: '#059669', fair: '#D97706', poor: '#DC2626' }

// The thin bar on a dashboard card
export const QualityBar = ({ property, onClick }) => {
  const q = listingQuality(property)
  return (
    <button type="button" onClick={onClick} title="See how to improve this listing" className="w-full text-left mb-4 group">
      <span className="flex items-center justify-between text-xs mb-1.5">
        <span className="text-slate-500 group-hover:text-slate-700">Listing quality</span>
        <span className="font-semibold" style={{ color: COLORS[q.tone] }}>{q.score}% · {q.label}</span>
      </span>
      <span className="block h-1.5 rounded-full bg-slate-100 overflow-hidden" role="img" aria-label={`Listing quality ${q.score} percent`}>
        <span className="block h-full rounded-full" style={{ width: `${q.score}%`, backgroundColor: COLORS[q.tone] }} />
      </span>
    </button>
  )
}

// The box inside the listing popup: score and what to add
const QualityMeter = ({ property, canEdit = true }) => {
  const q = listingQuality(property)
  return (
    <section className="rounded-2xl border border-slate-100 shadow-sm p-5" aria-label="Listing quality">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <h3 className="text-lg font-bold" style={{ color: NAVY }}>Listing quality</h3>
        <p className="text-sm font-semibold" style={{ color: COLORS[q.tone] }}>{q.score}% · {q.label}</p>
      </div>
      <div className="h-2 rounded-full bg-slate-100 overflow-hidden" role="img" aria-label={`Listing quality ${q.score} percent`}>
        <div className="h-full rounded-full" style={{ width: `${q.score}%`, backgroundColor: COLORS[q.tone] }} />
      </div>
      {q.tips.length === 0 ? (
        <p className="flex items-center gap-2 mt-4 text-sm text-emerald-700"><CheckCircle2 size={16} /> Nothing is missing. Buyers see everything they need.</p>
      ) : (
        <>
          <p className="text-sm text-slate-600 mt-4 mb-2">Listings with more detail get more enquiries. To improve this one:</p>
          <ul className="space-y-2">
            {q.tips.slice(0, 5).map((tip) => (
              <li key={tip} className="flex items-start gap-2 text-sm text-slate-700"><Lightbulb size={15} className="flex-shrink-0 mt-0.5 text-amber-500" />{tip}</li>
            ))}
          </ul>
          {canEdit && (
            <Link to={`/post-property?edit=${property.id}`} className="inline-flex items-center gap-2 mt-4 px-4 py-2.5 rounded-lg text-white text-sm font-semibold hover:shadow-lg" style={{ backgroundColor: NAVY }}>
              <Pencil size={15} /> Edit listing
            </Link>
          )}
        </>
      )}
    </section>
  )
}

export default QualityMeter
