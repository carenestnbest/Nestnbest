import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Briefcase, MapPin, Clock, ChevronDown, Mail } from 'lucide-react'
import { COMPANY } from '../data/company'

const NAVY = '#193C06'
const BLUE = '#1E88E5'

// Careers. Only jobs that are really open are listed: they come from src/data/company.js (openRoles).
// With none listed, the page says so and invites people to write in. It makes no claims about team
// size, offices or benefits; add those here only once they are real.
const Careers = () => {
  const [open, setOpen] = useState(null)
  const roles = COMPANY.openRoles

  return (
    <div className="w-full bg-white pt-20">
      <div className="w-full" style={{ background: `linear-gradient(120deg, ${NAVY}, #2b5a12)` }}>
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20">
          <div className="flex items-center gap-2 text-sm text-white/70 mb-4">
            <Link to="/" className="hover:text-white">Home</Link>
            <span>›</span>
            <span className="text-white font-medium">Careers</span>
          </div>
          <h1 className="text-3xl sm:text-5xl font-bold text-white max-w-2xl leading-tight">Work with Nestnbest</h1>
          <p className="text-white/85 text-base sm:text-lg mt-4 max-w-2xl leading-relaxed">
            We are building a property marketplace for Noida and Greater Noida where listings are checked before they go live and buyers talk to listers directly.
          </p>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
        <h2 className="text-2xl sm:text-3xl font-bold mb-6" style={{ color: NAVY }}>Open roles</h2>

        {roles.length === 0 ? (
          <div className="rounded-2xl border border-slate-100 shadow-sm bg-slate-50 p-6 sm:p-8">
            <span className="w-12 h-12 rounded-xl flex items-center justify-center mb-4" style={{ backgroundColor: 'rgba(25,60,6,0.08)' }}>
              <Briefcase size={22} style={{ color: NAVY }} />
            </span>
            <h3 className="font-bold text-lg" style={{ color: NAVY }}>No open roles right now</h3>
            <p className="text-slate-600 mt-2 leading-relaxed max-w-2xl">
              We do not have a job listed at the moment. If you would like to work with us in sales, operations, customer support or technology, tell us about yourself and we will write back when something fits.
            </p>
            <Link
              to={`/contact?job=${encodeURIComponent('General application')}`}
              className="inline-flex items-center gap-2 mt-5 px-5 py-2.5 rounded-full text-white font-semibold transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lg"
              style={{ backgroundColor: BLUE }}
            >
              <Mail size={16} />
              Write to us
            </Link>
          </div>
        ) : (
          <ul className="space-y-4">
            {roles.map((role) => {
              const isOpen = open === role.title
              return (
                <li key={role.title} className="rounded-2xl border border-slate-100 shadow-sm bg-white">
                  <button type="button" onClick={() => setOpen(isOpen ? null : role.title)} aria-expanded={isOpen} className="w-full flex items-center justify-between gap-4 p-5 sm:p-6 text-left">
                    <div className="min-w-0">
                      <h3 className="font-bold text-lg break-words" style={{ color: NAVY }}>{role.title}</h3>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-500 mt-1">
                        {role.location && <span className="inline-flex items-center gap-1.5"><MapPin size={14} />{role.location}</span>}
                        {role.type && <span className="inline-flex items-center gap-1.5"><Clock size={14} />{role.type}</span>}
                      </div>
                    </div>
                    <ChevronDown size={20} className={`shrink-0 text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                  </button>
                  {isOpen && (
                    <div className="px-5 sm:px-6 pb-6">
                      {role.description && <p className="text-slate-600 leading-relaxed whitespace-pre-line break-words">{role.description}</p>}
                      <Link
                        to={`/contact?job=${encodeURIComponent(role.title)}`}
                        className="inline-flex items-center gap-2 mt-4 px-5 py-2.5 rounded-full text-white font-semibold transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lg"
                        style={{ backgroundColor: BLUE }}
                      >
                        Apply Now
                        <ArrowRight size={16} />
                      </Link>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}

export default Careers
