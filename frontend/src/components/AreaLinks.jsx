import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { MapPin, ArrowRight } from 'lucide-react'
import api from '../lib/api'

const NAVY = '#193C06'

// Home page: the localities that have properties, grouped by city. Hidden while there are none.
const AreaLinks = () => {
  const [cities, setCities] = useState([])

  useEffect(() => {
    let live = true
    api.get('/areas').then((res) => live && setCities(res.cities.filter((c) => c.localities.length > 0))).catch(() => {})
    return () => { live = false }
  }, [])

  if (cities.length === 0) return null
  return (
    <section className="w-full py-12 px-4 sm:px-6 lg:px-8 bg-white">
      <div className="max-w-8xl mx-auto">
        <h2 className="text-2xl sm:text-3xl font-bold text-slate-800 mb-1">Browse by area</h2>
        <p className="text-slate-500 mb-8">Areas with properties listed right now</p>
        <div className="grid gap-8 lg:grid-cols-2">
          {cities.map((city) => (
            <div key={city.name}>
              <Link to={city.path} className="inline-flex items-center gap-2 text-lg font-bold mb-3 hover:gap-3 transition-all" style={{ color: NAVY }}>
                <MapPin size={18} /> {city.name} <ArrowRight size={16} />
              </Link>
              <div className="flex flex-wrap gap-2">
                {city.localities.map((l) => (
                  <Link key={l.path} to={l.path} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:border-[#193C06] hover:text-[#193C06] transition-colors">
                    {l.name}
                    <span className="px-2 py-0.5 rounded-full bg-slate-100 text-xs font-semibold text-slate-600 tabular-nums">{l.count}</span>
                  </Link>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

export default AreaLinks
