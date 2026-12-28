import React, { useState, useEffect } from 'react'
import { Routes, Route, useLocation } from 'react-router-dom'
import Home from './pages/Home'
import Navbar from './components/Navbar'
import Header from './components/Header'
import Footer from './components/Footer'
import Signup from './components/Signup'
import AppContextProvider from './context/AppContext'
import { AuthProvider } from './context/AuthContext'
import { ShortlistProvider } from './context/ShortlistContext'
import Account from './pages/Account'
import About from './pages/About'
import Contact from './pages/Contact'
import Career from './pages/Career'
import Blog from './pages/Blog'
import Filter from './pages/Filter'
import Auth from './pages/Auth'
import Insight from './pages/Insight'
import Dashboard from './pages/Dashboard'
import PostProperty from './pages/PostProperty'
import BlogDetail from './pages/BlogDetail'
import Legal from './pages/Legal'
import NotFound from './pages/NotFound'
import ResetPassword from './pages/ResetPassword'
import ProtectedRoute, { LISTER_ROLES, STAFF_ROLES } from './components/ProtectedRoute'
import Admin from './pages/Admin'
import PropertyPage from './pages/PropertyPage'

const App = () => {
  const location = useLocation()
  const [showNavbar, setShowNavbar] = useState(false)
  const isHomePage = location.pathname === '/'

  // Routes that should not show Navbar and Footer
  const noNavFooterRoutes = ['/auth', '/reset-password', '/dashboard', '/post-property', '/admin']
  const noFooterRoutes = ['/auth', '/reset-password', '/dashboard', '/post-property', '/admin', '/insight']
  const shouldShowNavFooter = !noNavFooterRoutes.includes(location.pathname)
  const shouldShowFooter = !noFooterRoutes.includes(location.pathname)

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
        <div>
          {isHomePage && <Header />}
          {shouldShowNavFooter && <Navbar showNavbar={showNavbar || !isHomePage} />}
          <main>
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
              <Route path="/dashboard" element={<ProtectedRoute roles={LISTER_ROLES}><Dashboard /></ProtectedRoute>} />
              <Route path="/post-property" element={<ProtectedRoute roles={LISTER_ROLES}><PostProperty /></ProtectedRoute>} />
              <Route path="/account" element={<ProtectedRoute><Account /></ProtectedRoute>} />
              <Route path="/admin" element={<ProtectedRoute roles={STAFF_ROLES}><Admin /></ProtectedRoute>} />
              <Route path="/privacy" element={<Legal type="privacy" />} />
              <Route path="/terms" element={<Legal type="terms" />} />
              <Route path="/cookies" element={<Legal type="cookies" />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </main>
          {shouldShowFooter && <Footer />}
          {shouldShowFooter && <Signup />}
        </div>
        </ShortlistProvider>
      </AppContextProvider>
    </AuthProvider>
  )
}

export default App
