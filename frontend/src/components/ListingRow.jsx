import React, { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import api from '../lib/api'
import HomeRow from './HomeRow'
import PropertyCard from './PropertyCard'

// A home page section filled from a search, e.g. search="type=rent". It stays hidden while there
// are no matching listings, unless "always" is set.
const ListingRow = ({ title, description, search = '', viewAllText = 'View All', always = false }) => {
  const [listings, setListings] = useState(null)

  useEffect(() => {
    let cancelled = false
    api
      .get(`/properties?${search}`)
      .then((data) => { if (!cancelled) setListings(data.properties) })
      .catch(() => { if (!cancelled) setListings([]) })
    return () => { cancelled = true }
  }, [search])

  if (!listings) {
    return always ? (
      <HomeRow title={title} description={description}>
        {[1, 2, 3].map((n) => <div key={n} className="h-[26rem] rounded-2xl bg-slate-100 animate-pulse" />)}
      </HomeRow>
    ) : null
  }
  if (listings.length === 0) {
    return always ? (
      <section className="w-full py-16 px-4 text-center bg-slate-50">
        <h2 className="text-2xl sm:text-3xl font-bold text-slate-800 mb-2">New properties are on their way</h2>
        <p className="text-slate-500 mb-6">Own a property in Noida or Greater Noida? List it for free.</p>
        <Link to="/post-property" className="inline-block px-6 py-3 rounded-xl font-semibold text-white bg-[#193C06]">Post your property</Link>
      </section>
    ) : null
  }
  return (
    <HomeRow title={title} description={description} viewAll={`/filter?${search}`} viewAllText={viewAllText}>
      {listings.map((p) => <PropertyCard key={p.id} property={p} />)}
    </HomeRow>
  )
}

export default ListingRow
