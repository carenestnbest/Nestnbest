import React, { useEffect, useState } from 'react'
import { Eye, MessageSquare, Phone, MessageCircle, CalendarDays, Heart } from 'lucide-react'
import api from '../lib/api'

const NAVY = '#193C06'
const BLUE = '#1E88E5'

const dayLabel = (date) => new Date(`${date}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })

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

const Tile = ({ icon: Icon, label, value }) => (
  <div className="rounded-xl border border-slate-100 bg-slate-50/60 px-3 py-3">
    <p className="flex items-center gap-1.5 text-xs text-slate-500"><Icon size={13} />{label}</p>
    <p className="text-xl font-bold mt-1 tabular-nums" style={{ color: NAVY }}>{value.toLocaleString('en-IN')}</p>
  </div>
)

// The last 30 days of one listing, shown to its owner.
const ListingStats = ({ propertyId }) => {
  const [stats, setStats] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let live = true
    setStats(null)
    setError('')
    api.get(`/properties/${propertyId}/stats`)
      .then((data) => live && setStats(data.stats))
      .catch(() => live && setError('The statistics could not be loaded. Please try again.'))
    return () => { live = false }
  }, [propertyId])

  if (error) return <p className="text-sm text-red-600">{error}</p>
  if (!stats) return <div className="h-40 rounded-2xl bg-slate-100 animate-pulse" aria-label="Loading statistics" />

  const { days, totals, period, countedSince } = stats
  const busy = days.filter((d) => d.views || d.contacts).reverse()
  // Daily counting is new: say so while the chart cannot yet show a full period
  const startedLate = !countedSince || countedSince > days[0].date

  return (
    <section className="rounded-2xl border border-slate-100 shadow-sm p-5" aria-label="Listing statistics">
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
        <h3 className="text-lg font-bold" style={{ color: NAVY }}>Last {period} days</h3>
        <p className="text-xs text-slate-500">All-time views: <b className="text-slate-700">{totals.allTimeViews.toLocaleString('en-IN')}</b></p>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mb-5">
        <Tile icon={Eye} label="Views" value={totals.views} />
        <Tile icon={MessageSquare} label="Buyers who contacted" value={totals.contacts} />
        <Tile icon={Phone} label="Saw your phone number" value={totals.phoneViews} />
        <Tile icon={MessageCircle} label="Opened WhatsApp" value={totals.whatsapp} />
        <Tile icon={CalendarDays} label="Visit requests" value={totals.visits} />
        <Tile icon={Heart} label="Saved by buyers now" value={totals.shortlisted} />
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <DayBars title="Views per day" days={days} field="views" color={NAVY} unit={['view', 'views']} />
        <DayBars title="New buyers per day" days={days} field="contacts" color={BLUE} unit={['buyer', 'buyers']} />
      </div>

      {startedLate && (
        <p className="mt-4 text-xs text-slate-500">
          Day-by-day counting {countedSince ? `started on ${dayLabel(countedSince)}` : 'starts with the next view'}. Views before that are included only in the all-time number.
        </p>
      )}

      {busy.length > 0 && (
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer font-semibold text-slate-600 hover:text-slate-800">Show as a list</summary>
          <table className="mt-2 w-full max-w-sm text-left">
            <thead>
              <tr className="text-xs text-slate-400"><th className="py-1 font-medium">Day</th><th className="py-1 font-medium text-right">Views</th><th className="py-1 font-medium text-right">New buyers</th></tr>
            </thead>
            <tbody>
              {busy.map((d) => (
                <tr key={d.date} className="border-t border-slate-100 text-slate-700">
                  <td className="py-1">{dayLabel(d.date)}</td>
                  <td className="py-1 text-right tabular-nums">{d.views}</td>
                  <td className="py-1 text-right tabular-nums">{d.contacts}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </section>
  )
}

export default ListingStats
