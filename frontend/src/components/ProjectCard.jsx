import React from 'react'
import { Link } from 'react-router-dom'
import { MapPin, ImageOff, Building2, CalendarDays, Home } from 'lucide-react'
import { fileUrl } from '../lib/api'
import { projectLink } from '../lib/search'

const NAVY = '#193C06'

export const STAGE_STYLE = {
  'New Launch': 'bg-blue-600',
  'Under Construction': 'bg-amber-600',
  'Ready to Move': 'bg-emerald-600',
}

// A builder project as a card, used on the projects page and the home page
const ProjectCard = ({ project: p }) => (
  <Link
    to={projectLink(p)}
    className="flex flex-col h-full bg-white rounded-2xl border border-slate-100 shadow-lg overflow-hidden group hover:shadow-xl transition-all duration-300 hover:-translate-y-1"
  >
    <div className="relative h-52 overflow-hidden bg-slate-100 flex-shrink-0">
      {p.coverThumb ? (
        <img src={fileUrl(p.coverThumb)} alt={p.name} loading="lazy" className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" />
      ) : (
        <div className="w-full h-full flex flex-col items-center justify-center text-slate-400">
          <ImageOff size={30} />
          <span className="text-xs mt-2">No photos yet</span>
        </div>
      )}
      <span className={`absolute top-3 left-3 px-3 py-1 rounded-full text-xs font-bold text-white ${STAGE_STYLE[p.stage] || 'bg-black/60'}`}>{p.stage}</span>
    </div>
    <div className="p-6 flex flex-col flex-1">
      <h3 className="text-lg font-bold text-slate-800 line-clamp-2">{p.name}</h3>
      <p className="text-sm text-slate-500 mt-0.5">by {p.builderName}</p>
      <p className="flex items-center gap-1.5 text-sm text-slate-500 mt-2">
        <MapPin size={15} className="flex-shrink-0" />
        <span className="truncate">{p.location}</span>
      </p>
      <div className="flex flex-wrap gap-2 mt-4 mb-5">
        {[
          p.unitTypes && [Home, p.unitTypes],
          p.possession && [CalendarDays, `Possession ${p.possession}`],
          p.listingCount > 0 && [Building2, `${p.listingCount} ${p.listingCount === 1 ? 'unit' : 'units'} listed`],
        ].filter(Boolean).map(([Icon, text]) => (
          <span key={text} className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-100 text-xs text-slate-600 font-medium">
            <Icon size={12} />
            {text}
          </span>
        ))}
      </div>
      <p className="mt-auto pt-4 border-t border-slate-100 text-lg font-bold" style={{ color: NAVY }}>{p.priceDisplay}</p>
    </div>
  </Link>
)

export default ProjectCard
