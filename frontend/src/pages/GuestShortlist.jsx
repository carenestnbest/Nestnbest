import React, { useContext, useEffect, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { Heart } from 'lucide-react'
import api from '../lib/api'
import PropertyCard from '../components/PropertyCard'
import { useAuth } from '../context/AuthContext'
import { AppContext } from '../context/AppContext'
import { useShortlist } from '../context/ShortlistContext'

const NAVY = '#193C06'

// /saved: the properties a visitor saved on this device before signing in.
// A signed-in person is sent to the shortlist in their account instead.
const GuestShortlist = () => {
  const { user, loading } = useAuth()
  const { openSignup } = useContext(AppContext)
  const { ids } = useShortlist()
  const [properties, setProperties] = useState(undefined)
  const key = [...ids].join(',')

  useEffect(() => {
    if (user) return undefined
    if (!key) { setProperties([]); return undefined }
    let live = true
    api.get(`/properties/saved?ids=${key}`)
      .then((res) => live && setProperties(res.properties))
      .catch(() => live && setProperties([]))
    return () => { live = false }
  }, [key, user])

  if (user) return <Navigate to="/account" replace />
  const shown = (properties || []).filter((p) => ids.has(p.id))
  const gone = properties ? ids.size - shown.length : 0

  return (
    <div className="min-h-screen bg-slate-50 pt-24 sm:pt-28 pb-16">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="mb-6">
          <p className="inline-flex items-center gap-2 text-sm font-semibold text-slate-500"><Heart size={16} className="text-rose-500" />Saved on this device</p>
          <h1 className="text-2xl sm:text-3xl font-bold mt-1" style={{ color: NAVY }}>Saved properties</h1>
        </div>

        {loading || properties === undefined ? (
          <div className="h-40 rounded-2xl bg-slate-100 animate-pulse" aria-label="Loading" />
        ) : ids.size === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-10 text-center max-w-xl mx-auto">
            <h2 className="text-lg font-bold mb-2" style={{ color: NAVY }}>Nothing saved yet</h2>
            <p className="text-slate-500 mb-6">Tap the heart on any property to keep it here.</p>
            <Link to="/filter" className="inline-block px-6 py-3 rounded-xl text-white text-sm font-semibold" style={{ backgroundColor: NAVY }}>Search properties</Link>
          </div>
        ) : (
          <>
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 mb-6 flex flex-wrap items-center gap-4">
              <p className="text-sm text-slate-600 flex-1 min-w-[14rem]">
                These are kept only in this browser. Sign in and they move to your account, so you can open them on any phone or computer, add notes and share the list with family.
              </p>
              <button type="button" onClick={() => openSignup('login')} className="px-5 py-2.5 rounded-xl text-white text-sm font-semibold" style={{ backgroundColor: NAVY }}>Sign in to keep them</button>
            </div>
            {gone > 0 && (
              <p className="text-sm text-slate-500 mb-4">{gone} saved {gone === 1 ? 'property is' : 'properties are'} no longer on the site.</p>
            )}
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {shown.map((p) => <PropertyCard key={p.id} property={p} />)}
            </div>
          </>
        )}
      </div>
    </div>
  )
}

export default GuestShortlist
