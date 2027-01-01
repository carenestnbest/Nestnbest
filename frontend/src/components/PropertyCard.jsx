import React from 'react'
import { Link } from 'react-router-dom'
import { MapPin, ArrowRight, ImageOff, Bed, Maximize, Building2, TrendingDown, Star, ShieldCheck } from 'lucide-react'
import { fileUrl } from '../lib/api'
import { areaText, propertyLink } from '../lib/search'
import HeartButton from './HeartButton'

const NAVY = '#193C06'

// A listing as a card, used on the home page and under "Similar properties"
const PropertyCard = ({ property: p, compact = false }) => (
  <Link
    to={propertyLink(p)}
    className="flex flex-col h-full bg-white rounded-2xl border border-slate-100 shadow-lg overflow-hidden group hover:shadow-xl transition-all duration-300 hover:-translate-y-1"
  >
    <div className={`relative ${compact ? 'h-36' : 'h-56'} overflow-hidden bg-slate-100 flex-shrink-0`}>
      {p.coverImage ? (
        <img src={fileUrl(p.coverImage)} alt={p.title} loading="lazy" className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" />
      ) : (
        <div className="w-full h-full flex flex-col items-center justify-center text-slate-400">
          <ImageOff size={compact ? 22 : 30} />
          <span className="text-xs mt-2">No photos yet</span>
        </div>
      )}
      <div className="absolute top-3 left-3 right-14 flex flex-wrap items-center gap-1.5">
        <span className="px-3 py-1 rounded-full text-xs font-bold text-white bg-black/60">
          {p.listingFor === 'rent' ? 'For Rent' : 'For Sale'}
        </span>
        {p.featured && (
          <span className="flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold text-amber-900 bg-amber-300 shadow">
            <Star size={12} fill="currentColor" /> Featured
          </span>
        )}
        {p.verified && (
          <span className="flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold text-white bg-emerald-600 shadow" title="Ownership papers checked by Nestnbest">
            <ShieldCheck size={12} /> Verified
          </span>
        )}
      </div>
      {p.priceDrop && (
        <span className="absolute bottom-3 left-3 flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold text-white bg-emerald-600 shadow">
          <TrendingDown size={13} /> Price reduced
        </span>
      )}
      <HeartButton propertyId={p.id} className="absolute top-3 right-3" />
    </div>

    <div className={`${compact ? 'p-4' : 'p-6'} flex flex-col flex-1`}>
      <h3 className={`${compact ? 'text-sm' : 'text-lg'} font-bold text-slate-800 mb-2 line-clamp-2`}>{p.title}</h3>
      <div className={`flex items-center gap-1.5 ${compact ? 'text-xs' : 'text-sm'} text-slate-500 mb-3`}>
        <MapPin size={compact ? 12 : 16} className="flex-shrink-0" />
        <span className="truncate">{p.location}</span>
      </div>
      {!compact && (
        <div className="flex flex-wrap gap-2 mb-5">
          {[
            p.bedrooms && [Bed, `${p.bedrooms} BHK`],
            areaText(p) && [Maximize, areaText(p)],
            [Building2, p.furnishing || p.subType],
          ].filter(Boolean).map(([Icon, text]) => (
            <span key={text} className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-100 text-xs text-slate-600 font-medium">
              <Icon size={12} />
              {text}
            </span>
          ))}
        </div>
      )}
      <div className={`mt-auto flex items-center justify-between gap-3 ${compact ? '' : 'pt-4 border-t border-slate-100'}`}>
        <p className={`${compact ? 'text-sm' : 'text-xl'} font-bold`} style={{ color: NAVY }}>
          {p.priceDisplay}
          {p.priceDrop && <span className="block text-xs font-medium text-slate-400 line-through">{p.priceDrop.wasDisplay}</span>}
        </p>
        {!compact && (
          <span className="flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold text-white bg-[#193C06] whitespace-nowrap">
            View Details
            <ArrowRight size={16} />
          </span>
        )}
      </div>
    </div>
  </Link>
)

export default PropertyCard
