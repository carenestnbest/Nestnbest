import React, { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Search, ChevronDown, MessageSquare } from 'lucide-react'
import TOPICS from '../data/helpTopics.json'
import { fillHelp, useHelpLimits } from '../lib/helpText'

const NAVY = '#193C06'
const BLUE = '#1E88E5'

// Questions and answers live in src/data/helpTopics.json. Keep each answer true to what the website
// really does. The same file is given to search engines when the site is built (vite.config.js).

const Question = ({ item, open, onToggle, limits }) => (
  <div className="border-b border-slate-100 last:border-b-0">
    <button type="button" onClick={onToggle} aria-expanded={open} className="w-full flex items-start justify-between gap-4 py-4 text-left">
      <span className="font-semibold text-slate-800">{item.q}</span>
      <ChevronDown size={20} className={`flex-shrink-0 mt-0.5 text-slate-400 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
    </button>
    {open && <p className="pb-5 pr-8 text-slate-600 leading-relaxed">{fillHelp(item.a, limits)}</p>}
  </div>
)

const Help = () => {
  const [topic, setTopic] = useState('all')
  const [query, setQuery] = useState('')
  const [openKey, setOpenKey] = useState(null)
  const limits = useHelpLimits()

  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const shown = useMemo(
    () =>
      TOPICS.filter((t) => topic === 'all' || t.id === topic)
        .map((t) => ({
          ...t,
          items: t.items.filter((item) => {
            const text = `${item.q} ${fillHelp(item.a, limits)}`.toLowerCase()
            return words.every((w) => text.includes(w))
          }),
        }))
        .filter((t) => t.items.length > 0),
    [topic, query, limits], // eslint-disable-line react-hooks/exhaustive-deps
  )

  return (
    <div className="w-full bg-white pt-20">
      <div className="w-full" style={{ background: `linear-gradient(120deg, ${NAVY}, #2c5f12)` }}>
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-14 sm:py-16 text-center">
          <h1 className="text-3xl sm:text-4xl font-bold text-white">How can we help?</h1>
          <p className="text-white/85 mt-3">Answers to common questions about buying, renting and listing on Nestnbest.</p>
          <label className="mt-7 flex items-center gap-3 bg-white rounded-xl px-4 py-3.5 shadow-lg text-left">
            <Search size={18} className="text-slate-400 flex-shrink-0" />
            <span className="sr-only">Search the questions</span>
            <input
              type="search"
              value={query}
              onChange={(e) => { setQuery(e.target.value); setOpenKey(null) }}
              placeholder="Type a word, for example: photos, visit, password"
              className="flex-1 min-w-0 bg-transparent text-sm text-slate-800 placeholder-slate-400 focus:outline-none"
            />
          </label>
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10">
        <div className="flex flex-wrap gap-2 mb-8">
          {[{ id: 'all', label: 'All questions' }, ...TOPICS].map((t) => (
            <button
              key={t.id}
              onClick={() => { setTopic(t.id); setOpenKey(null) }}
              aria-pressed={topic === t.id}
              className="px-4 py-2.5 rounded-xl text-sm font-semibold transition-all duration-200"
              style={{ backgroundColor: topic === t.id ? NAVY : '#fff', color: topic === t.id ? '#fff' : '#334155', border: `1px solid ${topic === t.id ? NAVY : '#E2E8F0'}` }}
            >
              {t.label}
            </button>
          ))}
        </div>

        {shown.length === 0 ? (
          <div className="text-center py-12">
            <p className="font-semibold text-slate-700">No question matches "{query}".</p>
            <p className="text-sm text-slate-500 mt-1">Try a shorter word, or send us your question below.</p>
          </div>
        ) : (
          shown.map((t) => (
            <section key={t.id} className="mb-8">
              <h2 className="text-xl font-bold mb-2" style={{ color: NAVY }}>{t.label}</h2>
              <div className="bg-white rounded-2xl border border-slate-100 shadow-sm px-5">
                {t.items.map((item) => {
                  const key = `${t.id}:${item.q}`
                  return <Question limits={limits} key={key} item={item} open={openKey === key} onToggle={() => setOpenKey(openKey === key ? null : key)} />
                })}
              </div>
            </section>
          ))
        )}

        <div className="mt-10 rounded-2xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4" style={{ backgroundColor: 'rgba(25, 60, 6, 0.06)' }}>
          <div>
            <h2 className="text-lg font-bold" style={{ color: NAVY }}>Still have a question?</h2>
            <p className="text-sm text-slate-600 mt-1">Send us a message and our team will get back to you.</p>
          </div>
          <Link to="/contact" className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-white text-sm font-semibold hover:shadow-lg whitespace-nowrap" style={{ backgroundColor: BLUE }}>
            <MessageSquare size={16} /> Contact us
          </Link>
        </div>
      </div>
    </div>
  )
}

export default Help
