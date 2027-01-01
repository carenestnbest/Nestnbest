import React from 'react'

const ZONES = {
  below: { label: 'Below similar listings', text: 'text-emerald-700', dot: 'bg-emerald-600', at: 16.5 },
  inline: { label: 'In line with similar listings', text: 'text-[#1E88E5]', dot: 'bg-[#1E88E5]', at: 50 },
  above: { label: 'Above similar listings', text: 'text-amber-700', dot: 'bg-amber-500', at: 83.5 },
}
const rupees = (n) => `₹${Math.round(n).toLocaleString('en-IN')}`

// The fair price meter (S4): where this listing's price per sq.ft sits against similar live listings
// on the site. It is shown only when there are enough listings to compare with.
const PriceMeter = ({ check, rent }) => {
  const zone = ZONES[check.position]
  // The marker moves inside its zone with the size of the difference, and never leaves the bar
  const marker = Math.max(3, Math.min(97, 50 + Math.max(-45, Math.min(45, check.percent * 1.5))))
  const away = Math.abs(check.percent)
  return (
    <div>
      <p className={`text-base font-bold ${zone.text}`}>
        {zone.label}
        {check.position !== 'inline' && away >= 1 && <span className="font-semibold"> · about {away}% {check.position === 'below' ? 'lower' : 'higher'}</span>}
      </p>
      <div className="relative mt-5 mb-2" role="img" aria-label={`${zone.label}. This listing is ${rupees(check.perSqft)} per square foot; similar listings are typically ${rupees(check.typicalPerSqft)}.`}>
        <div className="flex h-2.5 rounded-full overflow-hidden gap-0.5">
          <div className="flex-1 bg-emerald-200" />
          <div className="flex-1 bg-blue-200" />
          <div className="flex-1 bg-amber-200" />
        </div>
        <span className={`absolute -top-1.5 w-5 h-5 rounded-full border-[3px] border-white shadow ${zone.dot}`} style={{ left: `calc(${marker}% - 10px)` }} />
      </div>
      <div className="flex justify-between text-[11px] font-semibold text-slate-400">
        <span>Lower</span>
        <span>Typical</span>
        <span>Higher</span>
      </div>
      <dl className="grid grid-cols-2 gap-4 mt-4 text-sm">
        <div>
          <dt className="text-slate-500">This listing</dt>
          <dd className="font-bold text-slate-800">{rupees(check.perSqft)} per sq.ft{rent ? ' a month' : ''}</dd>
        </div>
        <div>
          <dt className="text-slate-500">Typical in {check.place}</dt>
          <dd className="font-bold text-slate-800">{rupees(check.typicalPerSqft)} per sq.ft{rent ? ' a month' : ''}</dd>
        </div>
      </dl>
      <p className="text-xs text-slate-400 mt-3">
        Compared with {check.sample} similar {rent ? 'rentals' : 'listings'} now on Nestnbest in {check.place}. It is a guide, not a valuation: floor, view, age and furnishing also change the price.
      </p>
    </div>
  )
}

export default PriceMeter
