import React, { useState, useEffect } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ChevronLeft, MapPin } from 'lucide-react'
import api from '../lib/api'
import ListingDetails from '../components/ListingDetails'

const NAVY = '#193C06'

// One listing from the database. The five designed detail pages take over from this page
// once they show real listings.
const Listing = () => {
  const { id } = useParams()
  const navigate = useNavigate()
  const [property, setProperty] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    api
      .get(`/properties/${encodeURIComponent(id)}`)
      .then((data) => { if (!cancelled) setProperty(data.property) })
      .catch((err) => { if (!cancelled) setError(err.status === 404 ? 'This property is no longer available.' : err.message) })
    return () => { cancelled = true }
  }, [id])

  return (
    <div className="w-full bg-slate-50 pt-32 min-h-screen">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <button onClick={() => navigate(-1)} className="flex items-center gap-1 text-sm font-medium text-slate-600 hover:text-[#1E88E5] mb-4 transition-colors">
          <ChevronLeft size={16} />
          Back to results
        </button>
        {error && (
          <div className="text-center py-16">
            <h1 className="text-2xl font-bold mb-4" style={{ color: NAVY }}>{error}</h1>
            <Link to="/filter" className="inline-block px-6 py-3 rounded-lg text-white font-semibold" style={{ backgroundColor: NAVY }}>Browse properties</Link>
          </div>
        )}
        {!property && !error && <div className="h-96 rounded-2xl bg-slate-200 animate-pulse" />}
        {property && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-8 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div>
                <h1 className="text-2xl sm:text-3xl font-bold" style={{ color: NAVY }}>{property.title}</h1>
                <p className="flex items-center gap-1.5 text-sm text-slate-600 mt-2"><MapPin size={14} />{property.location}</p>
              </div>
              <p className="text-2xl font-bold whitespace-nowrap" style={{ color: NAVY }}>{property.priceDisplay}</p>
            </div>
            <ListingDetails property={property} />
          </div>
        )}
      </div>
    </div>
  )
}

export default Listing
