import React, { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ClipboardCheck, Printer, RotateCcw, Info } from 'lucide-react'
import CHECKLISTS from '../data/checklists.json'

const NAVY = '#193C06'
const KEY = 'nnb_checklist_ticks'
const readTicks = () => {
  try { return JSON.parse(window.localStorage.getItem(KEY) || '{}') || {} } catch { return {} }
}
const writeTicks = (ticks) => {
  try { window.localStorage.setItem(KEY, JSON.stringify(ticks)) } catch { /* private mode: ticks last for this visit only */ }
}

// The papers to ask for before paying, by kind of deal (S14). Ticks are kept in this browser only.
// The text lives in src/data/checklists.json.
const Checklist = () => {
  const [params, setParams] = useSearchParams()
  const current = CHECKLISTS.find((c) => c.id === params.get('for')) || CHECKLISTS[0]
  const [ticks, setTicks] = useState(readTicks)
  useEffect(() => writeTicks(ticks), [ticks])

  const idOf = (group, item) => `${current.id}/${group.title}/${item.name}`
  const all = current.groups.flatMap((g) => g.items.map((i) => idOf(g, i)))
  const done = all.filter((id) => ticks[id]).length
  const toggle = (id) => setTicks((t) => ({ ...t, [id]: !t[id] }))
  const clear = () => setTicks((t) => Object.fromEntries(Object.entries(t).filter(([id]) => !all.includes(id))))

  return (
    <div className="w-full bg-slate-50 pt-28 print:pt-0 print:bg-white pb-16">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm text-slate-500 mb-4 no-print">
          <Link to="/" className="hover:text-[#1E88E5]">Home</Link>
          <span>›</span>
          <span className="font-medium" style={{ color: NAVY }}>Document checklist</span>
        </nav>
        <div className="flex items-start gap-3">
          <span className="w-12 h-12 rounded-xl flex items-center justify-center shrink-0 no-print" style={{ backgroundColor: 'rgba(25,60,6,0.08)' }}><ClipboardCheck size={24} style={{ color: NAVY }} /></span>
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold" style={{ color: NAVY }}>Papers to check before you pay</h1>
            <p className="text-slate-600 mt-1">Ask the seller, builder or landlord for these, and tick each one as you see it. Written for Noida and Greater Noida.</p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 mt-6 no-print" role="tablist" aria-label="Kind of deal">
          {CHECKLISTS.map((c) => (
            <button key={c.id} type="button" role="tab" aria-selected={c.id === current.id} onClick={() => setParams(c.id === CHECKLISTS[0].id ? {} : { for: c.id }, { replace: true })}
              className={`px-4 py-2 rounded-full text-sm font-semibold border transition-colors ${c.id === current.id ? 'text-white border-transparent' : 'bg-white border-slate-200 text-slate-700 hover:border-[#1E88E5]'}`}
              style={c.id === current.id ? { backgroundColor: NAVY } : undefined}>
              {c.label}
            </button>
          ))}
        </div>

        <div className="mt-6 bg-white rounded-2xl border border-slate-100 shadow-sm p-5 sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-bold" style={{ color: NAVY }}>{current.label}</h2>
            <div className="flex items-center gap-2 no-print">
              <span className="text-sm font-semibold text-slate-600">{done} of {all.length} checked</span>
              {done > 0 && (
                <button type="button" onClick={clear} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"><RotateCcw size={12} /> Clear ticks</button>
              )}
              <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"><Printer size={12} /> Print</button>
            </div>
          </div>
          <p className="text-slate-600 mt-2 leading-relaxed">{current.intro}</p>
          <div className="h-2 rounded-full bg-slate-100 overflow-hidden mt-4 no-print" aria-hidden="true"><div className="h-full rounded-full bg-emerald-600 transition-all" style={{ width: `${all.length ? (done / all.length) * 100 : 0}%` }} /></div>

          {current.groups.map((group) => (
            <section key={group.title} className="mt-7">
              <h3 className="text-xs font-bold tracking-wider uppercase text-[#1E88E5]">{group.title}</h3>
              <ul className="mt-2 divide-y divide-slate-100">
                {group.items.map((item) => {
                  const id = idOf(group, item)
                  return (
                    <li key={id} className="py-3">
                      <label className="flex items-start gap-3 cursor-pointer">
                        <input type="checkbox" checked={Boolean(ticks[id])} onChange={() => toggle(id)} className="mt-1 w-5 h-5 shrink-0 accent-[#193C06]" />
                        <span className="min-w-0">
                          <span className={`block font-semibold break-words ${ticks[id] ? 'text-slate-400 line-through' : 'text-slate-800'}`}>{item.name}</span>
                          <span className="block text-sm text-slate-500 mt-0.5 leading-relaxed">{item.why}</span>
                        </span>
                      </label>
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
        </div>

        <div className="mt-5 flex items-start gap-3 px-5 py-4 rounded-2xl bg-amber-50 border border-amber-200 text-sm text-amber-900">
          <Info size={18} className="shrink-0 mt-0.5 text-amber-600" />
          <p>This is a general guide, not legal advice, and rules change. For a purchase, have a lawyer read the original papers before you pay any amount, and never pay a token or advance in cash. Nestnbest does not check these papers for you unless a listing carries the Verified badge, which covers ownership only.</p>
        </div>

        <div className="mt-5 flex flex-wrap gap-3 no-print">
          <Link to="/insight?tool=totalcost" className="px-4 py-2.5 rounded-lg border border-slate-200 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50">Work out the true total cost</Link>
          <Link to="/insight?tool=stamp" className="px-4 py-2.5 rounded-lg border border-slate-200 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50">Stamp duty calculator</Link>
          <Link to="/help" className="px-4 py-2.5 rounded-lg border border-slate-200 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50">Help and FAQ</Link>
        </div>
      </div>
    </div>
  )
}

export default Checklist
