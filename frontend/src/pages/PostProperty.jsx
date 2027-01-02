import React, { useState, useMemo, useRef, useEffect } from 'react'
import { writeDescription } from '../lib/describe'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import api, { fileUrl } from '../lib/api'
import { useLocations } from '../lib/locations'
import {
  Home,
  Building2,
  MapPin,
  Factory,
  ArrowRight,
  Upload,
  X,
  Plus,
  CheckCircle2,
  AlertCircle,
  Bed,
  Bath,
  Maximize,
  Phone,
  Mail,
  User,
  Layers,
  ShieldCheck,
  Droplets,
  Zap,
  Car,
  Trees,
  Waves,
  Dumbbell,
  Users,
  Camera,
  ChevronRight,
  Wifi,
  Sparkles,
  ChevronLeft,
  ChevronDown,
  ChevronUp,
  Compass,
  Sofa,
  Clock,
  FileText,
  Landmark,
  IndianRupee,
  ClipboardList,
  Images,
  ListChecks,
  Contact,
  BadgeCheck,
  TrendingUp,
  Eye,
  ImageOff,
  Ruler,
  Route,
  Gauge,
  Warehouse,
  Truck,
  Tag,
  KeyRound,
  Trash,
  Search,
  PercentCircle,
  Calendar,
  Shield,
  PlusCircle,
} from 'lucide-react'

const NAVY = '#193C06'
const BLUE = '#1E88E5'

const LISTING_FOR_OPTIONS = [
  { id: 'sale', label: 'For Sale', icon: Tag, description: 'List this property for outright purchase' },
  { id: 'rent', label: 'For Rent / Lease', icon: KeyRound, description: 'List this property for rent or lease' },
]

const PROPERTY_TYPES = [
  { id: 'residential', label: 'Residential', icon: Home, description: 'Apartments, villas, plots' },
  { id: 'commercial', label: 'Commercial', icon: Building2, description: 'Office spaces, retail, warehouses' },
  { id: 'land', label: 'Land', icon: MapPin, description: 'Residential, commercial, agricultural land' },
  { id: 'industrial', label: 'Industrial', icon: Factory, description: 'Sheds, factories, industrial plots' },
  { id: 'pg', label: 'PG / Co-Living', icon: Users, description: 'PG, co-living spaces' },
]

const RESIDENTIAL_SUBTYPES = [
  'Flats / Apartments', 'Villas',  'Studio Apartments',
  'Builder Floors', 'Duplex Homes',  'Independent Houses','Penthouse', 'Residential Plots',  'Farm Houses'
]
const COMMERCIAL_SUBTYPES = [
  'Office Space', 'Commercial Shops', 'Showrooms', 'Retail Spaces', 'Commercial Buildings', 'Hospital',
  'Commercial Plots', 'Co-working Spaces', 'Food Court / Restaurant Space', 'Hotels & Resorts', 'Commercial Complexes'
]
const LAND_SUBTYPES = [
  'Residential Plots', 'Commercial Plots', 'Agricultural Land', 'Farm Land', 'Orchard',
  'Plantation', 'Dairy Farm', 'Poultry Farm', 'Fish Farm', 'Horticulture Land', 'Vineyard', 'Industrial Land'
]
const INDUSTRIAL_SUBTYPES = [
  'Industrial Plots', 'Factory / Manufacturing Units', 'Industrial Sheds', 'Warehouses', 'Logistics & Distribution Centers',
  'Cold Storage', 'Industrial Buildings', 'Godowns', 'Workshop Units', 'Industrial Land'
]
const PG_SUBTYPES = [
  'Boys PG', 'Girls PG', 'Co-Living Spaces', 'Single Room', 'Shared Room', 'Student Accommodation', 'Working Professionals'
]

const AREA_UNITS_STANDARD = ['sq.ft', 'sq.yard', 'sq.m', 'acre', 'bigha']
const AREA_UNITS_LAND = ['acre', 'bigha', 'sq.yard', 'sq.ft', 'sq.m']

const BHK_OPTIONS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '10+']
const FURNISHING_OPTIONS = ['Unfurnished', 'Semi-Furnished', 'Fully Furnished']
const SEMI_FURNISHED_SUBOPTIONS = ['Basic Furnishing', 'Modular Kitchen', 'AC', 'Wardrobes', 'Lights & Fans', 'Curtains', 'Other']
const FACING_OPTIONS = ['North', 'South', 'East', 'West', 'North-East', 'North-West', 'South-East', 'South-West']
// Rent listings: who may rent, and the shortest stay (in months)
const TENANT_OPTIONS = ['Family', 'Bachelors', 'Company']
const MINIMUM_LEASE_OPTIONS = ['3', '6', '11', '12', '24', '36']
const leaseLabel = (months) => (Number(months) % 12 === 0 ? `${Number(months) / 12} ${Number(months) === 12 ? 'year' : 'years'}` : `${months} months`)
const OWNERSHIP_OPTIONS = ['Freehold', 'Leasehold', 'Co-operative Society', 'Power of Attorney']
const CONTACT_TIME_OPTIONS = ['Anytime', 'Morning (9am–12pm)', 'Afternoon (12pm–4pm)', 'Evening (4pm–8pm)']
const WAREHOUSE_SUBTYPES = ['Warehouse', 'Industrial Shed']
const PRICE_UNIT_OPTIONS = ['Thousand', 'Lakh', 'Crore']
const GST_OPTIONS = ['Not Applicable', '1%', '5%', '12%', '18%', 'Other']

// Switch on once uploaded papers are really saved and checked (listing verification, F12.3)
const SHOW_DOCUMENT_UPLOAD = false

const IMAGE_CATEGORIES = [
  { id: 'bedroom', label: 'Bedroom', icon: Bed, description: 'Upload bedroom images' },
  { id: 'bathroom', label: 'Bathroom', icon: Bath, description: 'Upload bathroom images' },
  { id: 'livingRoom', label: 'Living Room', icon: Sofa, description: 'Upload living room images' },
  { id: 'kitchen', label: 'Kitchen', icon: Sparkles, description: 'Upload kitchen images' },
  { id: 'balcony', label: 'Balcony', icon: Trees, description: 'Upload balcony images' },
  { id: 'parking', label: 'Parking', icon: Car, description: 'Upload parking images' },
  { id: 'other', label: 'Other', icon: ImageOff, description: 'Upload other property images' },
  { id: 'floorPlan', label: 'Floor Plan', icon: FileText, description: 'Upload the floor plan drawing' },
]

// Additional filter options from website
const CONSTRUCTION_STATUS_OPTIONS = [
  'Under Expression of Interest (EOI)',
  'New Launch',
  'Under Construction',
    'NOC Applied',
  'NOC Obtained / Under Physical Handover',
  'Ready to Move (Registry Pending)',
  'Ready to Move (Registry)',
 
  'Resale/Secondary Sale',
]

const POSSESSION_STATUS_OPTIONS = [
  'Ready to Move',
  'Within 6 Months',
  'Within 1 Year',
  'Within 2 Years',
  'Within 3 Years',
  'More Than 3 Years',
  'Under Construction',
]

const AGE_OF_PROPERTY_OPTIONS = ['New Construction', '0-5 Years', '5-10 Years', '10+ Years']
const PARKING_TYPE_OPTIONS = [
  'Covered Parking - Basement',
  'Covered Parking - Podium',
  'Covered Parking - Mechanical',
  'Open Parking',
  'No Parking',
  
]
const WATER_SOURCE_OPTIONS = ['Municipal Corporation', 'Tanker',  'Private']
const POWER_CONNECTION_OPTIONS = [
  'Single Point (Power connection in Builder name, sub-meter in premises)',
  'Multi Point (Power connection in Owner name)'
];
const COUNTRY_OPTIONS = ['India', 'United States', 'United Kingdom', 'Canada', 'Australia', 'Other']
const ROOM_OPTIONS = ['0', '1', '2', '3', '4', '5+']
const MAINTENANCE_CHARGES_OPTIONS = ['Below ₹2000', '₹2000 - ₹5000', '₹5000 - ₹10000', 'Above ₹10000']
const BUILDER_OPTIONS = ['DLF', 'Godrej Properties', 'Tata Housing', 'Oberoi Realty', 'Prestige Group', 'Brigade Group', 'Sobha Limited', 'Mahindra Lifespaces', 'L&T Realty', 'Godrej & Boyce', 'Other']
const PROJECT_OPTIONS = ['DLF The Camellias', 'DLF The Arbour', 'Godrej Properties', 'Tata Housing', 'Oberoi Realty', 'Prestige Group', 'Brigade Group', 'Sobha Limited', 'Mahindra Lifespaces', 'L&T Realty', 'Other']
const POSTED_BY_OPTIONS = ['Owner', 'Agent', 'Builder']
const SALE_TYPE_OPTIONS = ['Primary Sale / New Booking (No Brokerage)', 'Secondary Sale (Resale)']

// Get Sale Type options based on Posted By
const getSaleTypeOptions = (postedBy) => {
  if (postedBy === 'Builder') {
    return SALE_TYPE_OPTIONS
  }
  // Owner and Agent only get Secondary Sale option
  return ['Secondary Sale (Resale)']
}
const getFloorOptions = (totalFloors) => {
  if (!totalFloors) return ['Ground Floor', '1st Floor', '2nd Floor', '3rd Floor', '4th Floor', '5th Floor', '6th Floor +']
  const floors = ['Ground Floor']
  for (let i = 1; i <= parseInt(totalFloors); i++) {
    floors.push(`${i}${getOrdinalSuffix(i)} Floor`)
  }
  return floors
}

const getRoomOptions = (bhk) => {
  if (!bhk) return ['0', '1', '2', '3', '4', '5+']
  const bhkNumber = parseInt(bhk)
  if (isNaN(bhkNumber) || bhk.includes('10+')) return ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '10+']
  // Special case: if 2 bedrooms selected, show 1-7 and 7+
  if (bhkNumber === 2) {
    const options = []
    for (let i = 1; i <= 7; i++) {
      options.push(i.toString())
    }
    options.push('7+')
    return options
  }
  const options = []
  for (let i = 1; i <= bhkNumber; i++) {
    options.push(i.toString())
  }
  options.push(`${bhkNumber}+`)
  return options
}

const getOrdinalSuffix = (n) => {
  if (n >= 11 && n <= 13) return 'th'
  switch (n % 10) {
    case 1: return 'st'
    case 2: return 'nd'
    case 3: return 'rd'
    default: return 'th'
  }
}

const ADDITIONAL_AMENITIES_OPTIONS = [
  { id: 'lift', label: 'Lift/Elevator', icon: ChevronUp },
  { id: 'gym', label: 'Gym/Fitness Center', icon: Dumbbell },
  { id: 'swimming_pool', label: 'Swimming Pool', icon: Waves },
  { id: 'club_house', label: 'Club House', icon: Users },
  { id: 'park', label: 'Park/Garden', icon: Trees },
  { id: 'fire_safety', label: 'Fire Safety', icon: ShieldCheck },
  { id: 'intercom', label: 'Intercom', icon: Phone },
  { id: 'gas_pipeline', label: 'Gas Pipeline', icon: Droplets },
  { id: 'ac', label: 'Central AC', icon: Zap },
 
  { id: 'rainwater_harvesting', label: 'Rainwater Harvesting', icon: Droplets },
  { id: 'waste_disposal', label: 'Waste Disposal', icon: Trash },
]

const AMENITIES_OPTIONS = [
  { id: 'power_backup', label: 'Power Backup', icon: Zap },
  { id: 'water_supply', label: 'Water Supply', icon: Droplets },
  { id: 'security', label: '24/7 Security', icon: ShieldCheck },
  { id: 'parking', label: 'Parking', icon: Car },
  { id: 'park', label: 'Park/Garden', icon: Trees },
  { id: 'pool', label: 'Swimming Pool', icon: Waves },
  { id: 'gym', label: 'Gym', icon: Dumbbell },
  { id: 'club', label: 'Club House', icon: Users },
  { id: 'cctv', label: 'CCTV', icon: Camera },
  { id: 'wifi', label: 'WiFi', icon: Wifi },
  { id: 'concierge', label: 'Concierge', icon: Sparkles },
  { id: 'fire_safety', label: 'Fire Safety', icon: ShieldCheck },
]

const STEPS = [
  { label: 'Listing', icon: Home },
  { label: 'Address', icon: MapPin },
  { label: 'Configuration', icon: Layers },
  { label: 'Price', icon: IndianRupee },
  { label: 'Maintenance', icon: Zap },
  { label: 'Images', icon: Images },
  { label: 'Contact', icon: Contact },
  { label: 'Review', icon: BadgeCheck },
]

const TIPS = [
  { icon: Camera, text: 'Listings with 5+ photos get up to 3x more enquiries.' },
  { icon: TrendingUp, text: 'Marking price as negotiable increases buyer response rate.' },
  { icon: Eye, text: 'A detailed description helps your listing rank higher in search.' },
]

/* ---- Reusable, consistently-styled form controls (original palette) ---- */
const Label = ({ children, required }) => (
  <label className="block text-sm font-semibold text-slate-700 mb-2">
    {children}{required && <span className="text-red-500"> *</span>}
  </label>
)

/* Section-level heading, one notch bigger than a field Label — used to separate
   "Listing For" and "Property Type" within Step 1 without duplicating StepHeader. */
const SectionLabel = ({ children, required }) => (
  <div className="flex items-center gap-1.5 mb-3">
    <span className="text-base font-bold" style={{ color: NAVY }}>{children}</span>
    {required && <span className="text-red-500 text-sm">*</span>}
  </div>
)

const TextField = ({ label, required, icon: Icon, error, title, ...props }) => (
  <div className="group relative">
    <Label required={required}>{label}</Label>
    <div className="relative">
      {Icon && <Icon size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />}
      <input
        {...props}
        className={`w-full ${Icon ? 'pl-11' : 'pl-4'} pr-4 py-3.5 rounded-xl border outline-none transition-all duration-200 ${
          error ? 'border-red-500 focus:border-red-500 focus:ring-2 focus:ring-red-500/20 bg-red-50' : 'border-slate-200 focus:border-[#1E88E5] focus:ring-2 focus:ring-[#1E88E5]/20'
        }`}
      />
    </div>
    {title && (
      <div className="absolute top-full left-0 mt-2 bg-white text-xs px-4 py-2 rounded-lg opacity-0 group-hover:opacity-100 transition-all duration-300 pointer-events-none whitespace-nowrap z-50 shadow-lg border border-slate-200" style={{ color: NAVY }}>
        <div className="absolute -top-1 left-4 w-2 h-2 bg-white rotate-45 border-l border-t border-slate-200"></div>
        {title}
      </div>
    )}
    {error && <p className="text-xs text-red-500 mt-1.5">{error}</p>}
  </div>
)

const SelectField = ({ label, required, icon: Icon, options, placeholder, error, getOptionLabel, ...props }) => (
  <div>
    <Label required={required}>{label}</Label>
    <div className="relative">
      {Icon && <Icon size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none z-10" />}
      <select
        {...props}
        className={`w-full ${Icon ? 'pl-11' : 'pl-4'} pr-10 py-3.5 rounded-xl border outline-none transition-all duration-200 bg-white appearance-none cursor-pointer ${
          error ? 'border-red-500 focus:border-red-500 focus:ring-2 focus:ring-red-500/20 bg-red-50' : 'border-slate-200 focus:border-[#1E88E5] focus:ring-2 focus:ring-[#1E88E5]/20'
        }`}
      >
        <option value="">{placeholder || 'Select'}</option>
        {options.map((opt) => (
          <option key={opt} value={opt}>{getOptionLabel ? getOptionLabel(opt) : opt}</option>
        ))}
      </select>
      <ChevronDown size={16} className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
    </div>
    {error && <p className="text-xs text-red-500 mt-1.5">{error}</p>}
  </div>
)

/* Two-option Yes/No style toggle used for plot attributes (boundary wall, corner plot, loading dock) */
const ToggleField = ({ label, icon: Icon, value, onChange }) => (
  <div>
    <Label>{label}</Label>
    <div className="flex gap-2">
      {['Yes', 'No'].map((opt) => {
        const isActive = value === opt
        return (
          <button
            key={opt}
            type="button"
            onClick={() => onChange(opt)}
            className={`flex-1 flex items-center justify-center gap-2 py-3 rounded-xl border-2 text-sm font-semibold transition-all duration-200 ${
              isActive ? 'border-[#193C06] bg-[#193C06] text-white' : 'border-slate-200 text-slate-500 hover:border-slate-300'
            }`}
          >
            {Icon && <Icon size={15} />}
            {opt}
          </button>
        )
      })}
    </div>
  </div>
)

// Fields the API stores in their own columns. Every other answer is sent inside "details".
const CORE_FIELDS = [
  'title', 'description', 'subType', 'country', 'pincode', 'state', 'district', 'city', 'locality',
  'neighbourhood', 'projectName', 'builderName', 'societyName', 'towerBlock', 'floorNumber', 'totalFloors',
  'videoUrl', 'tourUrl', 'reraId', 'bedrooms', 'bathrooms', 'balconies', 'furnishing', 'facing', 'possession', 'ownershipType',
  'constructionStatus', 'postedBy', 'saleType', 'price', 'priceUnit', 'priceNegotiable', 'securityDeposit',
  'superArea', 'builtUpArea', 'areaUnit', 'contactName', 'contactPhone', 'contactEmail', 'contactTime',
]
const NOT_SENT = ['amenities', 'additionalAmenities', 'status', 'propertyType', 'pricePerUnit']

const PostPropertyForm = ({ editId }) => {
  const navigate = useNavigate()
  const { user } = useAuth()
  const { popularCities: POPULAR_CITIES, localitiesOf } = useLocations()
  // Set when a team member edits someone else's listing: it is saved without a new review
  const [byTeam, setByTeam] = useState(false)
  const [step, setStep] = useState(1)
  const [listingFor, setListingFor] = useState('')
  const [selectedType, setSelectedType] = useState('')
  const [images, setImages] = useState({
    bedroom: [],
    bathroom: [],
    livingRoom: [],
    kitchen: [],
    balcony: [],
    parking: [],
    other: [],
    floorPlan: [],
  })
  const [selectedAmenities, setSelectedAmenities] = useState([])
  const [documents, setDocuments] = useState({ allotmentLetter: null, maintenanceBill: null, electricityBill: null })
  const [error, setError] = useState('')
  const [duplicates, setDuplicates] = useState([]) // the person's own listings that look like this one
  const [fieldErrors, setFieldErrors] = useState({})
  const [loading, setLoading] = useState(false)
  const [parkingDropdownOpen, setParkingDropdownOpen] = useState(false)
  const [furnishingDropdownOpen, setFurnishingDropdownOpen] = useState(false)
  const [semiFurnishedSubmenuOpen, setSemiFurnishedSubmenuOpen] = useState(false)
  const [amenitiesDropdownOpen, setAmenitiesDropdownOpen] = useState(false)
  const [additionalAmenitiesDropdownOpen, setAdditionalAmenitiesDropdownOpen] = useState(false)
  const [priceNoteTooltipOpen, setPriceNoteTooltipOpen] = useState(false)

  const [formData, setFormData] = useState({
    // Basic Info
    title: '',
    description: '',
    propertyType: '',
    subType: '',
    
    // Property Address and Location
    country: 'India',
    pincode: '',
    state: '',
    district: '',
    city: '',
    locality: '',
    neighbourhood: '',
    projectName: '',
    videoUrl: '',
    tourUrl: '',
    reraId: '',
    builderName: '',
    societyName: '',
    towerBlock: '',
    floorNumber: '',
    totalFloors: '',
    
    // Property Configuration and Status
    bedrooms: '',
    bathrooms: '',
    balconies: '',
    studyRoom: false,
    poojaRoom: false,
    servantRoom: false,
    numberOfParking: '',
    parkingType: [],
    furnishing: '',
    facing: '',
    amenities: [],
    additionalAmenities: [],
    possession: '',
    ownershipType: '',
    constructionStatus: '',
    
    // Price and Size
    superArea: '',
    builtUpArea: '',
    price: '',
    priceUnit: 'Lakh',
    pricePerUnit: '',
    priceNegotiable: false,
    
    // Maintenance and Additional Charges
    maintenancePerSqFt: '',
    gst: '',
    powerConnection: '',
    waterConnection: '',
    
    // Rent-specific
    securityDeposit: '',
    availableFrom: '',
    preferredTenants: [],
    minimumLease: '',
    
    // Posted by
    postedBy: user?.role === 'consultant' ? 'Agent' : user?.role === 'builder' ? 'Builder' : 'Owner',
    saleType: '',
    
    // Property Details — land
    plotLength: '',
    plotBreadth: '',
    roadWidth: '',
    boundaryWall: '',
    cornerPlot: '',

    // Property Details — industrial / warehouse-like commercial
    powerLoad: '',
    ceilingHeight: '',
    loadingDock: '',
    parkingCovered: '',
    parkingOpen: '',
    meals: '',
    age: '',
    reraId: '',
    
    // Contact Info
    contactName: user?.name || '',
    contactPhone: user?.phone || '',
    contactEmail: user?.email || '',
    contactTime: 'Anytime',

    // Additional
    status: 'pending',
  })

  // Editing: load the saved listing into the form
  const [loadingListing, setLoadingListing] = useState(Boolean(editId))
  const [loadError, setLoadError] = useState('')
  const [wasLive, setWasLive] = useState(false)
  // Photos already on the server: { shown address: photo id }
  const savedPhotosRef = useRef(new Map())

  useEffect(() => {
    if (!editId) return undefined
    let cancelled = false
    api
      .get(`/properties/${editId}`)
      .then(({ property: p }) => {
        if (cancelled) return
        if (['sold', 'rented'].includes(p.status)) {
          setLoadError('A sold or rented listing cannot be edited. Put it back on the market from your dashboard first.')
          return
        }
        setByTeam(Boolean(p.ownerId) && p.ownerId !== user.id)
        setListingFor(p.listingFor)
        setSelectedType(p.category)
        setWasLive(p.status === 'live')
        const extra = ADDITIONAL_AMENITIES_OPTIONS.map((o) => o.label)
        setFormData((prev) => {
          const next = { ...prev, ...p.details }
          CORE_FIELDS.forEach((key) => { next[key] = p[key] ?? '' })
          next.priceNegotiable = Boolean(p.priceNegotiable)
          next.amenities = p.amenities.filter((a) => !extra.includes(a))
          next.additionalAmenities = p.amenities.filter((a) => extra.includes(a))
          return next
        })
        const byRoom = {}
        p.images.forEach((img) => {
          const url = fileUrl(img.url)
          savedPhotosRef.current.set(url, img.id)
          byRoom[img.category] = [...(byRoom[img.category] || []), url]
        })
        setImages((prev) => ({ ...prev, ...byRoom }))
      })
      .catch((err) => { if (!cancelled) setLoadError(err.message) })
      .finally(() => { if (!cancelled) setLoadingListing(false) })
    return () => { cancelled = true }
  }, [editId])

  const isRent = listingFor === 'rent'
  const isResidential = selectedType === 'residential'
  const isLand = selectedType === 'land'
  const isIndustrial = selectedType === 'industrial'
  const isPG = selectedType === 'pg'
  const isWarehouseLike = selectedType === 'industrial' || (selectedType === 'commercial' && WAREHOUSE_SUBTYPES.includes(formData.subType))
  const isCommercialOffice = selectedType === 'commercial' && !isWarehouseLike
  const areaUnitOptions = isLand ? AREA_UNITS_LAND : AREA_UNITS_STANDARD

  const handleImageUpload = (e, category) => {
    const files = Array.from(e.target.files)
    e.target.value = '' // lets the same file be chosen again after removing it
    setError('')

    const usable = files.filter((file) => ['image/jpeg', 'image/png', 'image/webp'].includes(file.type) && file.size <= 5 * 1024 * 1024)
    if (usable.length < files.length) setError('Some photos were skipped. Use JPG, PNG or WebP photos up to 5 MB each.')
    const room = 10 - Object.values(images).flat().length
    if (usable.length > room) setError('Maximum 10 images allowed across all categories')

    usable.slice(0, Math.max(room, 0)).forEach((file) => {
      const reader = new FileReader()
      reader.onload = (event) => {
        setImages((prev) => ({ ...prev, [category]: [...prev[category], event.target.result] }))
      }
      reader.readAsDataURL(file)
    })
  }

  const removeImage = (category, index) => {
    setImages(prev => ({
      ...prev,
      [category]: prev[category].filter((_, i) => i !== index)
    }))
  }

  const handleDocumentUpload = (e, docType) => {
    const file = e.target.files[0]
    if (file) {
      const reader = new FileReader()
      reader.onload = (e) => {
        setDocuments(prev => ({ ...prev, [docType]: e.target.result }))
      }
      reader.readAsDataURL(file)
    }
  }

  const removeDocument = (docType) => {
    setDocuments(prev => ({ ...prev, [docType]: null }))
  }

  const toggleAmenity = (amenityId) => {
    setSelectedAmenities(prev =>
      prev.includes(amenityId)
        ? prev.filter(id => id !== amenityId)
        : [...prev, amenityId]
    )
  }

  // City, district and state are filled in from the PIN code; the owner can still change them
  const [pinNote, setPinNote] = useState(null) // { kind: 'busy' | 'ok' | 'warn', text }
  const [pinLocalities, setPinLocalities] = useState([])
  const lookupPin = async (pin) => {
    setPinNote({ kind: 'busy', text: 'Looking up this PIN code...' })
    try {
      const found = await api.get(`/meta/pincode/${pin}`)
      let stillThisPin = false
      setFormData((prev) => {
        stillThisPin = prev.pincode.trim() === pin
        return stillThisPin ? { ...prev, state: found.state || prev.state, district: found.district || prev.district, city: found.city || prev.city } : prev
      })
      setPinLocalities(found.localities || [])
      if (found.city) setFieldErrors((prev) => ({ ...prev, city: '' }))
      setPinNote(found.city
        ? { kind: 'ok', text: `Filled in from the PIN code: ${found.city}, ${found.state}. Change them if they are not right.` }
        : { kind: 'warn', text: `State and district are filled in from the PIN code. Please type the city.` })
    } catch (err) {
      setPinLocalities([])
      setPinNote({ kind: 'warn', text: err.message })
    }
  }

  const handleChange = (e) => {
    const { name, type, value, checked } = e.target
    const newValue = type === 'checkbox' ? checked : value
    if (name === 'pincode') {
      const pin = String(value).trim()
      if (formData.country === 'India' && /^[1-9][0-9]{5}$/.test(pin)) lookupPin(pin)
      else setPinNote(null)
    }
    setFormData({ ...formData, [name]: newValue })
    setError('')
    setFieldErrors(prev => ({ ...prev, [name]: '' }))

    // Reset saleType when postedBy changes (if current selection is no longer valid)
    if (name === 'postedBy') {
      const validOptions = getSaleTypeOptions(newValue)
      if (formData.saleType && !validOptions.includes(formData.saleType)) {
        setFormData(prev => ({ ...prev, postedBy: newValue, saleType: '' }))
      }
    }

    // Real-time validation for Built Up Area vs Super Area
    if (name === 'builtUpArea' || name === 'superArea') {
      const superArea = name === 'superArea' ? parseFloat(newValue) : parseFloat(formData.superArea)
      const builtUpArea = name === 'builtUpArea' ? parseFloat(newValue) : parseFloat(formData.builtUpArea)
      
      if (builtUpArea && superArea && builtUpArea > superArea) {
        setFieldErrors(prev => ({ ...prev, builtUpArea: 'Built Up Area cannot exceed Super Area' }))
      }
    }

    // Auto-calculate price per sq. ft. when price, area, or unit changes
    if (name === 'price' || name === 'superArea' || name === 'builtUpArea' || name === 'priceUnit') {
      const price = name === 'price' ? parseFloat(newValue) : parseFloat(formData.price)
      const area = name === 'superArea' ? parseFloat(newValue) : parseFloat(formData.superArea)
      const unit = name === 'priceUnit' ? newValue : formData.priceUnit
      
      if (price && area && area > 0) {
        // Convert price to actual value based on unit
        let priceMultiplier = 1
        if (unit === 'Thousand') priceMultiplier = 1000
        else if (unit === 'Lakh') priceMultiplier = 100000
        else if (unit === 'Crore') priceMultiplier = 10000000
        
        const actualPrice = price * priceMultiplier
        const pricePerSqFt = (actualPrice / area).toFixed(2)
        setFormData(prev => ({ ...prev, pricePerUnit: `₹${pricePerSqFt}/sq.ft` }))
      }
    }
  }

  const setField = (name, value) => {
    setFormData((prev) => ({ ...prev, [name]: value }))
  }

  const validateStep = () => {
    setFieldErrors({})
    const errors = {}

    if (step === 1) {
      if (!listingFor) {
        errors.listingFor = 'Please select whether this listing is for sale or rent/lease'
      }
      if (!selectedType) {
        errors.selectedType = 'Please select a property type'
      }
      if (!formData.subType) {
        errors.subType = 'Property subtype is required'
      }
    }
    if (step === 2) {
      if (!formData.pincode) errors.pincode = 'PIN Code is required'
      else if (formData.country === 'India' && !/^[1-9][0-9]{5}$/.test(formData.pincode.trim())) errors.pincode = 'Enter a 6-digit PIN code'
      if (!formData.city.trim()) errors.city = 'City is required'
      if (!isLand && !formData.floorNumber) errors.floorNumber = 'Floor number is required'
      if (!isLand && !formData.totalFloors) errors.totalFloors = 'Total floors is required'
    }
    if (step === 4) {
      if (!formData.price) errors.price = 'Price is required'
      if (!formData.superArea && !formData.builtUpArea) {
        errors.superArea = 'At least one area field is required'
        errors.builtUpArea = 'At least one area field is required'
      }
      if (formData.builtUpArea && formData.superArea && parseFloat(formData.builtUpArea) > parseFloat(formData.superArea)) {
        errors.builtUpArea = 'Built Up Area cannot exceed Super Area'
      }
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors)
      setError(`To continue: ${[...new Set(Object.values(errors))].join('. ')}.`)
      // Take the person to the first box that needs attention
      const names = Object.keys(errors)
      setTimeout(() => {
        const field = [...document.querySelectorAll('form [name]')].find((el) => names.includes(el.name))
        field?.scrollIntoView({ behavior: 'smooth', block: 'center' })
        field?.focus({ preventScroll: true })
      }, 50)
      return false
    }
    return true
  }

  const handleNext = () => {
    if (validateStep()) {
      setStep(step + 1)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }

  const handleBack = () => {
    setStep(step - 1)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  // On the last step: ask whether this person already has a listing that looks like this one (F4.12)
  useEffect(() => {
    if (step !== 8) return undefined
    let cancelled = false
    api
      .post('/properties/duplicate-check', {
        listingFor, category: selectedType, city: formData.city, locality: formData.locality, bedrooms: formData.bedrooms,
        price: formData.price, priceUnit: formData.priceUnit, excludeId: savedIdRef.current || editId || null,
      })
      .then((data) => { if (!cancelled) setDuplicates(data.duplicates) })
      .catch(() => { if (!cancelled) setDuplicates([]) })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step])

  const buildPayload = () => {
    const payload = { listingFor, category: selectedType, details: {} }
    Object.entries(formData).forEach(([key, value]) => {
      if (NOT_SENT.includes(key)) return
      if (CORE_FIELDS.includes(key)) payload[key] = value
      else if (value !== '' && value !== null && !(Array.isArray(value) && value.length === 0)) payload.details[key] = value
    })
    payload.areaUnit = formData.areaUnit || (isLand ? 'acre' : 'sq.ft')
    payload.amenities = [...new Set([...formData.amenities, ...formData.additionalAmenities, ...selectedAmenities])]
    return payload
  }

  // The saved listing's id. Set from the start when editing, and after the first save when posting,
  // so trying again after a failed photo upload updates the listing instead of creating a second one.
  const savedIdRef = useRef(editId || null)

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!validateStep()) return

    setLoading(true)
    setError('')
    let detailsSaved = false

    try {
      if (savedIdRef.current) {
        await api.put(`/properties/${savedIdRef.current}`, buildPayload())
      } else {
        const { property } = await api.post('/properties', buildPayload())
        savedIdRef.current = property.id
      }
      detailsSaved = true

      // Remove photos the owner took out of the form
      const shown = new Set(Object.values(images).flat())
      for (const [url, photoId] of [...savedPhotosRef.current]) {
        if (shown.has(url)) continue
        await api.delete(`/properties/${savedIdRef.current}/images/${photoId}`)
        savedPhotosRef.current.delete(url)
      }

      // Upload new photos by room. New photos are data URLs; saved ones are normal addresses.
      for (const [category, list] of Object.entries(images)) {
        const fresh = list.filter((image) => !savedPhotosRef.current.has(image))
        if (fresh.length === 0) continue
        const form = new FormData()
        form.append('category', category)
        for (let i = 0; i < fresh.length; i++) {
          const blob = await (await fetch(fresh[i])).blob()
          form.append('images', blob, `${category}-${i + 1}`)
        }
        const { images: saved } = await api.post(`/properties/${savedIdRef.current}/images`, form)
        fresh.forEach((image, i) => savedPhotosRef.current.set(image, saved[i].id))
      }

      if (byTeam) navigate('/admin?tab=listings')
      else navigate('/dashboard', { state: { success: true, edited: Boolean(editId) } })
    } catch (err) {
      setError(
        detailsSaved
          ? `Your listing was saved, but some photos could not be updated: ${err.message} Click the button again to retry.`
          : err.message,
      )
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } finally {
      setLoading(false)
    }
  }

  const getSubtypes = () => {
    switch (selectedType) {
      case 'residential': return RESIDENTIAL_SUBTYPES
      case 'commercial': return COMMERCIAL_SUBTYPES
      case 'land': return LAND_SUBTYPES
      case 'industrial': return INDUSTRIAL_SUBTYPES
      case 'pg': return PG_SUBTYPES
      default: return []
    }
  }

  /* Listing completeness score, used for the sidebar meter */
  const completeness = useMemo(() => {
    const checks = [
      !!listingFor,
      !!selectedType,
      !!formData.title,
      !!formData.subType,
      !!(formData.city || formData.locality),
      !!formData.price,
      !!formData.description,
      !!(formData.superArea || formData.builtUpArea),
      Object.values(images).flat().length > 0,
      formData.amenities.length + formData.additionalAmenities.length > 0,
      !!formData.contactPhone,
    ]
    const filled = checks.filter(Boolean).length
    return Math.round((filled / checks.length) * 100)
  }, [listingFor, selectedType, formData, images, selectedAmenities])

  const progressPct = Math.round((step / STEPS.length) * 100)

  const StepHeader = ({ icon: Icon, title, description }) => (
    <div className="flex items-start gap-4 mb-8">
      <div className="w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0" style={{ backgroundColor: `${NAVY}0F` }}>
        <Icon size={22} style={{ color: NAVY }} />
      </div>
      <div>
        <h2 className="text-2xl font-bold mb-1" style={{ color: NAVY }}>{title}</h2>
        <p className="text-slate-500 text-sm">{description}</p>
      </div>
    </div>
  )

  const renderStep1 = () => (
    <div>
      <StepHeader icon={Home} title="Listing Details" description="Start with what you're listing, and its category" />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <SelectField
          label="Listing For"
          required
          icon={Tag}
          name="listingFor"
          value={listingFor}
          onChange={(e) => {
            setListingFor(e.target.value)
            setFieldErrors(prev => ({ ...prev, listingFor: '' }))
          }}
          options={LISTING_FOR_OPTIONS.map(opt => opt.id)}
          getOptionLabel={(id) => LISTING_FOR_OPTIONS.find(opt => opt.id === id)?.label || id}
          placeholder="Select listing type"
          error={fieldErrors.listingFor}
        />

        <SelectField
          label="Property Type"
          required
          icon={Home}
          name="selectedType"
          value={selectedType}
          onChange={(e) => {
            setSelectedType(e.target.value)
            setField('areaUnit', e.target.value === 'land' ? 'acre' : 'sq.ft')
            setFieldErrors(prev => ({ ...prev, selectedType: '' }))
          }}
          options={PROPERTY_TYPES.filter(type => {
            // Hide PG/Co-Living when listing is for sale
            if (type.id === 'pg' && listingFor === 'sale') return false
            return true
          }).map(type => type.id)}
          getOptionLabel={(id) => PROPERTY_TYPES.find(type => type.id === id)?.label || id}
          placeholder="Select property type"
          error={fieldErrors.selectedType}
        />

        <SelectField
          label="Property Subtype"
          required
          icon={Layers}
          name="subType"
          value={formData.subType}
          onChange={handleChange}
          options={getSubtypes()}
          placeholder="Select subtype"
          error={fieldErrors.subType}
        />
      </div>
    </div>
  )

  const renderStep2 = () => (
    <div>
      {/* Suggestions while typing; any other value can be typed too */}
      <datalist id="city-options">{POPULAR_CITIES.map((c) => <option key={c.name} value={c.name} />)}</datalist>
      <datalist id="locality-options">{[...new Set([...pinLocalities, ...localitiesOf(formData.city)])].map((o) => <option key={o} value={o} />)}</datalist>
      <datalist id="builder-options">{BUILDER_OPTIONS.filter((o) => o !== 'Other').map((o) => <option key={o} value={o} />)}</datalist>
      <datalist id="project-options">{PROJECT_OPTIONS.filter((o) => o !== 'Other').map((o) => <option key={o} value={o} />)}</datalist>
      <StepHeader icon={ClipboardList} title="Property Address and Location" description="Provide complete location details of your property" />

      <div className="space-y-6">
       

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <SelectField
            label="Country"
            icon={MapPin}
            name="country"
            value={formData.country}
            onChange={handleChange}
            options={COUNTRY_OPTIONS}
            placeholder="Select country"
          />
          <TextField
            label="PIN Code"
            required
            icon={MapPin}
            name="pincode"
            value={formData.pincode}
            onChange={handleChange}
            type="text"
            inputMode="numeric"
            maxLength={10}
            placeholder="E.g., 201301"
            title="City, district and state fill in from the PIN code"
            error={fieldErrors.pincode}
          />
              <TextField
            label="State"
            icon={MapPin}
            type="text"
            name="state"
            value={formData.state}
            onChange={handleChange}
            placeholder="E.g., Uttar Pradesh"
          />
        </div>
        {pinNote && (
          <p role="status" className={`-mt-3 text-xs font-medium ${pinNote.kind === 'ok' ? 'text-emerald-700' : pinNote.kind === 'warn' ? 'text-amber-700' : 'text-slate-500'}`}>
            {pinNote.text}
          </p>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
      
          <TextField
            label="District"
            icon={MapPin}
            type="text"
            name="district"
            value={formData.district}
            onChange={handleChange}
            placeholder="E.g., Gautam Buddh Nagar"
          />
            
            <TextField
            label="City"
            required
            icon={MapPin}
            type="text"
            name="city"
            list="city-options"
            value={formData.city}
            onChange={handleChange}
            placeholder="E.g., Noida"
            error={fieldErrors.city}
          />
          <TextField
            label="Locality "
            icon={Landmark}
            name="locality"
            value={formData.locality}
            onChange={handleChange}
            type="text"
            list="locality-options"
            placeholder="E.g., Sector 150"
          />
        </div>

       

       

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        


        <TextField
          label="Neighbourhood"
          icon={Trees}
          type="text"
          name="neighbourhood"
          value={formData.neighbourhood}
          onChange={handleChange}
          placeholder="E.g., Near Metro Station, Shopping Mall"
        />
       <TextField
            label="Builder Name"
            icon={Building2}
            name="builderName"
            value={formData.builderName}
            onChange={handleChange}
            type="text"
            list="builder-options"
            placeholder="E.g., DLF"
          />
          <TextField
            label="Project Name"
            icon={Building2}
            name="projectName"
            value={formData.projectName}
            onChange={handleChange}
            type="text"
            list="project-options"
            placeholder="E.g., DLF The Arbour"
          />
            
         
        </div>

       

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
  <div className="group relative">
            <Label>RERA ID</Label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <FileText size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                <input
                  type="text"
                  name="reraId"
                  value={formData.reraId}
                  onChange={handleChange}
                  placeholder="Enter RERA ID"
                  className="w-full pl-11 pr-4 py-3.5 rounded-xl border border-slate-200 focus:border-[#1E88E5] focus:ring-2 focus:ring-[#1E88E5]/20 outline-none transition-all duration-200"
                />
              </div>
            </div>
            <div className="absolute top-full left-0 mt-2 bg-white text-xs px-4 py-2 rounded-lg opacity-0 group-hover:opacity-100 transition-all duration-300 pointer-events-none whitespace-nowrap z-50 shadow-lg border border-slate-200" style={{ color: NAVY }}>
              <div className="absolute -top-1 left-4 w-2 h-2 bg-white rotate-45 border-l border-t border-slate-200"></div>
              Buyers can check this number on the state RERA website
            </div>
          </div>
            <TextField
          label="Tower/Block"
          icon={Layers}
          type="text"
          name="towerBlock"
          value={formData.towerBlock}
          onChange={handleChange}
          placeholder="E.g., Tower A, Block 3"
        />
          {!isLand && (
            <>
          <TextField
            label="Total Floors"
            required
            icon={Layers}
            type="number"
            name="totalFloors"
            value={formData.totalFloors}
            onChange={handleChange}
            placeholder="E.g., 12"
            min="1"
            error={fieldErrors.totalFloors}
          />
          <SelectField
            label="Property Floor No."
            required
            icon={Layers}
            name="floorNumber"
            value={formData.floorNumber}
            onChange={handleChange}
            options={getFloorOptions(formData.totalFloors)}
            placeholder="Select floor"
            error={fieldErrors.floorNumber}
          />
            </>
          )}
        </div>
      </div>
    </div>
  )

  const renderAreaField = () => (
    <div>
      <Label required>Area</Label>
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Maximize size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          <input
            type="number"
            name="area"
            value={formData.area}
            onChange={handleChange}
            placeholder="Enter area"
            className="w-full pl-11 pr-4 py-3.5 rounded-xl border border-slate-200 focus:border-[#1E88E5] focus:ring-2 focus:ring-[#1E88E5]/20 outline-none transition-all duration-200"
            required
          />
        </div>
        <div className="relative">
          <select
            name="areaUnit"
            value={formData.areaUnit}
            onChange={handleChange}
            className="h-full pl-4 pr-9 py-3.5 rounded-xl border border-slate-200 focus:border-[#1E88E5] focus:ring-2 focus:ring-[#1E88E5]/20 outline-none transition-all duration-200 bg-white appearance-none cursor-pointer"
          >
            {areaUnitOptions.map((unit) => (
              <option key={unit} value={unit}>{unit}</option>
            ))}
          </select>
          <ChevronDown size={15} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
        </div>
      </div>
    </div>
  )

  const renderStep3 = () => (
    <div>
      <StepHeader icon={Layers} title="Property Configuration and Status" description="Specify the configuration and status of your property" />

      <div className="space-y-6">
        {/* Residential-only: configuration */}
       

        <div className="grid grid-cols-1 sm:grid-cols-6 gap-4">
          <SelectField
            label="Bedrooms"
            icon={Bed}
            name="bedrooms"
            value={formData.bedrooms}
            onChange={handleChange}
            options={BHK_OPTIONS}
            placeholder="Select bedrooms"
          />
          <SelectField
            label="Bathrooms"
            icon={Bath}
            name="bathrooms"
            value={formData.bathrooms}
            onChange={handleChange}
            options={getRoomOptions(formData.bedrooms)}
            placeholder="Select bathrooms"
          />
          <SelectField
            label="No. of Balcony"
            icon={Bed}
            name="balconies"
            value={formData.balconies}
            onChange={handleChange}
            options={getRoomOptions(formData.bedrooms)}
            placeholder="Select balconies"
          />

           <div>
            <Label>Study Room</Label>
            <div className="flex items-center gap-3 mt-2">
              <input
                type="checkbox"
                name="studyRoom"
                checked={formData.studyRoom}
                onChange={handleChange}
                className="w-5 h-5 rounded border-slate-300 text-[#193C06] focus:ring-[#193C06] cursor-pointer"
              />
              <span className="text-sm text-slate-600">Available</span>
            </div>
          </div>
          <div>
            <Label>Pooja Room</Label>
            <div className="flex items-center gap-3 mt-2">
              <input
                type="checkbox"
                name="poojaRoom"
                checked={formData.poojaRoom}
                onChange={handleChange}
                className="w-5 h-5 rounded border-slate-300 text-[#193C06] focus:ring-[#193C06] cursor-pointer"
              />
              <span className="text-sm text-slate-600">Available</span>
            </div>
          </div>
          <div>
            <Label>Servant Room</Label>
            <div className="flex items-center gap-3 mt-2">
              <input
                type="checkbox"
                name="servantRoom"
                checked={formData.servantRoom}
                onChange={handleChange}
                className="w-5 h-5 rounded border-slate-300 text-[#193C06] focus:ring-[#193C06] cursor-pointer"
              />
              <span className="text-sm text-slate-600">Available</span>
            </div>
          </div>
        </div>

       
       

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">

 <SelectField
          label="No of Parking"
          icon={Car}
          name="numberOfParking"
          value={formData.numberOfParking}
          onChange={handleChange}
          options={ROOM_OPTIONS}
          placeholder="Select"
        />
 <div className="relative">
            <Label>Parking Type</Label>
            <div className="relative mt-2">
              <Car size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              <button
                type="button"
                onClick={() => setParkingDropdownOpen(!parkingDropdownOpen)}
                className="w-full pl-11 pr-10 py-3.5 rounded-xl border border-slate-200 focus:border-[#1E88E5] focus:ring-2 focus:ring-[#1E88E5]/20 outline-none transition-all duration-200 bg-white text-left text-sm text-slate-600"
              >
                {formData.parkingType.length > 0 
                  ? `${formData.parkingType.length} selected` 
                  : 'Select parking types'}
              </button>
              <ChevronDown 
                size={16} 
                className={`absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none transition-transform duration-200 ${parkingDropdownOpen ? 'rotate-180' : ''}`} 
              />
              {parkingDropdownOpen && (
                <div className="absolute z-50 w-full mt-2 bg-white rounded-xl border border-slate-200 shadow-lg max-h-60 overflow-y-auto">
                  <div className="p-3 space-y-2">
                    {PARKING_TYPE_OPTIONS.map((option) => (
                      <label key={option} className="flex items-center gap-2 cursor-pointer hover:bg-slate-50 p-2 rounded-lg">
                        <input
                          type="checkbox"
                          value={option}
                          checked={formData.parkingType.includes(option)}
                          onChange={(e) => {
                            const { value, checked } = e.target
                            if (checked) {
                              setFormData(prev => ({ ...prev, parkingType: [...prev.parkingType, value] }))
                            } else {
                              setFormData(prev => ({ ...prev, parkingType: prev.parkingType.filter(item => item !== value) }))
                            }
                          }}
                          className="w-4 h-4 rounded border-slate-300 text-[#193C06] focus:ring-[#193C06] cursor-pointer"
                        />
                        <span className="text-sm text-slate-600">{option}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="relative">
            <Label>Furnishing Status</Label>
            <div className="relative mt-2">
              <Sofa size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              <button
                type="button"
                onClick={() => setFurnishingDropdownOpen(!furnishingDropdownOpen)}
                className="w-full pl-11 pr-10 py-3.5 rounded-xl border border-slate-200 focus:border-[#1E88E5] focus:ring-2 focus:ring-[#1E88E5]/20 outline-none transition-all duration-200 bg-white text-left text-sm text-slate-600"
              >
                {formData.furnishing || 'Select furnishing'}
              </button>
              <ChevronDown 
                size={16} 
                className={`absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none transition-transform duration-200 ${furnishingDropdownOpen ? 'rotate-180' : ''}`} 
              />
              {furnishingDropdownOpen && (
                <div className="absolute z-50 w-full mt-2 bg-white rounded-xl border border-slate-200 shadow-lg">
                  <div className="p-2">
                    {FURNISHING_OPTIONS.map((option) => (
                      <div 
                        key={option} 
                        className="relative"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setFormData(prev => ({ ...prev, furnishing: option }))
                            if (option === 'Semi-Furnished') {
                              setSemiFurnishedSubmenuOpen(!semiFurnishedSubmenuOpen)
                            } else {
                              setFurnishingDropdownOpen(false)
                              setSemiFurnishedSubmenuOpen(false)
                            }
                          }}
                          className={`w-full text-left px-3 py-2 rounded-lg text-sm transition-colors flex items-center justify-between ${
                            formData.furnishing === option ? 'bg-[#193C06] text-white' : 'text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          <span>{option}</span>
                          {option === 'Semi-Furnished' && <ChevronRight size={14} className="text-slate-400" />}
                        </button>
                        {option === 'Semi-Furnished' && semiFurnishedSubmenuOpen && (
                          <div className="absolute left-full top-0 ml-2 w-56 bg-white rounded-xl border border-slate-200 shadow-lg p-3 z-50">
                            <p className="text-xs font-semibold text-slate-500 mb-2">Select semi-furnished items:</p>
                            <div className="space-y-2">
                              {SEMI_FURNISHED_SUBOPTIONS.map((subOption) => (
                                <label key={subOption} className="flex items-center gap-2 cursor-pointer hover:bg-slate-50 p-2 rounded-lg">
                                  <input
                                    type="checkbox"
                                    value={subOption}
                                    checked={formData.semiFurnishedItems?.includes(subOption)}
                                    onChange={(e) => {
                                      e.stopPropagation()
                                      const { value, checked } = e.target
                                      const currentItems = formData.semiFurnishedItems || []
                                      if (checked) {
                                        setFormData(prev => ({ ...prev, semiFurnishedItems: [...currentItems, value] }))
                                      } else {
                                        setFormData(prev => ({ ...prev, semiFurnishedItems: currentItems.filter(item => item !== value) }))
                                      }
                                    }}
                                    className="w-4 h-4 rounded border-slate-300 text-[#193C06] focus:ring-[#193C06] cursor-pointer"
                                  />
                                  <span className="text-sm text-slate-600">{subOption}</span>
                                </label>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>


<div className="grid grid-cols-1 sm:grid-cols-3 gap-4"> 

 <SelectField
          label="Facing"
          icon={Compass}
          name="facing"
          value={formData.facing}
          onChange={handleChange}
          options={FACING_OPTIONS}
          placeholder="Select facing"
        />

 <div className="relative">
            <Label>Amenities</Label>
            <div className="relative mt-2">
              <Sparkles size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              <button
                type="button"
                onClick={() => setAmenitiesDropdownOpen(!amenitiesDropdownOpen)}
                className="w-full pl-11 pr-10 py-3.5 rounded-xl border border-slate-200 focus:border-[#1E88E5] focus:ring-2 focus:ring-[#1E88E5]/20 outline-none transition-all duration-200 bg-white text-left text-sm text-slate-600"
              >
                {formData.amenities.length > 0 
                  ? `${formData.amenities.length} selected` 
                  : 'Select amenities'}
              </button>
              <ChevronDown 
                size={16} 
                className={`absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none transition-transform duration-200 ${amenitiesDropdownOpen ? 'rotate-180' : ''}`} 
              />
              {amenitiesDropdownOpen && (
                <div className="absolute z-50 w-full mt-2 bg-white rounded-xl border border-slate-200 shadow-lg max-h-60 overflow-y-auto custom-scrollbar">
                  <div className="p-3 space-y-2">
                    {AMENITIES_OPTIONS.map((option) => (
                      <label key={option.label} className="flex items-center gap-2 cursor-pointer hover:bg-slate-50 p-2 rounded-lg">
                        <input
                          type="checkbox"
                          value={option.label}
                          checked={formData.amenities.includes(option.label)}
                          onChange={(e) => {
                            const { value, checked } = e.target
                            if (checked) {
                              setFormData(prev => ({ ...prev, amenities: [...prev.amenities, value] }))
                            } else {
                              setFormData(prev => ({ ...prev, amenities: prev.amenities.filter(item => item !== value) }))
                            }
                          }}
                          className="w-4 h-4 rounded border-slate-300 text-[#193C06] focus:ring-[#193C06] cursor-pointer"
                        />
                        <span className="text-sm text-slate-600">{option.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

        <div className="relative">
            <Label>Additional Amenities</Label>
            <div className="relative mt-2">
              <PlusCircle size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              <button
                type="button"
                onClick={() => setAdditionalAmenitiesDropdownOpen(!additionalAmenitiesDropdownOpen)}
                className="w-full pl-11 pr-10 py-3.5 rounded-xl border border-slate-200 focus:border-[#1E88E5] focus:ring-2 focus:ring-[#1E88E5]/20 outline-none transition-all duration-200 bg-white text-left text-sm text-slate-600"
              >
                {formData.additionalAmenities.length > 0 
                  ? `${formData.additionalAmenities.length} selected` 
                  : 'Select additional amenities'}
              </button>
              <ChevronDown 
                size={16} 
                className={`absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none transition-transform duration-200 ${additionalAmenitiesDropdownOpen ? 'rotate-180' : ''}`} 
              />
              {additionalAmenitiesDropdownOpen && (
                <div className="absolute z-50 w-full mt-2 bg-white rounded-xl border border-slate-200 shadow-lg max-h-60 overflow-y-auto custom-scrollbar">
                  <div className="p-3 space-y-2">
                    {ADDITIONAL_AMENITIES_OPTIONS.map((option) => (
                      <label key={option.label} className="flex items-center gap-2 cursor-pointer hover:bg-slate-50 p-2 rounded-lg">
                        <input
                          type="checkbox"
                          value={option.label}
                          checked={formData.additionalAmenities.includes(option.label)}
                          onChange={(e) => {
                            const { value, checked } = e.target
                            if (checked) {
                              setFormData(prev => ({ ...prev, additionalAmenities: [...prev.additionalAmenities, value] }))
                            } else {
                              setFormData(prev => ({ ...prev, additionalAmenities: prev.additionalAmenities.filter(item => item !== value) }))
                            }
                          }}
                          className="w-4 h-4 rounded border-slate-300 text-[#193C06] focus:ring-[#193C06] cursor-pointer"
                        />
                        <span className="text-sm text-slate-600">{option.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

</div>
       

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <SelectField
            label="Possession Status"
            icon={Calendar}
            name="possession"
            value={formData.possession}
            onChange={handleChange}
            options={POSSESSION_STATUS_OPTIONS}
            placeholder="Select possession status"
          />
          <SelectField
            label="Ownership Type"
            icon={Shield}
            name="ownershipType"
            value={formData.ownershipType}
            onChange={handleChange}
            options={OWNERSHIP_OPTIONS}
            placeholder="Select ownership"
          />
            <SelectField
          label="Construction Status"
          icon={Building2}
          name="constructionStatus"
          value={formData.constructionStatus}
            onChange={handleChange}
          options={CONSTRUCTION_STATUS_OPTIONS}
          placeholder="Select construction status"
        />
        </div>

      

        {/* Land-specific fields */}
        {isLand && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <TextField
              label="Plot Length"
              type="text"
              name="plotLength"
              value={formData.plotLength}
              onChange={handleChange}
              placeholder="E.g., 40 ft"
            />
            <TextField
              label="Plot Breadth"
              type="text"
              name="plotBreadth"
              value={formData.plotBreadth}
              onChange={handleChange}
              placeholder="E.g., 60 ft"
            />
          </div>
        )}

        {isLand && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <TextField
              label="Road Width"
              icon={Route}
              type="text"
              name="roadWidth"
              value={formData.roadWidth}
              onChange={handleChange}
              placeholder="E.g., 30 ft"
            />
            <ToggleField
              label="Boundary Wall"
              icon={ShieldCheck}
              value={formData.boundaryWall}
              onChange={(v) => setField('boundaryWall', v)}
            />
          </div>
        )}

        {isLand && (
          <ToggleField
            label="Corner Plot"
            icon={MapPin}
            value={formData.cornerPlot}
            onChange={(v) => setField('cornerPlot', v)}
          />
        )}

        {/* Industrial-specific fields */}
        {isWarehouseLike && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <TextField
              label="Power Load"
              icon={Gauge}
              type="text"
              name="powerLoad"
              value={formData.powerLoad}
              onChange={handleChange}
              placeholder="E.g., 50 KVA"
            />
            <TextField
              label="Ceiling Height"
              icon={Ruler}
              type="text"
              name="ceilingHeight"
              value={formData.ceilingHeight}
              onChange={handleChange}
              placeholder="E.g., 24 ft"
            />
          </div>
        )}

        {isWarehouseLike && (
          <ToggleField
            label="Loading Dock Available"
            icon={Truck}
            value={formData.loadingDock}
            onChange={(v) => setField('loadingDock', v)}
          />
        )}
      </div>
    </div>
  )

  const renderStep4 = () => (
    <div>
      <StepHeader icon={IndianRupee} title="Price and Size" description="Specify the area and pricing details of your property" />

      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <TextField
            label="Super Area (in sq.ft)"
            icon={Maximize}
            type="number"
            name="superArea"
            value={formData.superArea}
            onChange={handleChange}
            placeholder="E.g., 1500"
            error={fieldErrors.superArea}
          />

          <TextField
            label="Built Up Area (in sq.ft)"
            icon={Maximize}
            type="number"
            name="builtUpArea"
            value={formData.builtUpArea}
            onChange={handleChange}
            placeholder="E.g., 1200"
            error={fieldErrors.builtUpArea}
          />

          <div className="relative">
            <label className="block text-sm font-medium text-slate-700 mb-1.5">
              {isRent ? 'Expected Monthly Rent (₹)' : 'Expected Total Price (₹)'} {!isRent && <span className="text-red-500">*</span>}
            </label>
            <div className="flex gap-2">
              <div className="flex-1 relative">
                <div className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400">
                  <IndianRupee size={18} />
                </div>
                <input
                  type="number"
                  name="price"
                  value={formData.price}
                  onChange={handleChange}
                  placeholder={isRent ? 'E.g., 25,000' : 'E.g., 85'}
                  className={`w-full pl-12 pr-4 py-7 rounded-xl border ${fieldErrors.price ? 'border-red-500' : 'border-slate-200'} focus:border-[#1E88E5] focus:ring-2 focus:ring-[#1E88E5]/20 outline-none transition-all duration-200 bg-white text-sm text-slate-600 h-[46px]`}
                  onMouseEnter={() => !isRent && setPriceNoteTooltipOpen(true)}
                  onMouseLeave={() => setPriceNoteTooltipOpen(false)}
                />
              </div>
              {!isRent && (
                <div className="w-25">
                  <select
                    name="priceUnit"
                    value={formData.priceUnit}
                    onChange={handleChange}
                    className="w-full px-3 py-3.5 rounded-xl border border-slate-200 focus:border-[#1E88E5] focus:ring-2 focus:ring-[#1E88E5]/20 outline-none transition-all duration-200 bg-white text-sm text-slate-600 h-[46px]"
                  >
                    {PRICE_UNIT_OPTIONS.map((option) => (
                      <option key={option} value={option}>{option}</option>
                    ))}
                  </select>
                </div>
              )}
            </div>
            {!isRent && priceNoteTooltipOpen && (
              <div className="absolute z-50 left-0 right-0 mt-2 bg-blue-50 border border-blue-200 rounded-xl p-3 shadow-lg w-[500px]">
                <p className="text-xs text-blue-800 leading-tight">
                  <strong>Note:</strong> Price includes Maintenance Charges and memberships till the date of execution of transfer, charges for NOC from Maintenance office, transfer charges other charges and dues related to property except registration charges, stamp duty and Legal Charges of the Attorney.
                </p>
              </div>
            )}
          </div>

        

          <label className="flex items-center gap-3 cursor-pointer select-none px-4 py-3 rounded-xl border border-slate-200 hover:bg-slate-50 transition-colors">
            <span
              className={`w-5 h-5 rounded-md border-2 flex items-center justify-center flex-shrink-0 transition-colors ${
                formData.priceNegotiable ? 'border-[#193C06] bg-[#193C06]' : 'border-slate-300'
              }`}
            >
              {formData.priceNegotiable && <CheckCircle2 size={13} className="text-white" strokeWidth={3} />}
            </span>
            <input
              type="checkbox"
              name="priceNegotiable"
              checked={formData.priceNegotiable}
              onChange={handleChange}
              className="hidden"
            />
            <span className="text-sm font-medium text-slate-700">{isRent ? 'Rent is negotiable' : 'Price is negotiable'}</span>
          </label>
        </div>

        {isRent && (
          <TextField
            label="Security Deposit (₹)"
            type="number"
            name="securityDeposit"
            value={formData.securityDeposit}
            onChange={handleChange}
            placeholder="E.g., 1,00,000"
          />
        )}

        {isRent && (
          <div className="p-5 rounded-2xl border border-slate-200 bg-white space-y-5">
            <p className="text-sm text-slate-500">Tenants can filter by these three. Fill them so the right people find your listing.</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <TextField
                label="Available from"
                type="date"
                name="availableFrom"
                value={formData.availableFrom || ''}
                onChange={handleChange}
                min={new Date().toISOString().slice(0, 10)}
              />
              <SelectField
                label="Shortest stay you accept"
                name="minimumLease"
                value={formData.minimumLease || ''}
                onChange={handleChange}
                options={MINIMUM_LEASE_OPTIONS}
                getOptionLabel={leaseLabel}
                placeholder="No minimum"
              />
            </div>
            <div>
              <Label>Preferred tenants</Label>
              <div className="flex flex-wrap gap-2">
                {TENANT_OPTIONS.map((tenant) => {
                  const chosen = (formData.preferredTenants || []).includes(tenant)
                  return (
                    <button key={tenant} type="button" aria-pressed={chosen}
                      onClick={() => setFormData((prev) => {
                        const now = prev.preferredTenants || []
                        return { ...prev, preferredTenants: now.includes(tenant) ? now.filter((t) => t !== tenant) : [...now, tenant] }
                      })}
                      className={`px-4 py-2 rounded-xl border text-sm font-medium transition-colors duration-150 ${chosen ? 'border-[#1E88E5] bg-blue-50 text-[#1E88E5]' : 'border-slate-200 text-slate-600 hover:border-slate-300'}`}>
                      {tenant}
                    </button>
                  )
                })}
              </div>
              <p className="text-xs text-slate-500 mt-2">Leave all unselected if anyone may rent it.</p>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">

          <TextField
            label="Price per Sq. Ft. (Auto-calculated)"
            icon={IndianRupee}
            type="text"
            name="pricePerUnit"
            value={formData.pricePerUnit}
            onChange={handleChange}
            placeholder="Auto-calculated"
            readOnly
          />
          <SelectField
            label="Posted By"
            icon={User}
            name="postedBy"
            value={formData.postedBy}
            onChange={handleChange}
            options={POSTED_BY_OPTIONS}
            placeholder="Select who is posting"
          />
          {!isRent && (
            <SelectField
              label="Sale Type"
              icon={Tag}
              name="saleType"
              value={formData.saleType}
              onChange={handleChange}
              options={getSaleTypeOptions(formData.postedBy)}
              placeholder="Select sale type"
            />
          )}
        </div>
      </div>
    </div>
  )

  const renderStep5 = () => (
    <div>
      <StepHeader icon={Zap} title="Maintenance and Additional Charges" description="Specify maintenance and utility connection details" />

      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <TextField
            label=" Maintenance Charges (₹/Sq. Ft.)"
            icon={IndianRupee}
            type="number"
            name="maintenancePerSqFt"
            value={formData.maintenancePerSqFt}
            onChange={handleChange}
            placeholder="e.g., 5"
          />
          <SelectField
            label="GST Applicable"
            icon={PercentCircle}
            name="gst"
            value={formData.gst}
            onChange={handleChange}
            options={GST_OPTIONS}
            placeholder="Select GST rate"
          />
          <SelectField
            label="Power Connection"
            icon={Zap}
            name="powerConnection"
            value={formData.powerConnection}
            onChange={handleChange}
            options={POWER_CONNECTION_OPTIONS}
            placeholder="Select power connection type"
          />
          <SelectField
            label="Water Connection"
            icon={Droplets}
            name="waterConnection"
            value={formData.waterConnection}
            onChange={handleChange}
            options={WATER_SOURCE_OPTIONS}
            placeholder="Select water connection type"
          />
        </div>

        {/* Bills and ownership papers are not stored yet (they need private storage), so the boxes are not shown */}
        {SHOW_DOCUMENT_UPLOAD && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="border-2 border-dashed border-slate-300 rounded-2xl p-6 hover:border-[#1E88E5] transition-colors">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="font-semibold text-slate-800 mb-1">Attach Latest Maintenance Bill</h4>
                <p className="text-sm text-slate-500">PDF, JPG, PNG (max 5MB) - Get section completion support</p>
              </div>
              {documents.maintenanceBill ? (
                <div className="flex items-center gap-3">
                  <span className="text-sm text-green-600 font-medium">Uploaded</span>
                  <button
                    type="button"
                    onClick={() => removeDocument('maintenanceBill')}
                    className="p-2 rounded-lg bg-red-100 text-red-600 hover:bg-red-200 transition-colors"
                  >
                    <X size={18} />
                  </button>
                </div>
              ) : (
                <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-white font-semibold cursor-pointer transition-all duration-200 hover:shadow-lg" style={{ backgroundColor: NAVY }}>
                  <Upload size={18} />
                  Upload
                  <input
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png"
                    onChange={(e) => handleDocumentUpload(e, 'maintenanceBill')}
                    className="hidden"
                  />
                </label>
              )}
            </div>
          </div>

          <div className="border-2 border-dashed border-slate-300 rounded-2xl p-6 hover:border-[#1E88E5] transition-colors">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="font-semibold text-slate-800 mb-1">Attach Latest Electricity Bill</h4>
                <p className="text-sm text-slate-500">PDF, JPG, PNG (max 5MB) - Get section completion support</p>
              </div>
              {documents.electricityBill ? (
                <div className="flex items-center gap-3">
                  <span className="text-sm text-green-600 font-medium">Uploaded</span>
                  <button
                    type="button"
                    onClick={() => removeDocument('electricityBill')}
                    className="p-2 rounded-lg bg-red-100 text-red-600 hover:bg-red-200 transition-colors"
                  >
                    <X size={18} />
                  </button>
                </div>
              ) : (
                <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-white font-semibold cursor-pointer transition-all duration-200 hover:shadow-lg" style={{ backgroundColor: NAVY }}>
                  <Upload size={18} />
                  Upload
                  <input
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png"
                    onChange={(e) => handleDocumentUpload(e, 'electricityBill')}
                    className="hidden"
                  />
                </label>
              )}
            </div>
          </div>
        </div>
        )}
      </div>
    </div>
  )


  const renderStep6 = () => {
    const totalImages = Object.values(images).flat().length
    const firstImage = Object.values(images).flat()[0]
    
    return (
      <div>
        <StepHeader icon={Images} title="Property Images" description="Upload high-quality images of your property by category (max 10 total)" />

        <div className="space-y-6">
          <div className="p-5 rounded-2xl border border-slate-200 bg-white">
            <Label>Video link (optional)</Label>
            <input
              type="url"
              name="videoUrl"
              value={formData.videoUrl || ''}
              onChange={handleChange}
              placeholder="https://youtu.be/..."
              className="w-full px-4 py-3.5 rounded-xl border border-slate-200 focus:border-[#1E88E5] focus:ring-2 focus:ring-[#1E88E5]/20 outline-none transition-all duration-200"
            />
            <p className="text-xs text-slate-500 mt-2">Upload a short video of the property to YouTube and paste its link here. Buyers can play it on your listing page.</p>
          </div>

          <div className="p-5 rounded-2xl border border-slate-200 bg-white">
            <Label>360° tour link (optional)</Label>
            <input
              type="url"
              name="tourUrl"
              value={formData.tourUrl || ''}
              onChange={handleChange}
              placeholder="https://kuula.co/share/... or https://my.matterport.com/show/?m=..."
              className="w-full px-4 py-3.5 rounded-xl border border-slate-200 focus:border-[#1E88E5] focus:ring-2 focus:ring-[#1E88E5]/20 outline-none transition-all duration-200"
            />
            <p className="text-xs text-slate-500 mt-2">If you made a 360° walk-through of the property on Kuula or Matterport, paste its share link here. Buyers can look around every room from your listing page.</p>
          </div>

          <div className="p-5 rounded-2xl border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label>Description (optional)</Label>
              <button
                type="button"
                onClick={() => {
                  if (formData.description.trim() && !window.confirm('Replace what you have written with a new description made from your answers?')) return
                  setFormData((prev) => ({ ...prev, description: writeDescription({ listingFor, category: selectedType, form: prev, amenities: selectedAmenities }) }))
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#1E88E5] text-[#1E88E5] text-sm font-semibold hover:bg-blue-50"
              >
                <Sparkles size={14} />
                Write it for me
              </button>
            </div>
            <textarea
              name="description"
              value={formData.description || ''}
              onChange={handleChange}
              rows={6}
              maxLength={5000}
              placeholder="Tell buyers what is good about this property: light, view, nearby metro, schools, markets, parking."
              className="mt-2 w-full px-4 py-3 rounded-xl border border-slate-200 focus:border-[#1E88E5] focus:ring-2 focus:ring-[#1E88E5]/20 outline-none transition-all duration-200 text-sm"
            />
            <p className="text-xs text-slate-500 mt-2">"Write it for me" turns the answers you already gave into a description. Read it and change anything you like before you continue.</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {IMAGE_CATEGORIES.map((category) => {
              const CategoryIcon = category.icon
              const categoryImages = images[category.id] || []
              
              return (
                <div key={category.id} className="border-2 border-dashed border-slate-300 rounded-2xl p-6 hover:border-[#1E88E5] transition-colors">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="font-semibold text-slate-800 mb-1">{category.label}</h4>
                      <p className="text-sm text-slate-500">{category.description}</p>
                    </div>
                    {categoryImages.length > 0 ? (
                      <div className="flex items-center gap-3">
                        <span className="text-sm text-green-600 font-medium">{categoryImages.length} Uploaded</span>
                        <button
                          type="button"
                          onClick={() => setImages(prev => ({ ...prev, [category.id]: [] }))}
                          className="p-2 rounded-lg bg-red-100 text-red-600 hover:bg-red-200 transition-colors"
                        >
                          <Trash size={18} />
                        </button>
                        <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-white text-sm font-semibold cursor-pointer" style={{ backgroundColor: NAVY }}>
                          <Plus size={16} />
                          Add
                          <input
                            type="file"
                            multiple
                            accept="image/jpeg,image/png,image/webp"
                            onChange={(e) => handleImageUpload(e, category.id)}
                            className="hidden"
                          />
                        </label>
                      </div>
                    ) : (
                      <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-white font-semibold cursor-pointer transition-all duration-200 hover:shadow-lg" style={{ backgroundColor: NAVY }}>
                        <Upload size={18} />
                        Upload
                        <input
                          type="file"
                          multiple
                          accept="image/jpeg,image/png,image/webp"
                          onChange={(e) => handleImageUpload(e, category.id)}
                          className="hidden"
                        />
                      </label>
                    )}
                  </div>

                  {categoryImages.length > 0 && (
                    <div className="mt-4 grid grid-cols-2 gap-2">
                      {categoryImages.map((image, index) => {
                        const isFirstOverall = Object.values(images).flat().indexOf(image) === 0
                        return (
                          <div key={index} className="relative group">
                            <img src={image} alt={`${category.label} ${index + 1}`} className="w-full h-24 object-cover rounded-lg" />
                            <button
                              type="button"
                              onClick={() => removeImage(category.id, index)}
                              className="absolute top-1 right-1 w-6 h-6 rounded-full bg-red-500 text-white flex items-center justify-center lg:opacity-0 group-hover:opacity-100 transition-opacity"
                            >
                              <X size={14} />
                            </button>
                            {isFirstOverall && (
                              <span className="absolute bottom-1 left-1 px-2 py-0.5 rounded bg-[#193C06] text-white text-[10px] font-semibold">
                                Cover
                              </span>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      </div>
    )
  }


  const renderStep7 = () => (
    <div>
      <StepHeader icon={Contact} title="Contact Information" description="How should buyers reach you about this listing?" />

      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <TextField
            label="Contact Name"
            icon={User}
            type="text"
            name="contactName"
            value={formData.contactName}
            onChange={handleChange}
            placeholder="Your name"
          />
          <TextField
            label="Phone Number"
            icon={Phone}
            type="tel"
            name="contactPhone"
            value={formData.contactPhone}
            onChange={handleChange}
            placeholder="Your phone number"
          />
          <TextField
            label="Email Address"
            icon={Mail}
            type="email"
            name="contactEmail"
            value={formData.contactEmail}
            onChange={handleChange}
            placeholder="Your email address"
          />
          <SelectField
            label="Preferred Contact Time"
            icon={Clock}
            name="contactTime"
            value={formData.contactTime}
            onChange={handleChange}
            options={CONTACT_TIME_OPTIONS}
            placeholder="Select preferred time"
          />
        </div>
      </div>
    </div>
  )

  const renderStep8 = () => (
    <div>
      <StepHeader icon={BadgeCheck} title="Review & Submit" description="Double-check the details before this goes live" />

      <div className="space-y-6">
        {duplicates.length > 0 && (
          <div className="flex items-start gap-3 p-5 rounded-2xl border border-amber-200 bg-amber-50 text-amber-900">
            <AlertCircle size={20} className="text-amber-600 flex-shrink-0 mt-0.5" />
            <div className="text-sm min-w-0">
              <p className="font-semibold">You may have posted this property already</p>
              <p className="mt-1">You have {duplicates.length === 1 ? 'a listing' : 'listings'} in the same locality with the same bedrooms and almost the same price:</p>
              <ul className="mt-2 space-y-1">
                {duplicates.map((d) => (
                  <li key={d.id}>
                    <a href={`/listing/${d.id}`} target="_blank" rel="noopener noreferrer" className="font-semibold underline break-words">{d.title}</a>
                    {' '}({d.status === 'live' ? 'live on the site' : 'waiting for review'})
                  </li>
                ))}
              </ul>
              <p className="mt-2">If it is the same property, please edit that listing instead. The same property posted twice can be removed by our team. If it is a different one, you can go ahead.</p>
            </div>
          </div>
        )}
        <div className="bg-slate-50 rounded-2xl p-6">
          <h3 className="font-bold text-lg mb-3" style={{ color: NAVY }}>Property Summary</h3>
          <SummaryRow label="Listing For" value={listingFor && (isRent ? 'Rent / Lease' : 'Sale')} />
          <SummaryRow label="Property Type" value={selectedType && selectedType[0].toUpperCase() + selectedType.slice(1)} />
          <SummaryRow label="Subtype" value={formData.subType} />
          <SummaryRow label="Title" value={formData.title} />
          <SummaryRow label="Country" value={formData.country} />
          <SummaryRow label="PIN Code" value={formData.pincode} />
          <SummaryRow label="State" value={formData.state} />
          <SummaryRow label="District" value={formData.district} />
          <SummaryRow label="City" value={formData.city} />
          <SummaryRow label="Locality" value={formData.locality} />
          <SummaryRow label="Neighbourhood" value={formData.neighbourhood} />
          <SummaryRow label="Builder Name" value={formData.builderName} />
          <SummaryRow label="Society Name" value={formData.societyName} />
          <SummaryRow label="Tower/Block" value={formData.towerBlock} />
          <SummaryRow label="Floor No." value={formData.floorNumber} />
          <SummaryRow label="Total Floors" value={formData.totalFloors} />
          {isResidential && <SummaryRow label="Bedrooms" value={formData.bedrooms} />}
          <SummaryRow label="Bathrooms" value={formData.bathrooms} />
          <SummaryRow label="Balconies" value={formData.balconies} />
          <SummaryRow label="Study Room" value={formData.studyRoom} />
          <SummaryRow label="Pooja Room" value={formData.poojaRoom} />
          <SummaryRow label="Servant Room" value={formData.servantRoom} />
          <SummaryRow label="Parking Type" value={formData.parkingType} />
          <SummaryRow label="Furnishing" value={formData.furnishing} />
          <SummaryRow label="Facing" value={formData.facing} />
          <SummaryRow label="Possession" value={formData.possession} />
          <SummaryRow label="Ownership" value={formData.ownershipType} />
          <SummaryRow label="Construction Status" value={formData.constructionStatus} />
          <SummaryRow label="Super Area" value={formData.superArea} />
          <SummaryRow label="Built Up Area" value={formData.builtUpArea} />
          <SummaryRow label={isRent ? 'Monthly Rent' : 'Total Price'} value={formData.price && `₹${formData.price}${formData.priceNegotiable ? ' (Negotiable)' : ''}`} />
          {isRent && <SummaryRow label="Security Deposit" value={formData.securityDeposit && `₹${formData.securityDeposit}`} />}
          {isRent && <SummaryRow label="Available from" value={formData.availableFrom} />}
          {isRent && <SummaryRow label="Preferred tenants" value={(formData.preferredTenants || []).join(', ')} />}
          {isRent && <SummaryRow label="Shortest stay" value={formData.minimumLease && leaseLabel(formData.minimumLease)} />}
          <SummaryRow label="Price per Sq. Ft." value={formData.pricePerUnit} />
          <SummaryRow label="Maintenance per Sq. Ft." value={formData.maintenancePerSqFt} />
          <SummaryRow label="Power Connection" value={formData.powerConnection} />
          <SummaryRow label="Water Connection" value={formData.waterConnection} />
          <SummaryRow label="Posted By" value={formData.postedBy} />
          {!isRent && <SummaryRow label="Sale Type" value={formData.saleType} />}
        </div>

        {Object.values(images).flat().length > 0 && (
          <div className="bg-slate-50 rounded-2xl p-6">
            <h3 className="font-bold text-lg mb-4" style={{ color: NAVY }}>Uploaded Images ({Object.values(images).flat().length})</h3>
            <div className="space-y-4">
              {IMAGE_CATEGORIES.map((category) => {
                const categoryImages = images[category.id] || []
                if (categoryImages.length === 0) return null
                const CategoryIcon = category.icon
                return (
                  <div key={category.id}>
                    <div className="flex items-center gap-2 mb-2">
                      <CategoryIcon size={16} className="text-slate-600" />
                      <span className="text-sm font-semibold text-slate-700">{category.label} ({categoryImages.length})</span>
                    </div>
                    <div className="grid grid-cols-4 gap-2">
                      {categoryImages.map((image, index) => (
                        <img key={index} src={image} alt={`${category.label} ${index + 1}`} className="w-full h-20 object-cover rounded-lg" />
                      ))}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {selectedAmenities.length > 0 && (
          <div className="bg-slate-50 rounded-2xl p-6">
            <h3 className="font-bold text-lg mb-4" style={{ color: NAVY }}>Selected Amenities ({selectedAmenities.length})</h3>
            <div className="flex flex-wrap gap-2">
              {selectedAmenities.map((amenityId) => {
                const amenity = AMENITIES_OPTIONS.find(a => a.id === amenityId)
                return (
                  <span key={amenityId} className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-sm font-medium text-slate-700">
                    {amenity?.label}
                  </span>
                )
              })}
            </div>
          </div>
        )}

        {(documents.allotmentLetter || documents.maintenanceBill || documents.electricityBill) && (
          <div className="bg-slate-50 rounded-2xl p-6">
            <h3 className="font-bold text-lg mb-4" style={{ color: NAVY }}>Uploaded Documents</h3>
            <div className="space-y-2">
              {documents.allotmentLetter && <p className="text-sm text-green-600 font-medium">✓ Allotment Letter / Builder Buyer Agreement</p>}
              {documents.maintenanceBill && <p className="text-sm text-green-600 font-medium">✓ Latest Maintenance Bill</p>}
              {documents.electricityBill && <p className="text-sm text-green-600 font-medium">✓ Latest Electricity Bill</p>}
            </div>
          </div>
        )}

        <div className="bg-slate-50 rounded-2xl p-6">
          <h3 className="font-bold text-lg mb-4" style={{ color: NAVY }}>Contact Information</h3>
          <SummaryRow label="Contact Name" value={formData.contactName} />
          <SummaryRow label="Phone" value={formData.contactPhone} />
          <SummaryRow label="Email" value={formData.contactEmail} />
          <SummaryRow label="Preferred Time" value={formData.contactTime} />
        </div>

        <div className="flex items-start gap-3 p-4 rounded-xl bg-amber-50 border border-amber-200">
          <AlertCircle size={20} className="text-amber-600 flex-shrink-0 mt-0.5" />
          <p className="text-sm text-amber-800">
            By submitting this property, you agree to our Terms of Service and Privacy Policy. Your property will be reviewed by our team before being published.
          </p>
        </div>
      </div>
    </div>
  )

  const SummaryRow = ({ label, value }) => {
    if (!value) return null
    return (
      <div className="flex items-center justify-between py-2.5 border-b border-slate-100 last:border-0">
        <span className="text-slate-500 text-sm">{label}</span>
        <span className="font-semibold text-slate-800 text-sm text-right">{value}</span>
      </div>
    )
  }

  /* ---- Live listing preview sidebar ---- */
  const PreviewSidebar = () => {
    const allImages = Object.values(images).flat()
    const coverImage = allImages[0]
    
    return (
      <div className="lg:sticky lg:top-6 space-y-4">
        <div className="bg-white rounded-xl shadow-md border border-slate-200 overflow-hidden">
          <div className="relative aspect-[16/10] bg-slate-100">
            {coverImage ? (
              <img src={coverImage} alt="Cover preview" className="w-full h-full object-cover" />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center text-slate-300">
                <ImageOff size={32} />
                <span className="text-xs mt-1 text-slate-400">No photos</span>
              </div>
            )}
          </div>

          <div className="p-4">
            <div className="flex items-center gap-1.5 mb-2 flex-wrap">
              {selectedType && (
                <span className="px-2 py-0.5 rounded text-[10px] font-semibold text-white capitalize" style={{ backgroundColor: NAVY }}>
                  {selectedType}
                </span>
              )}
              {listingFor && (
                <span className="px-2 py-0.5 rounded text-[10px] font-semibold text-white" style={{ backgroundColor: BLUE }}>
                  {isRent ? 'For Rent' : 'For Sale'}
                </span>
              )}
              {formData.priceNegotiable && (
                <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-green-100 text-green-700">
                  Negotiable
                </span>
              )}
            </div>

            <h3 className="font-bold text-sm leading-tight mb-1.5 line-clamp-2" style={{ color: NAVY }}>
              {formData.title || 'Your property title will appear here'}
            </h3>
            <p className="text-slate-500 text-xs flex items-center gap-1 mb-3">
              <MapPin size={11} className="flex-shrink-0" />
              <span className="truncate">{[formData.locality, formData.city].filter(Boolean).join(', ') || 'Location not added yet'}</span>
            </p>

            <p className="text-lg font-bold mb-3" style={{ color: NAVY }}>
              {formData.price ? `₹${formData.price}${formData.priceUnit ? ` ${formData.priceUnit}` : ''}${isRent ? ' /mo' : ''}` : '₹ —'}
            </p>

            {(formData.bedrooms || formData.bathrooms || formData.superArea || formData.builtUpArea) && (
              <div className="flex items-center gap-3 text-xs text-slate-600 mb-3 pb-3 border-b border-slate-200 flex-wrap">
                {isResidential && formData.bedrooms && (
                  <span className="flex items-center gap-1"><Bed size={12} /> {formData.bedrooms}</span>
                )}
                {(isResidential || isCommercialOffice) && formData.bathrooms && (
                  <span className="flex items-center gap-1"><Bath size={12} /> {formData.bathrooms}</span>
                )}
                {(formData.superArea || formData.builtUpArea) && (
                  <span className="flex items-center gap-1"><Maximize size={12} /> {formData.superArea || formData.builtUpArea} sq.ft</span>
                )}
              </div>
            )}

            <div className="flex items-center justify-between text-xs mb-1">
              <span className="text-slate-500 font-medium">Listing strength</span>
              <span className="font-bold" style={{ color: NAVY }}>{completeness}%</span>
            </div>
            <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{ width: `${completeness}%`, backgroundColor: completeness === 100 ? '#16A34A' : BLUE }}
              />
            </div>
          </div>
        </div>

      
      </div>
    )
  }

  if (loadingListing || loadError) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center px-4">
        {loadError ? (
          <div className="text-center max-w-md">
            <h2 className="text-2xl font-bold mb-3" style={{ color: NAVY }}>This listing cannot be edited</h2>
            <p className="text-slate-500 mb-6">{loadError}</p>
            <button
              onClick={() => navigate(byTeam ? '/admin?tab=listings' : '/dashboard')}
              className="px-6 py-3 rounded-xl text-white font-semibold"
              style={{ backgroundColor: NAVY }}
            >
              Back to Dashboard
            </button>
          </div>
        ) : (
          <div className="w-10 h-10 rounded-full border-4 border-slate-200 border-t-[#1E88E5] animate-spin" />
        )}
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100 py-8 px-4 sm:px-6 lg:px-8">
      <style>{`
        @keyframes stepFadeIn { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: translateY(0); } }
        .step-fade { animation: stepFadeIn 0.35s ease-out; }
        select::-ms-expand { display: none; }
      `}</style>

      <div className="max-w-8xl mx-auto">
        {/* Header */}
        <div className="mb-8">
          <button
            onClick={() => navigate(byTeam ? '/admin?tab=listings' : '/dashboard')}
            className="flex items-center gap-2 text-slate-600 hover:text-slate-800 mb-4 transition-colors"
          >
            <ChevronLeft size={20} />
            Back to Dashboard
          </button>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="text-4xl font-bold mb-2" style={{ color: NAVY }}>{editId ? 'Edit Your Property' : 'Post Your Property'}</h1>
              <p className="text-slate-500">{editId ? 'Change what you need, then save on the last step' : 'Fill in the details to list your property on our platform'}</p>
            </div>
            <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold" style={{ backgroundColor: `${NAVY}0F`, color: NAVY }}>
              <ShieldCheck size={14} />
              Reviewed before it goes live
            </span>
          </div>
        </div>

        {byTeam && (
          <div className="flex items-start gap-3 px-5 py-4 mb-6 rounded-2xl border border-blue-200 bg-blue-50 text-[#1565C0] text-sm font-medium">
            <AlertCircle size={18} className="flex-shrink-0 mt-0.5" />
            You are editing another person&apos;s listing as admin. Your changes are saved at once, without a new review, and are recorded in the listing&apos;s history.
          </div>
        )}
        {wasLive && !byTeam && (
          <div className="flex items-start gap-3 px-5 py-4 mb-6 rounded-2xl border border-amber-200 bg-amber-50 text-amber-800 text-sm font-medium">
            <AlertCircle size={18} className="flex-shrink-0 mt-0.5" />
            This listing is live. After you save changes it is hidden until our team approves it again.
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Main column */}
          <div className="lg:col-span-2">
            {/* Progress Steps */}
            <div className="bg-white rounded-2xl shadow-sm border border-slate-100 px-4 sm:px-6 py-5 mb-6 overflow-x-auto">
              <div className="flex items-center justify-between mb-4 min-w-max sm:min-w-0">
                <span className="text-sm font-semibold text-slate-700">Step {step} of {STEPS.length} · {STEPS[step - 1].label}</span>
                <span className="text-sm font-semibold" style={{ color: NAVY }}>{progressPct}% complete</span>
              </div>
              <div className="flex items-center min-w-max sm:min-w-0">
                {STEPS.map((s, i) => {
                  const stepNum = i + 1
                  const isDone = step > stepNum
                  const isActive = step === stepNum
                  const Icon = s.icon
                  return (
                    <React.Fragment key={s.label}>
                      <div className="flex items-center flex-shrink-0">
                        <div
                          className={`w-10 h-10 rounded-full flex items-center justify-center font-semibold text-sm transition-all duration-200 ${
                            isDone || isActive ? 'text-white shadow-sm' : 'bg-slate-100 text-slate-400'
                          }`}
                          style={{ backgroundColor: isDone || isActive ? NAVY : undefined }}
                        >
                          {isDone ? <CheckCircle2 size={18} /> : <Icon size={16} />}
                        </div>
                        <span
                          className={`ml-2 text-sm font-medium whitespace-nowrap hidden sm:block ${
                            isActive ? 'text-slate-800' : 'text-slate-400'
                          }`}
                        >
                          {s.label}
                        </span>
                      </div>
                      {stepNum < STEPS.length && (
                        <div className="flex-1 mx-4 h-1 bg-slate-100 rounded-full min-w-[32px] overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{ width: step > stepNum ? '100%' : '0%', backgroundColor: NAVY }}
                          />
                        </div>
                      )}
                    </React.Fragment>
                  )
                })}
              </div>
            </div>

            {/* Form Card */}
            <div className="bg-white rounded-3xl shadow-xl p-6 sm:p-8">
              {error && (
                <div className="flex items-center gap-2 p-4 rounded-xl bg-red-50 text-red-600 mb-6">
                  <AlertCircle size={20} />
                  {error}
                </div>
              )}

              <form onSubmit={handleSubmit}>
                <div key={step} className="step-fade">
                  {step === 1 && renderStep1()}
                  {step === 2 && renderStep2()}
                  {step === 3 && renderStep3()}
                  {step === 4 && renderStep4()}
                  {step === 5 && renderStep5()}
                  {step === 6 && renderStep6()}
                  {step === 7 && renderStep7()}
                  {step === 8 && renderStep8()}
                </div>

                {/* Navigation Buttons */}
                {error && (
                  <p role="alert" className="flex items-start gap-2 mt-8 text-sm font-medium text-red-600">
                    <AlertCircle size={16} className="flex-shrink-0 mt-0.5" />
                    {error}
                  </p>
                )}
                <div className="flex items-center justify-between mt-8 pt-6 border-t border-slate-100">
                  {step > 1 ? (
                    <button
                      type="button"
                      onClick={handleBack}
                      className="flex items-center gap-2 px-6 py-3 rounded-xl border border-slate-200 text-slate-700 font-semibold hover:bg-slate-50 transition-colors"
                    >
                      <ChevronLeft size={20} />
                      Back
                    </button>
                  ) : (
                    <div />
                  )}

                  {/* Different keys make React create a new button for the last step. Without them the
                      same button turns into a submit button mid-click and the form is sent before the review. */}
                  {step < 8 ? (
                    <button
                      key="next"
                      type="button"
                      onClick={handleNext}
                      className="flex items-center gap-2 px-6 py-3 rounded-xl text-white font-semibold transition-all duration-200 hover:shadow-lg hover:-translate-y-0.5"
                      style={{ backgroundColor: NAVY }}
                    >
                      Next
                      <ArrowRight size={20} />
                    </button>
                  ) : (
                    <button
                      key="submit"
                      type="submit"
                      disabled={loading}
                      className="flex items-center gap-2 px-8 py-3 rounded-xl text-white font-semibold transition-all duration-200 hover:shadow-lg hover:-translate-y-0.5 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:translate-y-0"
                      style={{ backgroundColor: NAVY }}
                    >
                      {loading ? 'Saving...' : editId ? 'Save Changes' : 'Submit Property'}
                      {!loading && <CheckCircle2 size={20} />}
                    </button>
                  )}
                </div>
              </form>
            </div>
          </div>

          {/* Sidebar */}
          <div className="lg:col-span-1">
            <PreviewSidebar />
          </div>
        </div>
      </div>
    </div>
  )
}

// Custom scrollbar styles
const style = document.createElement('style')
style.textContent = `
  .custom-scrollbar::-webkit-scrollbar {
    width: 8px;
  }
  .custom-scrollbar::-webkit-scrollbar-track {
    background: #f1f5f9;
    border-radius: 4px;
  }
  .custom-scrollbar::-webkit-scrollbar-thumb {
    background: #cbd5e1;
    border-radius: 4px;
  }
  .custom-scrollbar::-webkit-scrollbar-thumb:hover {
    background: #94a3b8;
  }
`
if (typeof document !== 'undefined') {
  document.head.appendChild(style)
}

// /post-property creates a listing; /post-property?edit=<id> edits one.
// The key gives each its own fresh form.
const PostProperty = () => {
  const [searchParams] = useSearchParams()
  const editId = searchParams.get('edit')
  return <PostPropertyForm key={editId || 'new'} editId={editId} />
}

export default PostProperty
