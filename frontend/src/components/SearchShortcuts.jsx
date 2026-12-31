import React from 'react'
import { Link } from 'react-router-dom'
import { History, TrendingUp, X } from 'lucide-react'

const chip = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:border-[#1E88E5] hover:text-[#1E88E5] transition-colors max-w-full'

// Under the search box: the visitor's own last searches and the busiest localities, one click each (F2.11)
const SearchShortcuts = ({ recent, onClearRecent, popular, onPickPopular }) => {
  if (recent.length === 0 && popular.length === 0) return null
  return (
    <div className="mb-6 space-y-2.5">
      {recent.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 mr-1"><History size={14} /> Your recent searches</span>
          {recent.map((s) => (
            <Link key={s.query} to={`/filter?${s.query}`} className={chip} title={s.name}><span className="truncate">{s.name}</span></Link>
          ))}
          <button type="button" onClick={onClearRecent} className="inline-flex items-center gap-1 text-xs font-semibold text-slate-400 hover:text-red-600">
            <X size={12} /> Clear
          </button>
        </div>
      )}
      {popular.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 mr-1"><TrendingUp size={14} /> Popular localities</span>
          {popular.map((p) => (
            <button key={`${p.city}/${p.locality}`} type="button" onClick={() => onPickPopular(p)} className={chip}>
              <span className="truncate">{p.locality}, {p.city}</span>
              <span className="text-slate-400">{p.count}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export default SearchShortcuts
