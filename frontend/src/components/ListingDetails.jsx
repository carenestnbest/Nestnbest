import React, { useState } from 'react'
import { ImageOff } from 'lucide-react'
import { fileUrl } from '../lib/api'

// Everything the owner entered for one listing: photos, facts, address, amenities.
// Used by the admin review window and by View on the owner dashboard.
const NAVY = '#193C06'
const BLUE = '#1E88E5'

// "numberOfParking" -> "Number Of Parking"
const humanise = (key) => key.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase())

const showValue = (value) => {
  if (value === true) return 'Yes'
  if (value === false) return 'No'
  if (Array.isArray(value)) return value.join(', ')
  return String(value)
}

const Fact = ({ label, value }) =>
  value === null || value === undefined || value === '' ? null : (
    <div className="px-4 py-3 rounded-xl bg-slate-50 border border-slate-100">
      <p className="text-xs text-slate-400">{label}</p>
      <p className="text-sm font-semibold break-words" style={{ color: NAVY }}>{showValue(value)}</p>
    </div>
  )

const ListingDetails = ({ property: p }) => {
  const [activePhoto, setActivePhoto] = useState(0)
  const details = Object.entries(p.details || {}).filter(([, v]) => v !== '' && v !== null && v !== false)

  return (
    <>
      {/* Photos */}
      {p.images.length > 0 ? (
        <div>
          <div className="relative h-64 sm:h-80 rounded-2xl overflow-hidden bg-slate-100">
            <img src={fileUrl(p.images[activePhoto].url)} alt={p.title} className="w-full h-full object-contain" />
            <span className="absolute bottom-3 right-3 px-3 py-1.5 rounded-lg text-xs font-semibold bg-black/50 text-white capitalize">
              {p.images[activePhoto].category} · {activePhoto + 1} / {p.images.length}
            </span>
          </div>
          <div className="flex gap-2 mt-3 overflow-x-auto">
            {p.images.map((img, i) => (
              <button
                key={img.id}
                onClick={() => setActivePhoto(i)}
                className="w-20 h-16 rounded-lg overflow-hidden flex-shrink-0 border-2 transition-colors"
                style={{ borderColor: i === activePhoto ? BLUE : 'transparent' }}
              >
                <img src={fileUrl(img.thumbUrl || img.url)} alt="" className="w-full h-full object-cover" />
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-3 px-5 py-4 rounded-2xl border border-amber-200 bg-amber-50 text-amber-800 text-sm font-medium">
          <ImageOff size={18} className="flex-shrink-0" />
          This listing has no photos.
        </div>
      )}

      {/* Key facts */}
      <div>
        <h3 className="font-bold text-base mb-3" style={{ color: NAVY }}>Listing details</h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <Fact label="Price" value={`${p.priceDisplay}${p.priceNegotiable ? ' (negotiable)' : ''}`} />
          <Fact label="Listing for" value={p.listingFor === 'rent' ? 'Rent / Lease' : 'Sale'} />
          <Fact label="Type" value={`${p.category} · ${p.subType}`} />
          <Fact label="Super area" value={p.superArea ? `${p.superArea} ${p.areaUnit}` : null} />
          <Fact label="Built-up area" value={p.builtUpArea ? `${p.builtUpArea} ${p.areaUnit}` : null} />
          <Fact label="Bedrooms" value={p.bedrooms} />
          <Fact label="Bathrooms" value={p.bathrooms} />
          <Fact label="Furnishing" value={p.furnishing} />
          <Fact label="Facing" value={p.facing} />
          <Fact label="Floor" value={p.floorNumber ? `${p.floorNumber} of ${p.totalFloors || '—'}` : null} />
          <Fact label="Possession" value={p.possession} />
          <Fact label="Construction status" value={p.constructionStatus} />
          <Fact label="Ownership" value={p.ownershipType} />
          <Fact label="Posted by" value={p.postedBy} />
          <Fact label="Sale type" value={p.saleType} />
          <Fact label="RERA ID" value={p.reraId} />
          <Fact label="Security deposit" value={p.securityDeposit} />
        </div>
      </div>

      {/* Address */}
      <div>
        <h3 className="font-bold text-base mb-3" style={{ color: NAVY }}>Address</h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <Fact label="PIN code" value={p.pincode} />
          <Fact label="City" value={p.city} />
          <Fact label="Locality" value={p.locality} />
          <Fact label="District" value={p.district} />
          <Fact label="State" value={p.state} />
          <Fact label="Neighbourhood" value={p.neighbourhood} />
          <Fact label="Project" value={p.projectName} />
          <Fact label="Builder" value={p.builderName} />
          <Fact label="Society" value={p.societyName} />
          <Fact label="Tower / block" value={p.towerBlock} />
        </div>
        {!p.city && (
          <p className="text-xs text-amber-700 mt-2">No city was given for this listing.</p>
        )}
      </div>

      {p.description && (
        <div>
          <h3 className="font-bold text-base mb-2" style={{ color: NAVY }}>Description</h3>
          <p className="text-slate-600 leading-relaxed whitespace-pre-line">{p.description}</p>
        </div>
      )}

      {p.amenities.length > 0 && (
        <div>
          <h3 className="font-bold text-base mb-3" style={{ color: NAVY }}>Amenities</h3>
          <div className="flex flex-wrap gap-2">
            {p.amenities.map((a) => (
              <span key={a} className="px-3 py-1.5 rounded-full text-xs font-medium bg-slate-100 text-slate-700 capitalize">
                {a.replace(/_/g, ' ')}
              </span>
            ))}
          </div>
        </div>
      )}

      {details.length > 0 && (
        <div>
          <h3 className="font-bold text-base mb-3" style={{ color: NAVY }}>Other details</h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {details.map(([key, value]) => (
              <Fact key={key} label={humanise(key)} value={value} />
            ))}
          </div>
        </div>
      )}
    </>
  )
}

export default ListingDetails
