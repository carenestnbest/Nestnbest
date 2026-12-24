import React from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

// Roles that can list properties and use the lister dashboard
export const LISTER_ROLES = ['owner', 'builder', 'consultant', 'admin']

// Roles that can open the admin panel
export const STAFF_ROLES = ['admin', 'moderator']

// Where each role lands after signing in
export const homeFor = (role) => (STAFF_ROLES.includes(role) ? '/admin' : LISTER_ROLES.includes(role) ? '/dashboard' : '/')

// Wrap any route that needs a signed-in user.
//   <ProtectedRoute>...</ProtectedRoute>                      any signed-in user
//   <ProtectedRoute roles={LISTER_ROLES}>...</ProtectedRoute> only these roles
// Visitors are sent to /auth (and returned afterwards); signed-in users
// without the right role are sent to the home page.
const ProtectedRoute = ({ children, roles }) => {
  const { user, isAuthenticated, loading } = useAuth()
  const location = useLocation()

  if (loading) {
    return (
      <div className="w-full min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="w-10 h-10 rounded-full border-4 border-slate-200 border-t-[#1E88E5] animate-spin" />
      </div>
    )
  }

  if (!isAuthenticated) {
    return <Navigate to="/auth" replace state={{ from: location.pathname }} />
  }

  if (roles && !roles.includes(user.role)) {
    return <Navigate to="/" replace />
  }

  return children
}

export default ProtectedRoute
