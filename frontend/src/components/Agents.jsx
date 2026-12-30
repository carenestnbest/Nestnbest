import React, { useState, useEffect } from 'react'
import { RatingLine } from './Stars'
import { Link } from 'react-router-dom'
import { MapPin, Building2, Calendar } from 'lucide-react'
import api from '../lib/api'
import HomeRow from './HomeRow'

const CATEGORY_LABELS = { residential: 'Residential', commercial: 'Commercial', land: 'Land / Plots', industrial: 'Industrial', pg: 'PG / Co-living' }

// Builders and consultants who have live listings. Hidden while there are none.
const Agents = () => {
  const [experts, setExperts] = useState([])

  useEffect(() => {
    let cancelled = false
    api.get('/properties/experts').then((data) => { if (!cancelled) setExperts(data.experts) }).catch(() => {})
    return () => { cancelled = true }
  }, [])

  if (experts.length === 0) return null
  return (
    <HomeRow title="Property Experts" description="Builders and consultants with properties on Nestnbest">
      {experts.map((e, i) => (
        <Link key={e.id || i} to={`/lister/${e.id}`} className="block h-full bg-white rounded-2xl border border-slate-100 shadow-lg p-6 hover:shadow-xl hover:border-slate-200 transition-all">
          <div className="flex items-center gap-4 mb-5">
            <span className="w-14 h-14 rounded-full flex items-center justify-center text-lg font-bold text-white flex-shrink-0 bg-[#193C06]">
              {e.name.split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase()}
            </span>
            <div className="min-w-0">
              <h3 className="text-xl font-bold text-slate-800 truncate">{e.name}</h3>
              <p className="text-sm text-slate-500 truncate"><span className="capitalize">{e.role}</span>{e.companyName ? ` · ${e.companyName}` : ''}</p>
            </div>
          </div>
          <div className="space-y-2.5 text-sm text-slate-600 pb-5 mb-5 border-b border-slate-100">
            {e.rating?.count > 0 && <p><RatingLine rating={e.rating} /></p>}
            <p className="flex items-center gap-2"><Building2 size={16} className="text-slate-400" />{e.listings} live {e.listings === 1 ? 'property' : 'properties'}</p>
            {e.cities.length > 0 && <p className="flex items-center gap-2"><MapPin size={16} className="text-slate-400" />{e.cities.join(', ')}</p>}
            <p className="flex items-center gap-2"><Calendar size={16} className="text-slate-400" />Member since {new Date(e.memberSince).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}</p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {e.categories.map((c) => (
              <span key={c} className="px-2 py-1 rounded-md bg-blue-50 text-blue-700 text-xs font-medium">{CATEGORY_LABELS[c]}</span>
            ))}
          </div>
        </Link>
      ))}
    </HomeRow>
  )
}

export default Agents
