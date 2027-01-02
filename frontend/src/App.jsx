import React, { useState, useEffect, lazy, Suspense } from 'react'
import ErrorBoundary from './components/ErrorBoundary'
import AnnouncementBar from './components/AnnouncementBar'
import FeedbackButton from './components/FeedbackButton'
import HelpAssistant from './components/HelpAssistant'
import TwoStepPrompt from './components/TwoStepPrompt'
import { Routes, Route, useLocation } from 'react-router-dom'
import Home from './pages/Home'
import Navbar from './components/Navbar'
import Header from './components/Header'
import Footer from './components/Footer'
import Signup from './components/Signup'
import AppContextProvider from './context/AppContext'
import { AuthProvider } from './context/AuthContext'
import { ShortlistProvider } from './context/ShortlistContext'
import Filter from './pages/Filter'
import ProtectedRoute, { LISTER_ROLES, STAFF_ROLES } from './components/ProtectedRoute'
import PropertyPage from './pages/PropertyPage'
import { useRouteSeo } from './lib/seo'

// Pages most visitors never open are downloaded only when needed, so the first page loads faster
const Account = lazy(() => import('./pages/Account'))
const Compare = lazy(() => import('./pages/Compare'))
const SharedShortlist = lazy(() => import('./pages/SharedShortlist'))
const GuestShortlist = lazy(() => import('./pages/GuestShortlist'))
const Projects = lazy(() => import('./pages/Projects'))
const ProjectPage = lazy(() => import('./pages/ProjectPage'))
const About = lazy(() => import('./pages/About'))
const Contact = lazy(() => import('./pages/Contact'))
const Career = lazy(() => import('./pages/Career'))
const Blog = lazy(() => import('./pages/Blog'))
const Auth = lazy(() => import('./pages/Auth'))
const Insight = lazy(() => import('./pages/Insight'))
const Help = lazy(() => import('./pages/Help'))
const Checklist = lazy(() => import('./pages/Checklist'))
const Area = lazy(() => import('./pages/Area'))
const Lister = lazy(() => import('./pages/Lister'))
const Unsubscribe = lazy(() => import('./pages/Unsubscribe'))
const Dashboard = lazy(() => import('./pages/Dashboard'))
const PostProperty = lazy(() => import('./pages/PostProperty'))
const BlogDetail = lazy(() => import('./pages/BlogDetail'))
const Legal = lazy(() => import('./pages/Legal'))
const NotFound = lazy(() => import('./pages/NotFound'))
const ResetPassword = lazy(() => import('./pages/ResetPassword'))
const Admin = lazy(() => import('./pages/Admin'))

const PageLoading = () => (
  <div className="w-full min-h-screen bg-slate-50 flex items-center justify-center">
    <div className="w-10 h-10 rounded-full border-4 border-slate-200 border-t-[#1E88E5] animate-spin" />
  </div>
)

const App = () => {
  const location = useLocation()
  useRouteSeo(location.pathname)
  const [showNavbar, setShowNavbar] = useState(false)
  const isHomePage = location.pathname === '/'

  // Routes that should not show Navbar and Footer
  const noNavFooterRoutes = ['/auth', '/reset-password', '/dashboard', '/post-property', '/admin']
  const noFooterRoutes = ['/auth', '/reset-password', '/dashboard', '/post-property', '/admin']
  const shouldShowNavFooter = !noNavFooterRoutes.includes(location.pathname)
  const shouldShowFooter = !noFooterRoutes.includes(location.pathname)
  // The Feedback tab and the Help button are for every public page, which are the pages with a footer
  const showHelpers = shouldShowFooter

  useEffect(() => {
    if (!isHomePage || !shouldShowNavFooter) {
      setShowNavbar(true)
      return
    }

    const handleScroll = () => {
      const headerHeight = 400 // Height of Header component (hero + search bar)
      setShowNavbar(window.scrollY > headerHeight)
    }

    window.addEventListener('scroll', handleScroll)
    handleScroll() // Check initial scroll position

    return () => window.removeEventListener('scroll', handleScroll)
  }, [isHomePage, shouldShowNavFooter])

  // A new page opens at its top, not where the last page was scrolled to
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [location.pathname])

  return (
    <AuthProvider>
      <AppContextProvider>
        <ShortlistProvider>
        {/* The announcement strip, when there is one, pushes everything down by its height */}
        <div style={{ paddingTop: shouldShowNavFooter ? 'var(--announce-h, 0px)' : undefined }}>
          <AnnouncementBar show={shouldShowNavFooter} />
          <TwoStepPrompt />
          {isHomePage && <Header />}
          {shouldShowNavFooter && <Navbar showNavbar={showNavbar || !isHomePage} />}
          <main>
            <ErrorBoundary key={location.pathname}>
            <Suspense fallback={<PageLoading />}>
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/about" element={<About />} />
              <Route path="/contact" element={<Contact />} />
              <Route path="/career" element={<Career />} />
              <Route path="/blog" element={<Blog />} />
              <Route path="/blog/:slug" element={<BlogDetail />} />
              <Route path="/filter" element={<Filter />} />
              <Route path="/listing/:id" element={<PropertyPage />} />
              <Route path="/property/:id" element={<PropertyPage />} />
              <Route path="/land/:id" element={<PropertyPage />} />
              <Route path="/commercial/:id" element={<PropertyPage />} />
              <Route path="/industrial/:id" element={<PropertyPage />} />
              <Route path="/pg/:id" element={<PropertyPage />} />
              <Route path="/auth" element={<Auth />} />
              <Route path="/reset-password" element={<ResetPassword />} />
              <Route path="/insight" element={<Insight />} />
              <Route path="/help" element={<Help />} />
              <Route path="/checklist" element={<Checklist />} />
              <Route path="/lister/:id" element={<Lister />} />
              <Route path="/unsubscribe" element={<Unsubscribe />} />
              <Route path="/property-in/:city" element={<Area />} />
              <Route path="/property-in/:city/:locality" element={<Area />} />
              <Route path="/property-in/:city/for/:kind" element={<Area />} />
              <Route path="/property-in/:city/:locality/for/:kind" element={<Area />} />
              <Route path="/dashboard" element={<ProtectedRoute roles={LISTER_ROLES}><Dashboard /></ProtectedRoute>} />
              <Route path="/post-property" element={<ProtectedRoute roles={LISTER_ROLES}><PostProperty /></ProtectedRoute>} />
              <Route path="/projects" element={<Projects />} />
              <Route path="/project/:id" element={<ProjectPage />} />
              <Route path="/compare" element={<Compare />} />
              <Route path="/shortlist/:token" element={<SharedShortlist />} />
              <Route path="/saved" element={<GuestShortlist />} />
              <Route path="/account" element={<ProtectedRoute><Account /></ProtectedRoute>} />
              <Route path="/admin" element={<ProtectedRoute roles={STAFF_ROLES}><Admin /></ProtectedRoute>} />
              <Route path="/privacy" element={<Legal type="privacy" />} />
              <Route path="/terms" element={<Legal type="terms" />} />
              <Route path="/cookies" element={<Legal type="cookies" />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
            </Suspense>
            </ErrorBoundary>
          </main>
          {shouldShowFooter && <Footer />}
          {shouldShowFooter && <Signup />}
          {showHelpers && <FeedbackButton />}
          {showHelpers && <HelpAssistant />}
        </div>
        </ShortlistProvider>
      </AppContextProvider>
    </AuthProvider>
  )
}

export default App
