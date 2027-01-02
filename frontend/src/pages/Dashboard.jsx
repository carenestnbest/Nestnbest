import React, { useState, useEffect } from 'react'
import BuyerRequests from '../components/BuyerRequests'
import BulkUpload from '../components/BulkUpload'
import QualityMeter, { QualityBar } from '../components/QualityMeter'
import { useNavigate, useLocation, useSearchParams, Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import api, { fileUrl } from '../lib/api'
import { propertyLink } from '../lib/search'
import ListingDetails from '../components/ListingDetails'
import VisitHours from '../components/VisitHours'
import ListingStats from '../components/ListingStats'
import ListingPapers from '../components/ListingPapers'
import LeadsInbox from '../components/LeadsInbox'
import VisitsList from '../components/VisitsList'
import ProjectsManager from '../components/ProjectsManager'
import NotificationBell from '../components/NotificationBell'
import {
  Home,
  Building2,
  Briefcase,
  Plus,
  Eye,
  Edit,
  Trash2,
  TrendingUp,
  Users,
  Phone,
  Mail,
  LogOut,
  UserCog,
  ClipboardList,
  Menu,
  X,
  Search,
  Filter,
  Calendar,
  MapPin,
  IndianRupee,
  Star,
  Building,
  Factory,
  CalendarDays,
  FileSpreadsheet,
  PauseCircle,
  PlayCircle,
} from 'lucide-react'

const NAVY = '#193C06'
const BLUE = '#1E88E5'

const PROPERTY_TYPES = [
  { id: 'residential', label: 'Residential', icon: Home },
  { id: 'commercial', label: 'Commercial', icon: Building2 },
  { id: 'land', label: 'Land', icon: MapPin },
  { id: 'industrial', label: 'Industrial', icon: Factory },
  { id: 'pg', label: 'PG / Co-living', icon: Users },
]

const STATUS_COLORS = {
  active: 'bg-emerald-100 text-emerald-700',
  pending: 'bg-amber-100 text-amber-700',
  sold: 'bg-slate-100 text-slate-700',
  inactive: 'bg-red-100 text-red-700',
}

// How each listing status from the API is shown on the dashboard
const STATUS_VIEW = {
  live: { status: 'active', label: 'Live' },
  in_review: { status: 'pending', label: 'In review' },
  draft: { status: 'pending', label: 'Draft' },
  rejected: { status: 'inactive', label: 'Rejected' },
  expired: { status: 'inactive', label: 'Expired' },
  paused: { status: 'pending', label: 'Paused' },
  sold: { status: 'sold', label: 'Sold' },
  rented: { status: 'sold', label: 'Rented' },
}

// Turns a listing from the API into the shape the cards below use
const toCard = (p) => ({
  id: p.id,
  title: p.title,
  type: p.category,
  location: p.location,
  price: p.priceDisplay,
  status: (STATUS_VIEW[p.status] || STATUS_VIEW.in_review).status,
  statusLabel: (STATUS_VIEW[p.status] || STATUS_VIEW.in_review).label,
  rejectionReason: p.rejectionReason,
  apiStatus: p.status,
  expiresAt: p.expiresAt,
  listingFor: p.listingFor,
  full: p,
  views: p.views,
  inquiries: p.enquiries || 0, // buyers who sent an enquiry or opened the phone number
  postedDate: new Date(p.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }),
  image: fileUrl(p.coverThumb || p.coverImage),
})

// Whole days until a live listing expires; null when it has no expiry date
const daysLeft = (expiresAt) => (expiresAt ? Math.max(0, Math.ceil((new Date(expiresAt) - Date.now()) / 86_400_000)) : null)

const Dashboard = () => {
  const navigate = useNavigate()
  const location = useLocation()
  const { user, logout } = useAuth()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  // The open screen lives in the address (/dashboard?tab=leads) so a refresh or the back button keeps it
  const [params, setParams] = useSearchParams()
  const tabParam = params.get('tab')
  // Projects and bulk upload are for builders and consultants: anyone else who types that address
  // gets their normal list of listings, not a screen the server would refuse to serve
  const isBusiness = ['builder', 'consultant', 'admin'].includes(user?.role)
  const allowedTabs = ['leads', 'visits', 'requests', ...(isBusiness ? ['projects', 'bulk'] : [])]
  const selectedTab = allowedTabs.includes(tabParam) || PROPERTY_TYPES.some((t) => t.id === tabParam) ? tabParam : 'all'
  const [searchQuery, setSearchQuery] = useState('')
  const [properties, setProperties] = useState([])

  const [loadingProperties, setLoadingProperties] = useState(true)
  const [loadError, setLoadError] = useState('')
  // 'posted' or 'edited' when the post form has just sent the owner here
  const [notice, setNotice] = useState(location.state?.success ? (location.state.edited ? 'edited' : 'posted') : '')

  // Forget the message in the browser history, so refreshing the page does not show it again
  useEffect(() => {
    if (location.state?.success) navigate(location.pathname, { replace: true, state: null })
  }, [location, navigate])

  // Goes up when listings were added elsewhere on this page (bulk upload), so the list is read again
  const [listingsVersion, setListingsVersion] = useState(0)
  // Load the signed-in lister's own listings
  useEffect(() => {
    let cancelled = false
    api
      .get('/properties/mine')
      .then((data) => {
        if (!cancelled) setProperties(data.properties.map(toCard))
      })
      .catch((err) => {
        if (!cancelled) setLoadError(err.message)
      })
      .finally(() => {
        if (!cancelled) setLoadingProperties(false)
      })
    return () => {
      cancelled = true
    }
  }, [listingsVersion])

  // Opens a screen from the side menu; on phones the menu closes afterwards
  const openTab = (id) => {
    setParams(id === 'all' ? {} : { tab: id })
    setSidebarOpen(false)
    window.scrollTo(0, 0)
  }

  const handleLogout = () => {
    logout()
    navigate('/')
  }

  const [viewing, setViewing] = useState(null)

  // Visit requests still waiting for a reply, shown as a badge in the menu
  const [waitingVisits, setWaitingVisits] = useState(0)
  useEffect(() => {
    let cancelled = false
    api.get('/visits/received').then((res) => { if (!cancelled) setWaitingVisits(res.waiting) }).catch(() => {})
    return () => { cancelled = true }
  }, [])

  const changeStatus = async (property, action, question) => {
    if (!window.confirm(question)) return
    setNotice('')
    try {
      const { property: updated } = await api.post(`/properties/${property.id}/status`, { action })
      setProperties((current) => current.map((p) => (p.id === updated.id ? { ...toCard(updated), inquiries: p.inquiries } : p)))
    } catch (err) {
      window.alert(err.message)
    }
  }

  const handleDeleteProperty = async (id) => {
    if (!window.confirm('Are you sure you want to delete this property? This cannot be undone.')) return
    try {
      await api.delete(`/properties/${id}`)
      setProperties((current) => current.filter((p) => p.id !== id))
    } catch (err) {
      window.alert(err.message)
    }
  }

  const filteredProperties = properties.filter((property) => {
    const matchesTab = selectedTab === 'all' || property.type === selectedTab
    const matchesSearch = property.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
                         property.location.toLowerCase().includes(searchQuery.toLowerCase())
    return matchesTab && matchesSearch
  })

  const stats = {
    total: properties.length,
    active: properties.filter((p) => p.status === 'active').length,
    pending: properties.filter((p) => p.status === 'pending').length,
    sold: properties.filter((p) => p.status === 'sold').length,
    views: properties.reduce((sum, p) => sum + p.views, 0),
    inquiries: properties.reduce((sum, p) => sum + p.inquiries, 0),
  }

  const getTypeIcon = (type) => {
    const typeObj = PROPERTY_TYPES.find((t) => t.id === type)
    return typeObj ? typeObj.icon : Building
  }

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Mobile Header */}
      <div className="lg:hidden bg-white border-b border-slate-200 px-4 py-4 flex items-center justify-between sticky top-0 z-50">
        <div className="flex items-center gap-3">
          <button onClick={() => setSidebarOpen(true)} className="p-2 rounded-lg hover:bg-slate-100">
            <Menu size={24} />
          </button>
          <h1 className="text-xl font-bold" style={{ color: NAVY }}>Dashboard</h1>
        </div>
        <div className="flex items-center gap-3">
          <NotificationBell />
          <img src={user?.avatar} alt={user?.name} className="w-10 h-10 rounded-full" />
        </div>
      </div>

      <div className="flex">
        {/* Sidebar */}
        <aside
          className={`fixed inset-y-0 left-0 z-50 w-72 bg-white border-r border-slate-200 transform transition-transform duration-300 ease-in-out lg:translate-x-0 lg:static lg:inset-auto ${
            sidebarOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <div className="flex flex-col h-full">
            {/* Sidebar Header */}
            <div className="p-6 border-b border-slate-100">
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-2xl font-bold" style={{ color: NAVY }}>Dashboard</h2>
                <button onClick={() => setSidebarOpen(false)} className="lg:hidden p-2 rounded-lg hover:bg-slate-100">
                  <X size={24} />
                </button>
              </div>
              <div className="flex items-center gap-3">
                <img src={user?.avatar} alt={user?.name} className="w-12 h-12 rounded-full" />
                <div className="min-w-0">
                  <p className="font-semibold text-slate-800 truncate">{user?.name}</p>
                  <p className="text-sm text-slate-500 capitalize">{user?.role}</p>
                </div>
              </div>
            </div>

            {/* Sidebar Navigation */}
            <nav className="flex-1 p-4 space-y-2 overflow-y-auto">
              <button
                onClick={() => openTab('all')}
                className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all duration-200 ${
                  selectedTab === 'all' ? 'bg-[#193C06]/10 text-[#193C06]' : 'hover:bg-slate-100 text-slate-700'
                }`}
              >
                <Building size={20} />
                <span className="font-medium">All Properties</span>
              </button>

              <button
                onClick={() => openTab('leads')}
                className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all duration-200 ${
                  selectedTab === 'leads' ? 'bg-[#193C06]/10 text-[#193C06]' : 'hover:bg-slate-100 text-slate-700'
                }`}
              >
                <Users size={20} />
                <span className="font-medium">Leads</span>
                {stats.inquiries > 0 && (
                  <span className="ml-auto min-w-[22px] h-[22px] px-1.5 rounded-full text-[11px] font-bold text-white flex items-center justify-center" style={{ backgroundColor: BLUE }}>
                    {stats.inquiries}
                  </span>
                )}
              </button>

              <button
                onClick={() => openTab('visits')}
                className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all duration-200 ${
                  selectedTab === 'visits' ? 'bg-[#193C06]/10 text-[#193C06]' : 'hover:bg-slate-100 text-slate-700'
                }`}
              >
                <CalendarDays size={20} />
                <span className="font-medium">Visits</span>
                {waitingVisits > 0 && (
                  <span className="ml-auto min-w-[22px] h-[22px] px-1.5 rounded-full text-[11px] font-bold text-white flex items-center justify-center" style={{ backgroundColor: BLUE }}>
                    {waitingVisits}
                  </span>
                )}
              </button>

              <button
                onClick={() => openTab('requests')}
                className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all duration-200 ${
                  selectedTab === 'requests' ? 'bg-[#193C06]/10 text-[#193C06]' : 'hover:bg-slate-100 text-slate-700'
                }`}
              >
                <ClipboardList size={20} />
                <span className="font-medium">Buyer requests</span>
              </button>

              {['builder', 'consultant', 'admin'].includes(user?.role) && (
                <button
                  onClick={() => openTab('projects')}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all duration-200 ${
                    selectedTab === 'projects' ? 'bg-[#193C06]/10 text-[#193C06]' : 'hover:bg-slate-100 text-slate-700'
                  }`}
                >
                  <Building size={20} />
                  <span className="font-medium">Projects</span>
                </button>
              )}

              {['builder', 'consultant', 'admin'].includes(user?.role) && (
                <button
                  onClick={() => openTab('bulk')}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all duration-200 ${
                    selectedTab === 'bulk' ? 'bg-[#193C06]/10 text-[#193C06]' : 'hover:bg-slate-100 text-slate-700'
                  }`}
                >
                  <FileSpreadsheet size={20} />
                  <span className="font-medium">Bulk upload</span>
                </button>
              )}

              <div className="pt-4 pb-2">
                <p className="px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider">Property Type</p>
              </div>

              {PROPERTY_TYPES.map((type) => {
                const Icon = type.icon
                return (
                  <button
                    key={type.id}
                    onClick={() => openTab(type.id)}
                    className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all duration-200 ${
                      selectedTab === type.id ? 'bg-[#193C06]/10 text-[#193C06]' : 'hover:bg-slate-100 text-slate-700'
                    }`}
                  >
                    <Icon size={20} />
                    <span className="font-medium">{type.label}</span>
                  </button>
                )
              })}
            </nav>

            {/* Sidebar Footer */}
            <div className="p-4 border-t border-slate-100">
              {['admin', 'moderator'].includes(user?.role) && (
                <button
                  onClick={() => navigate('/admin')}
                  className="w-full flex items-center gap-3 px-4 py-3 mb-1 rounded-xl text-white transition-all duration-200 hover:shadow-lg"
                  style={{ backgroundColor: NAVY }}
                >
                  <Users size={20} />
                  <span className="font-medium">Open Admin Panel</span>
                </button>
              )}
              {/* Builders and consultants have a public page with their listings and reviews */}
              {['builder', 'consultant'].includes(user?.role) && (
                <Link
                  to={`/lister/${user.id}`}
                  className="w-full flex items-center gap-3 px-4 py-3 mb-1 rounded-xl text-slate-600 hover:bg-slate-100 transition-all duration-200"
                >
                  <Star size={20} />
                  <span className="font-medium">My public page and reviews</span>
                </Link>
              )}
              <Link
                to="/account?tab=profile"
                className="w-full flex items-center gap-3 px-4 py-3 mb-1 rounded-xl text-slate-600 hover:bg-slate-100 transition-all duration-200"
              >
                <UserCog size={20} />
                <span className="font-medium">My profile and settings</span>
              </Link>
              <button
                onClick={handleLogout}
                className="w-full flex items-center gap-3 px-4 py-3 rounded-xl text-red-600 hover:bg-red-50 transition-all duration-200"
              >
                <LogOut size={20} />
                <span className="font-medium">Logout</span>
              </button>
            </div>
          </div>
        </aside>

        {/* Overlay */}
        {sidebarOpen && (
          <div
            className="fixed inset-0 bg-black/50 z-40 lg:hidden"
            onClick={() => setSidebarOpen(false)}
          />
        )}

        {/* Main Content */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 min-h-screen">
          <div className="hidden lg:flex justify-end -mt-2 mb-2"><NotificationBell /></div>
          {/* Stats Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4 mb-8">
            <div className="bg-white rounded-2xl p-5 border border-slate-100 shadow-sm">
              <div className="flex items-center gap-3 mb-2">
                <span className="w-10 h-10 rounded-lg flex items-center justify-center" style={{ backgroundColor: 'rgba(25,60,6,0.1)' }}>
                  <Building size={18} style={{ color: NAVY }} />
                </span>
                <span className="text-slate-500 text-sm">Total</span>
              </div>
              <p className="text-2xl font-bold" style={{ color: NAVY }}>{stats.total}</p>
            </div>

            <div className="bg-white rounded-2xl p-5 border border-slate-100 shadow-sm">
              <div className="flex items-center gap-3 mb-2">
                <span className="w-10 h-10 rounded-lg flex items-center justify-center bg-emerald-100">
                  <TrendingUp size={18} className="text-emerald-600" />
                </span>
                <span className="text-slate-500 text-sm">Active</span>
              </div>
              <p className="text-2xl font-bold text-emerald-600">{stats.active}</p>
            </div>

            <div className="bg-white rounded-2xl p-5 border border-slate-100 shadow-sm">
              <div className="flex items-center gap-3 mb-2">
                <span className="w-10 h-10 rounded-lg flex items-center justify-center bg-amber-100">
                  <Calendar size={18} className="text-amber-600" />
                </span>
                <span className="text-slate-500 text-sm">Pending</span>
              </div>
              <p className="text-2xl font-bold text-amber-600">{stats.pending}</p>
            </div>

            <div className="bg-white rounded-2xl p-5 border border-slate-100 shadow-sm">
              <div className="flex items-center gap-3 mb-2">
                <span className="w-10 h-10 rounded-lg flex items-center justify-center bg-slate-100">
                  <Star size={18} className="text-slate-600" />
                </span>
                <span className="text-slate-500 text-sm">Sold</span>
              </div>
              <p className="text-2xl font-bold text-slate-600">{stats.sold}</p>
            </div>

            <div className="bg-white rounded-2xl p-5 border border-slate-100 shadow-sm">
              <div className="flex items-center gap-3 mb-2">
                <span className="w-10 h-10 rounded-lg flex items-center justify-center" style={{ backgroundColor: 'rgba(30,136,229,0.1)' }}>
                  <Eye size={18} style={{ color: BLUE }} />
                </span>
                <span className="text-slate-500 text-sm">Views</span>
              </div>
              <p className="text-2xl font-bold" style={{ color: BLUE }}>{stats.views.toLocaleString()}</p>
            </div>

            <button type="button" onClick={() => openTab('leads')} className="bg-white rounded-2xl p-5 border border-slate-100 shadow-sm text-left transition-all duration-200 hover:shadow-lg hover:-translate-y-0.5">
              <div className="flex items-center gap-3 mb-2">
                <span className="w-10 h-10 rounded-lg flex items-center justify-center bg-purple-100">
                  <Users size={18} className="text-purple-600" />
                </span>
                <span className="text-slate-500 text-sm">Leads</span>
              </div>
              <p className="text-2xl font-bold text-purple-600">{stats.inquiries}</p>
            </button>
          </div>

          {selectedTab === 'leads' ? <LeadsInbox /> : selectedTab === 'visits' ? <VisitsList side="lister" onCount={setWaitingVisits} /> : selectedTab === 'projects' ? <ProjectsManager /> : selectedTab === 'requests' ? <BuyerRequests /> : selectedTab === 'bulk' ? <BulkUpload onAdded={() => setListingsVersion((n) => n + 1)} /> : (
            <>
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold" style={{ color: NAVY }}>
                {selectedTab === 'all' ? 'All Properties' : PROPERTY_TYPES.find((t) => t.id === selectedTab)?.label}
              </h1>
              <p className="text-slate-500 mt-1">Manage your property listings</p>
            </div>
            <button
              onClick={() => navigate('/post-property')}
              className="flex items-center gap-2 px-6 py-3 rounded-xl text-white font-semibold transition-all duration-200 hover:shadow-lg"
              style={{ backgroundColor: NAVY }}
            >
              <Plus size={20} />
              Add Property
            </button>
          </div>

          {/* Search Bar */}
          <div className="mb-6">
            <div className="relative">
              <Search size={20} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search properties by name or location..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-12 pr-4 py-4 rounded-xl border border-slate-200 focus:border-[#1E88E5] focus:ring-2 focus:ring-[#1E88E5]/20 outline-none transition-all duration-200"
              />
            </div>
          </div>

          {notice && (
            <div className="flex items-start justify-between gap-4 px-5 py-4 mb-6 rounded-2xl border border-emerald-200 bg-emerald-50 text-emerald-800">
              <p className="text-sm font-medium">
                {notice === 'edited' ? 'Your changes were saved.' : 'Your property was submitted.'} It is now in review and will go live once it is approved.
              </p>
              <button onClick={() => setNotice('')} className="text-sm font-semibold hover:underline flex-shrink-0">Dismiss</button>
            </div>
          )}

          {loadError && (
            <div className="px-5 py-4 mb-6 rounded-2xl border border-red-200 bg-red-50 text-red-700 text-sm font-medium">
              Could not load your properties: {loadError}
            </div>
          )}

          {/* Properties Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
            {filteredProperties.map((property) => {
              const TypeIcon = getTypeIcon(property.type)
              return (
                <div key={property.id} className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden hover:shadow-lg transition-all duration-300">
                  <div className="relative h-48 overflow-hidden">
                    {property.image ? (
                      <img src={property.image} alt={property.title} className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center bg-slate-100 text-slate-400">
                        <TypeIcon size={36} />
                        <span className="text-xs mt-2">No photo added</span>
                      </div>
                    )}
                    <span className={`absolute top-3 left-3 px-3 py-1 rounded-full text-xs font-semibold ${STATUS_COLORS[property.status]}`}>
                      {property.statusLabel}
                    </span>
                  </div>

                  <div className="p-5">
                    <div className="flex items-center gap-2 mb-2">
                      <TypeIcon size={16} className="text-slate-400" />
                      <span className="text-xs text-slate-500 capitalize">{property.type}</span>
                    </div>
                    <h3 className="font-bold text-lg mb-2" style={{ color: NAVY }}>{property.title}</h3>
                    <div className="flex items-center gap-1.5 text-sm text-slate-500 mb-3">
                      <MapPin size={14} />
                      {property.location}
                    </div>
                    <div className="flex items-center justify-between mb-4">
                      <p className="text-xl font-bold" style={{ color: NAVY }}>{property.price}</p>
                      <p className="text-xs text-slate-400">{property.postedDate}</p>
                    </div>

                    {property.rejectionReason && (
                      <div className="px-3 py-2.5 mb-4 rounded-lg border border-red-200 bg-red-50 text-xs text-red-700">
                        <span className="font-semibold">Not approved:</span> {property.rejectionReason}
                      </div>
                    )}

                    {!['sold', 'rented'].includes(property.apiStatus) && <QualityBar property={property.full} onClick={() => setViewing(property.full)} />}
                    <button
                      type="button"
                      onClick={() => setViewing(property.full)}
                      title="See the last 30 days"
                      className="grid grid-cols-3 gap-2 w-full mb-4 pt-4 border-t border-slate-100 rounded-b-lg hover:bg-slate-50 transition-colors"
                    >
                      <div className="text-center">
                        <p className="text-lg font-bold" style={{ color: BLUE }}>{property.views}</p>
                        <p className="text-xs text-slate-400">Views</p>
                      </div>
                      <div className="text-center">
                        <p className="text-lg font-bold text-purple-600">{property.inquiries}</p>
                        <p className="text-xs text-slate-400">Inquiries</p>
                      </div>
                      <div className="text-center">
                        <p className="text-lg font-bold text-emerald-600">
                          {property.statusLabel}
                        </p>
                        <p className="text-xs text-slate-400">Status</p>
                      </div>
                    </button>

                    {property.apiStatus === 'live' && (
                      <button
                        onClick={() => changeStatus(
                          property,
                          property.listingFor === 'rent' ? 'mark_rented' : 'mark_sold',
                          `Mark this property as ${property.listingFor === 'rent' ? 'rented' : 'sold'}? Buyers will no longer see it.`,
                        )}
                        className="w-full px-4 py-2.5 mb-2 rounded-lg text-white text-sm font-semibold transition-all duration-200 hover:shadow-lg"
                        style={{ backgroundColor: NAVY }}
                      >
                        {property.listingFor === 'rent' ? 'Mark as rented' : 'Mark as sold'}
                      </button>
                    )}
                    {!['sold', 'rented'].includes(property.apiStatus) && <VisitHours property={property.full} />}
                    {property.apiStatus === 'live' && (
                      <button
                        data-pause
                        onClick={() => changeStatus(property, 'pause', 'Pause this listing? Buyers will not see it until you resume it. Your photos, leads and views are kept.')}
                        className="w-full px-4 py-2.5 mb-2 rounded-lg border border-slate-200 text-slate-700 text-sm font-semibold hover:bg-slate-50 transition-colors inline-flex items-center justify-center gap-2"
                      >
                        <PauseCircle size={16} />
                        Pause listing
                      </button>
                    )}
                    {property.apiStatus === 'paused' && (
                      <>
                        <p className="mb-2 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-xs font-medium text-amber-800">
                          Paused: buyers cannot see this listing. Resume it when the property is available again. No new review is needed unless you edit it.
                        </p>
                        <button
                          data-resume
                          onClick={() => changeStatus(property, 'resume', 'Show this listing to buyers again?')}
                          className="w-full px-4 py-2.5 mb-2 rounded-lg text-white text-sm font-semibold transition-all duration-200 hover:shadow-lg inline-flex items-center justify-center gap-2"
                          style={{ backgroundColor: NAVY }}
                        >
                          <PlayCircle size={16} />
                          Resume listing
                        </button>
                      </>
                    )}
                    {property.apiStatus === 'live' && daysLeft(property.expiresAt) !== null && daysLeft(property.expiresAt) <= 10 && (
                      <p className="mb-2 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-xs font-medium text-amber-800">
                        Expires in {daysLeft(property.expiresAt)} {daysLeft(property.expiresAt) === 1 ? 'day' : 'days'}. You can renew it after that with one click.
                      </p>
                    )}
                    {property.apiStatus === 'expired' && (
                      <>
                        <p className="mb-2 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-xs font-medium text-amber-800">
                          This listing has expired and buyers cannot see it. Still available? Renew it.
                        </p>
                        <button
                          onClick={() => changeStatus(property, 'renew', 'Renew this listing? It will be live again for 60 days.')}
                          className="w-full px-4 py-2.5 mb-2 rounded-lg text-white text-sm font-semibold transition-all duration-200 hover:shadow-lg"
                          style={{ backgroundColor: NAVY }}
                        >
                          Renew for 60 days
                        </button>
                      </>
                    )}
                    {['sold', 'rented'].includes(property.apiStatus) && (
                      <button
                        onClick={() => changeStatus(property, 'relist', 'Put this property back on the market? It will be reviewed again before it goes live.')}
                        className="w-full px-4 py-2.5 mb-2 rounded-lg border border-slate-200 text-slate-700 text-sm font-semibold hover:bg-slate-50 transition-colors"
                      >
                        Put back on the market
                      </button>
                    )}

                    <div className="flex gap-2">
                      <button
                        onClick={() => setViewing(property.full)}
                        className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 text-slate-700 font-medium hover:bg-slate-50 transition-colors"
                      >
                        <Eye size={16} />
                        View
                      </button>
                      {!['sold', 'rented'].includes(property.apiStatus) && (
                        <button
                          onClick={() => navigate(`/post-property?edit=${property.id}`)}
                          className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 text-slate-700 font-medium hover:bg-slate-50 transition-colors"
                        >
                          <Edit size={16} />
                          Edit
                        </button>
                      )}
                      <button
                        onClick={() => handleDeleteProperty(property.id)}
                        className="flex items-center justify-center px-4 py-2.5 rounded-lg border border-red-200 text-red-600 font-medium hover:bg-red-50 transition-colors"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>

          {!loadingProperties && !loadError && filteredProperties.length === 0 && (
            <div className="text-center py-16">
              <Building size={64} className="mx-auto text-slate-300 mb-4" />
              <h3 className="text-xl font-semibold text-slate-600 mb-2">No properties found</h3>
              <p className="text-slate-400 mb-6">Get started by adding your first property</p>
              <button
                onClick={() => navigate('/post-property')}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl text-white font-semibold transition-all duration-200 hover:shadow-lg"
                style={{ backgroundColor: NAVY }}
              >
                <Plus size={20} />
                Add Your First Property
              </button>
            </div>
          )}
            </>
          )}

          {viewing && (
            <div className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto p-4 sm:p-8">
              <div className="fixed inset-0 bg-black/50" onClick={() => setViewing(null)} />
              <div className="relative w-full max-w-4xl bg-white rounded-2xl shadow-2xl">
                <div className="flex items-start justify-between gap-4 p-6 border-b border-slate-100">
                  <div className="min-w-0">
                    <span className="text-xs font-bold tracking-wider uppercase" style={{ color: BLUE }}>Your listing</span>
                    <h2 className="text-xl sm:text-2xl font-bold mt-1" style={{ color: NAVY }}>{viewing.title}</h2>
                    <p className="flex items-center gap-1.5 text-sm text-slate-500 mt-2"><MapPin size={14} />{viewing.location}</p>
                    <a href={propertyLink(viewing)} target="_blank" rel="noreferrer" className="inline-block mt-2 text-sm font-semibold hover:underline" style={{ color: BLUE }}>
                      {viewing.status === 'live' ? 'Open the page buyers see' : 'Preview the page buyers will see'}
                    </a>
                  </div>
                  <button onClick={() => setViewing(null)} aria-label="Close" className="p-2 rounded-lg hover:bg-slate-100 flex-shrink-0">
                    <X size={22} />
                  </button>
                </div>
                <div className="p-6 space-y-6">
                  <ListingStats propertyId={viewing.id} />
                  {!['sold', 'rented'].includes(viewing.status) && <ListingPapers propertyId={viewing.id} mode="lister" />}
                  {!['sold', 'rented'].includes(viewing.status) && <QualityMeter property={viewing} />}
                  <ListingDetails property={viewing} />
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  )
}

export default Dashboard
