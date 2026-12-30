import React, { useState } from 'react'

export const dayLabel = (date) => new Date(`${date}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })

// One row of thin bars, one bar per day. Each chart has its own scale and its own colour,
// so views and contacts are never squeezed onto one axis.
const DayBars = ({ title, days, field, color, unit }) => {
  const [hover, setHover] = useState(null)
  const max = Math.max(1, ...days.map((d) => d[field]))
  const total = days.reduce((sum, d) => sum + d[field], 0)
  const shown = hover ?? null
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 mb-2">
        <p className="text-sm font-semibold text-slate-700">{title}</p>
        <p className="text-xs text-slate-500 tabular-nums" aria-live="polite">
          {shown ? `${dayLabel(shown.date)}: ${shown[field]} ${shown[field] === 1 ? unit[0] : unit[1]}` : `Highest in a day: ${total ? max : 0}`}
        </p>
      </div>
      <div
        className="flex items-end gap-[2px] h-24 border-b border-slate-200"
        role="img"
        aria-label={`${title}: ${total} in the last ${days.length} days`}
        onMouseLeave={() => setHover(null)}
      >
        {days.map((d) => (
          <div
            key={d.date}
            className="flex-1 h-full flex items-end cursor-default"
            onMouseEnter={() => setHover(d)}
            onClick={() => setHover(d)}
            title={`${dayLabel(d.date)}: ${d[field]}`}
          >
            <div
              className="w-full rounded-t-[3px] transition-opacity"
              style={{
                height: d[field] ? `${Math.max(6, (d[field] / max) * 100)}%` : '2px',
                backgroundColor: d[field] ? color : '#e2e8f0',
                opacity: hover && hover.date !== d.date ? 0.45 : 1,
              }}
            />
          </div>
        ))}
      </div>
      <div className="flex justify-between text-[11px] text-slate-400 mt-1">
        <span>{dayLabel(days[0].date)}</span>
        <span>{dayLabel(days[Math.floor(days.length / 2)].date)}</span>
        <span>Today</span>
      </div>
    </div>
  )
}

export default DayBars
