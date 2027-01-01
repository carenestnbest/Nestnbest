import React from 'react'
import { TrendingUp, TrendingDown, Minus } from 'lucide-react'

const NAVY = '#193C06'
const rupees = (n) => `₹${Math.round(n).toLocaleString('en-IN')}`
// 24000 -> "₹24,000"; 125000 -> "₹1.25 Lakh"
const rent = (n) => (n >= 100000 ? `₹${(n / 100000).toFixed(2).replace(/\.?0+$/, '')} Lakh` : rupees(n))
const monthName = (key, long) => new Date(`${key}-01T00:00:00`).toLocaleDateString('en-IN', long ? { month: 'long', year: 'numeric' } : { month: 'short' })
const homes = (n) => `${n} ${n === 1 ? 'home' : 'homes'}`

// On a city or locality page: what homes are asking there, from the live listings on this site
const AreaPrices = ({ prices, place }) => {
  if (!prices) return null
  const { sale, months, change, rent: rents } = prices
  const top = Math.max(1, ...months.map((m) => m.perSqft))
  const Trend = !change ? null : change.percent > 0 ? TrendingUp : change.percent < 0 ? TrendingDown : Minus
  return (
    <section className="mb-12" aria-labelledby="area-prices-title">
      <h2 id="area-prices-title" className="text-2xl font-bold" style={{ color: NAVY }}>Prices in {place}</h2>
      <p className="text-slate-500 mt-1 mb-4">The middle asking price of the homes listed on Nestnbest right now. Half ask more, half ask less.</p>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {sale && (
          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
            <p className="text-sm text-slate-500">Homes for sale</p>
            <p className="text-2xl font-bold mt-1 tabular-nums" style={{ color: NAVY }}>{rupees(sale.perSqft)} <span className="text-sm font-medium text-slate-500">per sq.ft</span></p>
            <p className="text-xs text-slate-400 mt-1">From {homes(sale.sample)} for sale</p>
          </div>
        )}
        {rents.map((r) => (
          <div key={r.bedrooms} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
            <p className="text-sm text-slate-500">{r.bedrooms} BHK for rent</p>
            <p className="text-2xl font-bold mt-1 tabular-nums" style={{ color: NAVY }}>{rent(r.rent)} <span className="text-sm font-medium text-slate-500">a month</span></p>
            <p className="text-xs text-slate-400 mt-1">From {homes(r.sample)} for rent</p>
          </div>
        ))}
      </div>

      {months.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 sm:p-6 mt-4 max-w-2xl">
          <h3 className="font-bold" style={{ color: NAVY }}>Asking price per sq.ft, by the month homes were listed</h3>
          {change && (
            <p className="flex items-center gap-2 text-sm text-slate-700 mt-1">
              <Trend size={16} className="text-slate-500" />
              {change.percent === 0
                ? `No change between ${monthName(change.from, true)} and ${monthName(change.to, true)}`
                : `${change.percent > 0 ? 'Up' : 'Down'} ${Math.abs(change.percent)}% between ${monthName(change.from, true)} and ${monthName(change.to, true)}`}
            </p>
          )}
          <div className="flex items-end gap-3 sm:gap-5 mt-5 h-44" role="img" aria-label={`Asking price per sq.ft by month: ${months.map((m) => `${monthName(m.month, true)} ${rupees(m.perSqft)}`).join(', ')}`}>
            {months.map((m) => (
              <div key={m.month} className="flex-1 min-w-0 max-w-[5.5rem] h-full flex flex-col justify-end items-center" title={`${monthName(m.month, true)}: ${rupees(m.perSqft)} per sq.ft, from ${homes(m.sample)}`}>
                <span className="text-xs font-semibold text-slate-700 tabular-nums mb-1">{rupees(m.perSqft)}</span>
                <div className="w-full max-w-[3rem] rounded-t" style={{ height: `${Math.max(4, (m.perSqft / top) * 100)}%`, backgroundColor: NAVY }} />
                <span className="text-xs text-slate-500 mt-1.5">{monthName(m.month)}</span>
              </div>
            ))}
          </div>
          <p className="text-xs text-slate-400 mt-4">A month is shown when at least {prices.minSample} homes were listed in it. These are asking prices on this site, not registered sale prices.</p>
        </div>
      )}
    </section>
  )
}

export default AreaPrices
