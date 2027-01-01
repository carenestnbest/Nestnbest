import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../lib/api'

const NAVY = '#193C06'
const BLUE = '#1E88E5'
const PERIODS = [[7, 'Last 7 days'], [30, 'Last 30 days'], [90, 'Last 90 days']]
const TYPE_NAMES = { buy: 'Buy', rent: 'Rent', pg: 'PG', commercial: 'Commercial', industrial: 'Industrial', land: 'Plots and land' }
const STEPS = [
  ['searches', 'Searches', 'Times someone searched on the search page'],
  ['views', 'Listing views', 'Times a listing page was opened'],
  ['contacts', 'Contacts', 'Buyers who enquired, or opened a phone number or WhatsApp'],
  ['visits', 'Visit requests', 'Site visits asked for'],
]
const number = (n) => n.toLocaleString('en-IN')
const what = (row) => [TYPE_NAMES[row.type], row.bedrooms && `${row.bedrooms.split(',').join(', ')} BHK`].filter(Boolean).join(' · ') || 'Any'
const where = (row) => [row.locality, row.city].filter(Boolean).join(', ') || 'Anywhere'
// Opens the same search on the website
const searchLink = (row) => {
  const params = new URLSearchParams()
  for (const key of ['type', 'city', 'locality', 'bedrooms']) if (row[key]) params.set(key, row[key])
  return `/filter?${params}`
}

const Searches = ({ rows, empty }) => (rows.length === 0 ? (
  <p className="text-sm text-slate-500">{empty}</p>
) : (
  <div className="overflow-x-auto">
    <table className="w-full text-sm text-left">
      <thead>
        <tr className="text-xs text-slate-400">
          <th className="py-2 pr-3 font-medium">Where</th>
          <th className="py-2 pr-3 font-medium">Looking for</th>
          <th className="py-2 pr-3 font-medium text-right">Searches</th>
          <th className="py-2 pr-3 font-medium text-right whitespace-nowrap">Listings found</th>
          <th className="py-2 font-medium text-right whitespace-nowrap">Found nothing</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row, i) => (
          <tr key={i} className="border-t border-slate-100 text-slate-700">
            <td className="py-2 pr-3"><Link to={searchLink(row)} className="font-medium hover:underline" style={{ color: BLUE }}>{where(row)}</Link></td>
            <td className="py-2 pr-3 whitespace-nowrap">{what(row)}</td>
            <td className="py-2 pr-3 text-right tabular-nums">{number(row.searches)}</td>
            <td className="py-2 pr-3 text-right tabular-nums">{row.avgResults === 0 ? 'none' : `about ${number(row.avgResults)}`}</td>
            <td className="py-2 text-right tabular-nums">{row.noResults > 0 ? `${number(row.noResults)} times` : 'never'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
))

// Admin → Search report: the path from search to visit, and what people search for
const SearchReport = () => {
  const [days, setDays] = useState(30)
  const [data, setData] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let live = true
    setError('')
    api.get(`/admin/reports/search?days=${days}`).then((res) => live && setData(res)).catch((err) => live && setError(err.message))
    return () => { live = false }
  }, [days])

  const most = data ? Math.max(1, ...STEPS.map(([key]) => data.funnel[key])) : 1
  return (
    <>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold" style={{ color: NAVY }}>Search report</h1>
          <p className="text-slate-500 mt-1">What people look for, how far they go, and where the site needs more listings.</p>
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Period">
          {PERIODS.map(([value, label]) => (
            <button key={value} type="button" onClick={() => setDays(value)} aria-pressed={days === value}
              className={`px-3.5 py-2 rounded-xl text-sm font-semibold border ${days === value ? 'text-white border-transparent' : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'}`}
              style={days === value ? { backgroundColor: NAVY } : undefined}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {error && <p className="text-sm text-red-600 mb-4">Could not load the report: {error}</p>}
      {!data ? (
        !error && <div className="h-48 rounded-2xl bg-slate-100 animate-pulse" aria-label="Loading the report" />
      ) : (
        <div className="space-y-6 max-w-5xl">
          <section className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 sm:p-6">
            <h2 className="text-lg font-bold" style={{ color: NAVY }}>From search to visit</h2>
            <p className="text-sm text-slate-500 mt-0.5 mb-5">Each line is compared with the line above it.</p>
            <ol className="space-y-4">
              {STEPS.map(([key, label, meaning], i) => {
                const count = data.funnel[key]
                const above = i > 0 ? data.funnel[STEPS[i - 1][0]] : 0
                return (
                  <li key={key}>
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                      <p className="text-sm font-semibold text-slate-700">{label}</p>
                      <p className="text-sm text-slate-500">
                        <span className="text-base font-bold text-slate-800 tabular-nums">{number(count)}</span>
                        {i > 0 && above > 0 && count <= above && <span className="ml-2 tabular-nums">{Math.round((count / above) * 100)}% of {STEPS[i - 1][1].toLowerCase()}</span>}
                      </p>
                    </div>
                    <div className="mt-1.5 h-3 rounded-full bg-slate-100" title={`${label}: ${number(count)}`}>
                      <div className="h-3 rounded-full" style={{ width: `${count > 0 ? Math.max(1.5, (count / most) * 100) : 0}%`, backgroundColor: NAVY }} />
                    </div>
                    <p className="text-xs text-slate-400 mt-1">{meaning}</p>
                  </li>
                )
              })}
            </ol>
            <p className="text-xs text-slate-400 mt-5">
              Listing views also count people who came straight from Google or a shared link, so views can be more than searches.
              {data.searchesCountedSince && ` Searches are counted only since ${new Date(data.searchesCountedSince).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}.`}
            </p>
          </section>

          <section className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 sm:p-6">
            <h2 className="text-lg font-bold" style={{ color: NAVY }}>Where the site needs more listings</h2>
            <p className="text-sm text-slate-500 mt-0.5 mb-4">Searched at least twice, and fewer than three listings came back on average. These are the places and kinds to look for.</p>
            <Searches rows={data.gaps} empty="No gaps in this period: every repeated search found at least three listings." />
          </section>

          <section className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 sm:p-6">
            <h2 className="text-lg font-bold" style={{ color: NAVY }}>Most searched places</h2>
            <p className="text-sm text-slate-500 mt-0.5 mb-4">The top 15 in this period.</p>
            <Searches rows={data.top} empty="No searches with a city or locality in this period yet." />
          </section>

          <section className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 sm:p-6">
            <h2 className="text-lg font-bold" style={{ color: NAVY }}>Words typed in the search box</h2>
            <p className="text-sm text-slate-500 mt-0.5 mb-4">The top 15 in this period.</p>
            {data.words.length === 0 ? <p className="text-sm text-slate-500">Nobody typed in the search box in this period.</p> : (
              <div className="overflow-x-auto">
                <table className="w-full max-w-xl text-sm text-left">
                  <thead>
                    <tr className="text-xs text-slate-400">
                      <th className="py-2 pr-3 font-medium">Words</th>
                      <th className="py-2 pr-3 font-medium text-right">Searches</th>
                      <th className="py-2 font-medium text-right whitespace-nowrap">Listings found</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.words.map((row) => (
                      <tr key={row.words} className="border-t border-slate-100 text-slate-700">
                        <td className="py-2 pr-3 break-words">{row.words}</td>
                        <td className="py-2 pr-3 text-right tabular-nums">{number(row.searches)}</td>
                        <td className="py-2 text-right tabular-nums">{row.avgResults === 0 ? 'none' : `about ${number(row.avgResults)}`}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </>
  )
}

export default SearchReport
