import React from 'react'
import { Link } from 'react-router-dom'
import { Home, Search, Building2, MapPinned, Calculator, ArrowRight } from 'lucide-react'

const NAVY = '#193C06'
const BLUE = '#1E88E5'

const QUICK_LINKS = [
  { icon: Building2, label: 'Browse properties', description: 'Homes, plots, commercial and industrial', to: '/filter?type=buy' },
  { icon: Calculator, label: 'Property tools', description: 'EMI, stamp duty, rent vs buy', to: '/insight' },
  { icon: MapPinned, label: 'Help and contact', description: 'Answers to common questions', to: '/help' },
]

const NotFound = () => (
  <div className="w-full min-h-screen bg-slate-50 pt-20 flex items-center">
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16 text-center">
      <span className="text-xs font-bold tracking-wider uppercase" style={{ color: BLUE }}>Error 404</span>
      <h1 className="text-6xl sm:text-8xl font-bold mt-2" style={{ color: NAVY }}>404</h1>
      <h2 className="text-2xl sm:text-3xl font-bold mt-3" style={{ color: NAVY }}>This page has moved out.</h2>
      <p className="text-slate-500 leading-relaxed mt-3 max-w-xl mx-auto">
        The page you are looking for does not exist, or the listing may have been sold, rented or removed.
      </p>

      <div className="flex flex-col sm:flex-row items-center justify-center gap-3 mt-8">
        <Link
          to="/"
          className="inline-flex items-center gap-2 px-6 py-3 rounded-lg text-white text-sm font-semibold bg-[#193C06] hover:bg-[#0f2604] transition-colors"
        >
          <Home size={15} />
          Go to Home
        </Link>
        <Link
          to="/filter"
          className="inline-flex items-center gap-2 px-6 py-3 rounded-lg text-white text-sm font-semibold transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg"
          style={{ backgroundColor: BLUE }}
        >
          <Search size={15} />
          Search Properties
        </Link>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-12 text-left">
        {QUICK_LINKS.map(({ icon: Icon, label, description, to }) => (
          <Link
            key={label}
            to={to}
            className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 hover:shadow-lg hover:-translate-y-1 transition-all duration-300 group"
          >
            <span className="w-10 h-10 rounded-lg flex items-center justify-center mb-3" style={{ backgroundColor: 'rgba(30,136,229,0.1)' }}>
              <Icon size={18} style={{ color: BLUE }} />
            </span>
            <p className="font-bold text-sm flex items-center gap-1.5" style={{ color: NAVY }}>
              {label}
              <ArrowRight size={13} className="group-hover:translate-x-1 transition-transform duration-200" />
            </p>
            <p className="text-xs text-slate-500 mt-1">{description}</p>
          </Link>
        ))}
      </div>
    </div>
  </div>
)

export default NotFound
