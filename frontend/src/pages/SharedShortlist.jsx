import React, { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Heart } from 'lucide-react'
import api from '../lib/api'
import PropertyCard from '../components/PropertyCard'

const NAVY = '#193C06'

// /shortlist/<private link>: the properties someone saved and chose to share with family
const SharedShortlist = () => {
  const { token } = useParams()
  const [data, setData] = useState(undefined)
  const [error, setError] = useState('')

  useEffect(() => {
    let live = true
    setData(undefined)
    api.get(`/shortlists/${encodeURIComponent(token)}`)
      .then((res) => live && setData(res))
      .catch((err) => { if (live) { setData(null); setError(err.message) } })
    return () => { live = false }
  }, [token])

  return (
    <div className="min-h-screen bg-slate-50 pt-24 sm:pt-28 pb-16">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {data === undefined ? (
          <div className="h-40 rounded-2xl bg-slate-100 animate-pulse" aria-label="Loading" />
        ) : data === null ? (
          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-10 text-center max-w-xl mx-auto">
            <h1 className="text-xl font-bold mb-2" style={{ color: NAVY }}>This link does not work</h1>
            <p className="text-slate-500 mb-6">{error || 'Ask the person who sent it for a new one.'}</p>
            <Link to="/filter" className="inline-block px-6 py-3 rounded-xl text-white text-sm font-semibold" style={{ backgroundColor: NAVY }}>Search properties</Link>
          </div>
        ) : (
          <>
            <div className="mb-8">
              <p className="inline-flex items-center gap-2 text-sm font-semibold text-slate-500"><Heart size={16} className="text-rose-500" />Shared shortlist</p>
              <h1 className="text-2xl sm:text-3xl font-bold mt-1" style={{ color: NAVY }}>Properties {data.name} saved</h1>
              <p className="text-slate-500 mt-1">
                {data.properties.length > 0
                  ? `${data.properties.length} ${data.properties.length === 1 ? 'property' : 'properties'}. Open one to see photos, price and details.`
                  : `${data.name} has no saved properties on the site right now.`}
              </p>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {data.properties.map((p) => <PropertyCard key={p.id} property={p} />)}
            </div>
          </>
        )}
      </div>
    </div>
  )
}

export default SharedShortlist
