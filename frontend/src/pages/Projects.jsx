import React, { useState, useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Search, Building2, AlertCircle, ChevronLeft, ChevronRight } from 'lucide-react'
import api from '../lib/api'
import { useLocations } from '../lib/locations'
import ProjectCard from '../components/ProjectCard'

const NAVY = '#193C06'
const STAGES = ['New Launch', 'Under Construction', 'Ready to Move']

// All live builder projects: /projects?city=Noida&stage=New Launch&q=green
const Projects = () => {
  const { popularCities } = useLocations()
  const [params, setParams] = useSearchParams()
  const address = params.toString()
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [text, setText] = useState(params.get('q') || '')

  const setValue = (name, value) => {
    const next = new URLSearchParams(params)
    if (value) next.set(name, value)
    else next.delete(name)
    next.delete('page')
    setParams(next)
  }

  useEffect(() => {
    let cancelled = false
    api
      .get(`/projects?${address}`)
      .then((res) => { if (!cancelled) { setResult(res); setError('') } })
      .catch((err) => { if (!cancelled) setError(err.message) })
    return () => { cancelled = true }
  }, [address])

  // Search shortly after typing stops
  const current = params.get('q') || ''
  useEffect(() => {
    if (text.trim() === current) return undefined
    const timer = setTimeout(() => setValue('q', text.trim()), 500)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text])

  const page = result?.page || 1
  const pages = result ? Math.max(1, Math.ceil(result.total / result.pageSize)) : 1
  const goTo = (n) => {
    const next = new URLSearchParams(params)
    if (n > 1) next.set('page', n)
    else next.delete('page')
    setParams(next)
    window.scrollTo(0, 0)
  }
  const stage = params.get('stage') || ''

  return (
    <div className="w-full min-h-screen bg-slate-50 pt-36 pb-16">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <h1 className="text-2xl sm:text-3xl font-bold" style={{ color: NAVY }}>New projects</h1>
        <p className="text-slate-500 mt-1 mb-6">Housing and commercial projects from builders, with the units they have listed</p>

        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 sm:p-5 mb-6 flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={text}
              onChange={(e) => setText(e.target.value)}
              aria-label="Search projects"
              placeholder="Project, builder or locality"
              className="w-full pl-11 pr-4 py-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#1E88E5]"
            />
          </div>
          <select value={params.get('city') || ''} onChange={(e) => setValue('city', e.target.value)} aria-label="City" className="px-4 py-3 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:border-[#1E88E5]">
            <option value="">All cities</option>
            {popularCities.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
          </select>
        </div>

        <div className="flex flex-wrap gap-2 mb-6">
          {['', ...STAGES].map((s) => (
            <button
              key={s || 'all'}
              onClick={() => setValue('stage', s)}
              aria-pressed={stage === s}
              className="px-4 py-2.5 rounded-xl text-sm font-semibold transition-all duration-200"
              style={{ backgroundColor: stage === s ? NAVY : '#fff', color: stage === s ? '#fff' : '#334155', border: `1px solid ${stage === s ? NAVY : '#E2E8F0'}` }}
            >
              {s || 'All'}
            </button>
          ))}
        </div>

        {error && (
          <div role="alert" className="flex items-start gap-2 px-5 py-4 mb-6 rounded-2xl border border-red-200 bg-red-50 text-red-700 text-sm font-medium">
            <AlertCircle size={16} className="flex-shrink-0 mt-0.5" />
            Could not load the projects: {error}
          </div>
        )}
        {!result && !error && (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">{[0, 1, 2].map((i) => <div key={i} className="h-96 rounded-2xl bg-slate-100 animate-pulse" />)}</div>
        )}

        {result && result.projects.length > 0 && (
          <>
            <p className="text-sm text-slate-600 mb-4" aria-live="polite">{result.total} {result.total === 1 ? 'project' : 'projects'}</p>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {result.projects.map((p) => <ProjectCard key={p.id} project={p} />)}
            </div>
          </>
        )}
        {result && result.projects.length === 0 && (
          <div className="text-center py-16 bg-white rounded-2xl border border-slate-100 shadow-sm px-6">
            <Building2 size={56} className="mx-auto text-slate-300 mb-4" />
            <h2 className="text-xl font-semibold text-slate-600 mb-2">No projects found</h2>
            <p className="text-slate-400 max-w-md mx-auto">{address ? 'Try another city, stage or search word.' : 'Projects from builders will appear here soon.'}</p>
          </div>
        )}

        {pages > 1 && (
          <div className="flex items-center justify-between mt-8">
            <p className="text-sm text-slate-500">Page {page} of {pages}</p>
            <div className="flex gap-2">
              <button onClick={() => goTo(page - 1)} disabled={page <= 1} className="flex items-center gap-1 px-4 py-2.5 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-700 disabled:opacity-40"><ChevronLeft size={16} />Previous</button>
              <button onClick={() => goTo(page + 1)} disabled={page >= pages} className="flex items-center gap-1 px-4 py-2.5 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-700 disabled:opacity-40">Next<ChevronRight size={16} /></button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export default Projects
