import React, { useState } from 'react'
import { Link, useParams, useNavigate } from 'react-router-dom'
import { getPGById, getSimilarPGs } from '../data/pg'
import {
  MapPin,
  Building2,
  Star,
  Phone,
  Mail,
  Share2,
  Heart,
  CheckCircle2,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  Car,
  Users,
  Wifi,
  Camera,
  Zap,
  Sparkles,
  Navigation,
  School,
  ShoppingBag,
  Hospital,
  TrainFront,
  User,
  Send,
  Calendar,
  Utensils,
  WashingMachine,
  AirVent,
  BedDouble,
  Wallet,
  Clock,
  MessageCircle,
} from 'lucide-react'

const NAVY = '#193C06'
const BLUE = '#1E88E5'

const AMENITY_ICONS = {
  wifi: Wifi,
  food: Utensils,
  housekeeping: Sparkles,
  laundry: WashingMachine,
  ac: AirVent,
  power: Zap,
  cctv: Camera,
  security: ShieldCheck,
  parking: Car,
}

const NEARBY_ICONS = {
  school: School,
  hospital: Hospital,
  shopping: ShoppingBag,
  metro: TrainFront,
}

const StatCard = ({ icon: Icon, label, value }) => (
  <div className="flex items-center gap-3 px-4 py-3.5 rounded-xl bg-slate-50 border border-slate-100">
    <span className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0" style={{ backgroundColor: 'rgba(30,136,229,0.1)' }}>
      <Icon size={17} style={{ color: BLUE }} />
    </span>
    <div className="min-w-0">
      <div className="font-bold text-sm leading-tight truncate" style={{ color: NAVY }}>{value}</div>
      <div className="text-slate-500 text-xs leading-tight truncate">{label}</div>
    </div>
  </div>
)

const SectionCard = ({ title, eyebrow, children }) => (
  <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6 sm:p-7">
    {eyebrow && <span className="text-xs font-bold tracking-wider uppercase" style={{ color: BLUE }}>{eyebrow}</span>}
    <h2 className="text-xl sm:text-2xl font-bold mt-1 mb-5" style={{ color: NAVY }}>{title}</h2>
    {children}
  </div>
)

const ChevronDivider = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
    <path d="M9 6l6 6-6 6" />
  </svg>
)

const PGDetail = () => {
  const { id } = useParams()
  const navigate = useNavigate()
  const pg = getPGById(Number(id))
  const [activeImage, setActiveImage] = useState(0)
  const [isSaved, setIsSaved] = useState(false)
  const [selectedRoom, setSelectedRoom] = useState(0)

  if (!pg) {
    return (
      <div className="w-full min-h-screen bg-slate-50 flex items-center justify-center pt-20">
        <div className="text-center">
          <h2 className="text-2xl font-bold text-slate-800 mb-4">PG Not Found</h2>
          <button
            onClick={() => navigate('/')}
            className="px-6 py-3 rounded-lg text-white font-semibold bg-[#193C06] hover:bg-[#0f2604] transition-colors"
          >
            Go to Home
          </button>
        </div>
      </div>
    )
  }

  const similar = getSimilarPGs(pg.id)
  const room = pg.roomTypes[selectedRoom] || pg.roomTypes[0]

  const goToImage = (dir) => {
    setActiveImage((prev) => {
      const next = prev + dir
      if (next < 0) return pg.images.length - 1
      if (next >= pg.images.length) return 0
      return next
    })
  }

  return (
    <div className="w-full bg-slate-50 pt-20">
      {/* ---- Breadcrumb ---- */}
      <div className="bg-white border-b border-slate-100">
        <div className="max-w-8xl mx-auto px-4 sm:px-6 lg:px-8 py-3.5">
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <Link to="/" className="hover:text-[#1E88E5] transition-colors duration-150">Home</Link>
            <ChevronDivider />
            <Link to="/filter" className="hover:text-[#1E88E5] transition-colors duration-150">PG / Co-Living</Link>
            <ChevronDivider />
            <span className="font-medium" style={{ color: NAVY }}>{pg.name}</span>
          </div>
        </div>
      </div>

      {/* ---- Gallery ---- */}
      <div className="max-w-8xl mx-auto px-4 sm:px-6 lg:px-8 pt-6">
        <div className="grid grid-cols-1 lg:grid-cols-[1.6fr_1fr] gap-3 rounded-2xl overflow-hidden">
          <div className="relative h-[280px] sm:h-[420px] rounded-2xl overflow-hidden group">
            <img src={pg.images[activeImage]} alt={pg.name} className="w-full h-full object-cover" />
            <button
              onClick={() => goToImage(-1)}
              className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 flex items-center justify-center rounded-full bg-white/80 hover:bg-white shadow-md transition-all duration-200 opacity-0 group-hover:opacity-100"
              aria-label="Previous image"
            >
              <ChevronLeft size={18} style={{ color: NAVY }} />
            </button>
            <button
              onClick={() => goToImage(1)}
              className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 flex items-center justify-center rounded-full bg-white/80 hover:bg-white shadow-md transition-all duration-200 opacity-0 group-hover:opacity-100"
              aria-label="Next image"
            >
              <ChevronRight size={18} style={{ color: NAVY }} />
            </button>
            <span className="absolute top-3 left-3 px-3 py-1 rounded-full text-xs font-bold text-white" style={{ backgroundColor: BLUE }}>
              {pg.status}
            </span>
            <span className="absolute bottom-3 right-3 px-3 py-1.5 rounded-lg text-xs font-semibold bg-black/50 text-white flex items-center gap-1.5">
              <Camera size={13} />
              {activeImage + 1} / {pg.images.length}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 h-[280px] sm:h-[420px]">
            {pg.images.slice(1, 5).map((img, i) => (
              <button key={img} onClick={() => setActiveImage(i + 1)} className="relative rounded-xl overflow-hidden h-full">
                <img src={img} alt={`${pg.name} view ${i + 2}`} className="w-full h-full object-cover hover:scale-105 transition-transform duration-300" />
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ---- Title + quick actions ---- */}
      <div className="max-w-8xl mx-auto px-4 sm:px-6 lg:px-8 pt-6">
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6 sm:p-7">
          <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-5">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 mb-2">
                <h1 className="text-2xl sm:text-3xl font-bold" style={{ color: NAVY }}>{pg.name}</h1>
                <span className="flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold" style={{ backgroundColor: 'rgba(245,158,11,0.12)', color: '#B45309' }}>
                  <Star size={12} fill="#B45309" />
                  {pg.rating} <span className="font-normal">({pg.reviewCount})</span>
                </span>
                {pg.verified && (
                  <span className="flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-700">
                    <ShieldCheck size={12} />
                    Verified
                  </span>
                )}
              </div>
              <p className="text-slate-500 text-sm mb-3">{pg.tagline}</p>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-slate-500">
                <span className="flex items-center gap-1.5">
                  <MapPin size={14} className="text-slate-400" />
                  {pg.location}
                </span>
                <span className="flex items-center gap-1.5">
                  <Building2 size={14} className="text-slate-400" />
                  {pg.operator}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-3 flex-shrink-0">
              <button
                onClick={() => setIsSaved((s) => !s)}
                className="w-11 h-11 flex items-center justify-center rounded-full border border-slate-200 hover:bg-slate-50 transition-colors duration-200"
                aria-label="Save PG"
              >
                <Heart size={18} fill={isSaved ? '#EF4444' : 'none'} style={{ color: isSaved ? '#EF4444' : '#64748B' }} />
              </button>
              <button className="w-11 h-11 flex items-center justify-center rounded-full border border-slate-200 hover:bg-slate-50 transition-colors duration-200" aria-label="Share PG">
                <Share2 size={18} className="text-slate-500" />
              </button>
              <div className="text-right">
                <p className="text-2xl font-bold" style={{ color: NAVY }}>{pg.price}</p>
                <p className="text-slate-400 text-xs">Deposit: {pg.deposit}</p>
              </div>
            </div>
          </div>

          {/* Quick facts */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mt-6 pt-6 border-t border-slate-100">
            <StatCard icon={Users} label="For" value={pg.gender} />
            <StatCard icon={User} label="Suited for" value={pg.suitedFor} />
            <StatCard icon={Utensils} label="Food" value={pg.food} />
            <StatCard icon={BedDouble} label="Total beds" value={pg.totalBeds} />
            <StatCard icon={Calendar} label="Available" value={pg.availableFrom} />
            <StatCard icon={Clock} label="Notice period" value={pg.noticePeriod} />
          </div>
        </div>
      </div>

      {/* ---- Main grid: content + sticky sidebar ---- */}
      <div className="max-w-8xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left — main content */}
          <div className="lg:col-span-2 space-y-6">
            <SectionCard eyebrow="Overview" title="About this PG">
              <p className="text-slate-600 leading-relaxed">{pg.description}</p>
            </SectionCard>

            {/* Room types */}
            <SectionCard eyebrow="Rooms & Rent" title="Choose your room type">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {pg.roomTypes.map((r, i) => {
                  const active = i === selectedRoom
                  return (
                    <button
                      key={r.type}
                      type="button"
                      onClick={() => setSelectedRoom(i)}
                      className="text-left p-4 rounded-xl border transition-all duration-200 hover:shadow-md"
                      style={{
                        borderColor: active ? BLUE : '#E2E8F0',
                        backgroundColor: active ? 'rgba(30,136,229,0.06)' : '#fff',
                      }}
                    >
                      <div className="flex items-center justify-between mb-3">
                        <span className="w-9 h-9 rounded-lg flex items-center justify-center" style={{ backgroundColor: 'rgba(30,136,229,0.1)' }}>
                          <BedDouble size={17} style={{ color: BLUE }} />
                        </span>
                        <span className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${r.available > 0 ? 'bg-emerald-100 text-emerald-700' : 'bg-red-50 text-red-600'}`}>
                          {r.available > 0 ? `${r.available} beds left` : 'Full'}
                        </span>
                      </div>
                      <p className="font-bold text-sm" style={{ color: NAVY }}>{r.type}</p>
                      <p className="text-xs text-slate-500 mb-3">{r.occupancy}</p>
                      <p className="text-lg font-bold" style={{ color: NAVY }}>
                        {r.rent} <span className="text-xs font-normal text-slate-400">/ bed / month</span>
                      </p>
                      <p className="text-xs text-slate-400 mt-1 flex items-center gap-1">
                        <Wallet size={11} />
                        Deposit {r.deposit}
                      </p>
                    </button>
                  )
                })}
              </div>
            </SectionCard>

            {/* Amenities */}
            <SectionCard eyebrow="Amenities" title="What's included">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                {pg.amenitiesDetailed.map((a) => {
                  const Icon = AMENITY_ICONS[a.icon] || CheckCircle2
                  return (
                    <div key={a.label} className="flex items-center gap-3 px-3 py-3 rounded-xl bg-slate-50 border border-slate-100">
                      <span className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0" style={{ backgroundColor: 'rgba(25,60,6,0.08)' }}>
                        <Icon size={16} style={{ color: NAVY }} />
                      </span>
                      <span className="text-sm font-medium text-slate-700">{a.label}</span>
                    </div>
                  )
                })}
              </div>
            </SectionCard>

            {/* House rules */}
            <SectionCard eyebrow="Good to know" title="House rules">
              <div>
                {pg.houseRules.map((rule) => (
                  <div key={rule.label} className="flex items-center justify-between py-3.5 border-b border-slate-50 last:border-b-0">
                    <span className="text-sm text-slate-500">{rule.label}</span>
                    <span className="text-sm font-semibold text-right" style={{ color: NAVY }}>{rule.value}</span>
                  </div>
                ))}
              </div>
            </SectionCard>

            {/* Location */}
            <SectionCard eyebrow="Location" title="Location & connectivity">
              <div className="rounded-xl overflow-hidden border border-slate-100 h-64 mb-5">
                <iframe
                  title={`${pg.name} location`}
                  className="w-full h-full"
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                  src={`https://www.google.com/maps?q=${pg.coordinates}&z=14&output=embed`}
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                {pg.nearby.map((n) => {
                  const Icon = NEARBY_ICONS[n.icon] || Navigation
                  return (
                    <div key={n.label} className="flex items-center gap-3">
                      <span className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0" style={{ backgroundColor: 'rgba(30,136,229,0.1)' }}>
                        <Icon size={16} style={{ color: BLUE }} />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-700 truncate">{n.label}</p>
                        <p className="text-xs text-slate-400">{n.distance} away</p>
                      </div>
                    </div>
                  )
                })}
              </div>
            </SectionCard>

            {/* Similar PGs */}
            {similar.length > 0 && (
              <div>
                <h2 className="text-xl sm:text-2xl font-bold mb-5" style={{ color: NAVY }}>Similar PGs and co-living spaces</h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
                  {similar.map((p) => (
                    <Link
                      key={p.id}
                      to={`/pg/${p.id}`}
                      onClick={() => { setActiveImage(0); setSelectedRoom(0); window.scrollTo(0, 0) }}
                      className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden hover:shadow-lg hover:-translate-y-1 transition-all duration-300 group"
                    >
                      <div className="relative h-36 overflow-hidden">
                        <img src={p.image} alt={p.name} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" />
                        <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full text-[11px] font-bold text-white" style={{ backgroundColor: BLUE }}>
                          {p.status}
                        </span>
                      </div>
                      <div className="p-4">
                        <h3 className="font-bold text-sm mb-1" style={{ color: NAVY }}>{p.name}</h3>
                        <p className="text-xs text-slate-500 flex items-center gap-1 mb-2">
                          <MapPin size={11} />
                          {p.location}
                        </p>
                        <p className="font-bold text-sm" style={{ color: NAVY }}>{p.price}</p>
                      </div>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right — sticky sidebar */}
          <div className="lg:col-span-1">
            <div className="sticky top-6 space-y-6">
              {/* Enquiry form */}
              <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6">
                <h3 className="font-bold text-lg mb-1" style={{ color: NAVY }}>Book a bed or visit</h3>
                <p className="text-slate-500 text-sm mb-4">Share your details and the PG owner will call you back.</p>

                <div className="flex items-center justify-between px-4 py-3 rounded-xl bg-slate-50 border border-slate-100 mb-4">
                  <div>
                    <p className="text-xs text-slate-400">Selected room</p>
                    <p className="text-sm font-bold" style={{ color: NAVY }}>{room.type}</p>
                  </div>
                  <p className="text-base font-bold" style={{ color: BLUE }}>{room.rent}<span className="text-xs font-normal text-slate-400"> /mo</span></p>
                </div>

                <form className="space-y-3" onSubmit={(e) => e.preventDefault()}>
                  <div className="flex items-center gap-2.5 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 focus-within:border-[#1E88E5] transition-colors duration-200">
                    <User size={15} className="text-slate-400 flex-shrink-0" />
                    <input type="text" placeholder="Your name" className="flex-1 min-w-0 bg-transparent text-sm text-slate-700 placeholder-slate-400 focus:outline-none" />
                  </div>
                  <div className="flex items-center gap-2.5 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 focus-within:border-[#1E88E5] transition-colors duration-200">
                    <Phone size={15} className="text-slate-400 flex-shrink-0" />
                    <input type="tel" placeholder="Phone number" className="flex-1 min-w-0 bg-transparent text-sm text-slate-700 placeholder-slate-400 focus:outline-none" />
                  </div>
                  <div className="flex items-center gap-2.5 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 focus-within:border-[#1E88E5] transition-colors duration-200">
                    <Mail size={15} className="text-slate-400 flex-shrink-0" />
                    <input type="email" placeholder="Email address" className="flex-1 min-w-0 bg-transparent text-sm text-slate-700 placeholder-slate-400 focus:outline-none" />
                  </div>
                  <div className="flex items-center gap-2.5 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 focus-within:border-[#1E88E5] transition-colors duration-200">
                    <Calendar size={15} className="text-slate-400 flex-shrink-0" />
                    <input type="date" aria-label="Move-in date" className="flex-1 min-w-0 bg-transparent text-sm text-slate-700 focus:outline-none" />
                  </div>

                  <button
                    type="submit"
                    className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-lg text-white text-sm font-semibold transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg"
                    style={{ backgroundColor: BLUE }}
                  >
                    Request Callback
                    <Send size={14} />
                  </button>
                </form>

                <div className="grid grid-cols-2 gap-3 mt-4">
                  <button className="flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors duration-200">
                    <MessageCircle size={14} />
                    WhatsApp
                  </button>
                  <button className="flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors duration-200">
                    <Calendar size={14} />
                    Site Visit
                  </button>
                </div>
              </div>

              {/* Safety note */}
              <div className="rounded-2xl p-6" style={{ background: `linear-gradient(120deg, ${NAVY}, #2E5C10)` }}>
                <span className="w-11 h-11 rounded-xl flex items-center justify-center mb-4 bg-white/10">
                  <ShieldCheck size={20} className="text-white" />
                </span>
                <h3 className="text-white font-bold text-base mb-2">Visit before you pay</h3>
                <p className="text-white/80 text-sm leading-relaxed">
                  Always see the room in person and get a receipt before paying any deposit or token amount.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default PGDetail
