import React from 'react'
import { TrendingDown, TrendingUp, Tag } from 'lucide-react'

const day = (iso) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })

// Every price this listing has been shown at, newest first (F3.12)
const PriceHistory = ({ history }) => (
  <ol className="divide-y divide-slate-100">
    {[...history].reverse().map((line, index) => {
      const lower = line.changePercent !== null && line.changePercent < 0
      const higher = line.changePercent !== null && line.changePercent > 0
      const Icon = lower ? TrendingDown : higher ? TrendingUp : Tag
      return (
        <li key={line.at} className="py-3 flex items-center gap-3">
          <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${lower ? 'bg-emerald-50 text-emerald-600' : higher ? 'bg-amber-50 text-amber-600' : 'bg-slate-100 text-slate-500'}`}><Icon size={16} /></span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-slate-800">
              {line.display}
              {index === 0 && <span className="ml-2 px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-xs font-semibold">Current price</span>}
            </p>
            <p className="text-xs text-slate-500">{line.changePercent === null ? 'First listed' : 'Changed'} on {day(line.at)}</p>
          </div>
          {line.changePercent !== null && line.changePercent !== 0 && (
            <span className={`shrink-0 text-xs font-semibold ${lower ? 'text-emerald-700' : 'text-amber-700'}`}>
              {Math.abs(line.changePercent)}% {lower ? 'lower' : 'higher'}
            </span>
          )}
        </li>
      )
    })}
  </ol>
)

export default PriceHistory
