import React, { useEffect, useState } from 'react'
import api from '../lib/api'
import DayBars, { dayLabel } from './DayBars'

const NAVY = '#193C06'
const BLUE = '#1E88E5'
const PURPLE = '#7C3AED'

// Three small charts, one measure each, so every one keeps its own scale
const CHARTS = [
  { field: 'users', title: 'New users', color: BLUE, unit: ['user', 'users'] },
  { field: 'listings', title: 'New listings', color: NAVY, unit: ['listing', 'listings'] },
  { field: 'leads', title: 'New buyer leads', color: PURPLE, unit: ['lead', 'leads'] },
]

// Admin → Overview: how the site grew over the last 30 days.
const AdminTrends = () => {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let live = true
    api.get('/admin/stats/daily').then((res) => live && setData(res)).catch((err) => live && setError(err.message))
    return () => { live = false }
  }, [])

  if (error) return <p className="text-sm text-red-600">Could not load the charts: {error}</p>
  if (!data) return <div className="h-48 rounded-2xl bg-slate-100 animate-pulse" aria-label="Loading charts" />

  const busy = data.days.filter((d) => d.users || d.listings || d.leads).reverse()
  return (
    <section className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 sm:p-6" aria-label="Last 30 days">
      <div className="grid gap-8 md:grid-cols-3">
        {CHARTS.map((c) => (
          <div key={c.field}>
            <p className="text-3xl font-bold tabular-nums" style={{ color: NAVY }}>{data.totals[c.field].toLocaleString('en-IN')}</p>
            <DayBars title={c.title} days={data.days} field={c.field} color={c.color} unit={c.unit} />
          </div>
        ))}
      </div>
      {busy.length > 0 ? (
        <details className="mt-5 text-sm">
          <summary className="cursor-pointer font-semibold text-slate-600 hover:text-slate-800">Show as a list</summary>
          <div className="overflow-x-auto">
            <table className="mt-2 w-full max-w-md text-left">
              <thead>
                <tr className="text-xs text-slate-400">
                  <th className="py-1 font-medium">Day</th>
                  {CHARTS.map((c) => <th key={c.field} className="py-1 font-medium text-right">{c.title}</th>)}
                </tr>
              </thead>
              <tbody>
                {busy.map((d) => (
                  <tr key={d.date} className="border-t border-slate-100 text-slate-700">
                    <td className="py-1 whitespace-nowrap">{dayLabel(d.date)}</td>
                    {CHARTS.map((c) => <td key={c.field} className="py-1 text-right tabular-nums">{d[c.field]}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      ) : (
        <p className="mt-5 text-sm text-slate-500">Nothing happened in the last 30 days.</p>
      )}
    </section>
  )
}

export default AdminTrends
