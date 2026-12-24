import React, { createContext, useContext, useState, useEffect, useCallback } from 'react'
import api from '../lib/api'

const AuthContext = createContext(null)

export const useAuth = () => {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}

// Adds a generated avatar when the user has not uploaded a photo
const withAvatar = (user) => ({
  ...user,
  avatar: user.avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(user.name)}&background=152420&color=fff`,
})

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)

  // Ask the server who is signed in. The login cookie is httpOnly, so the
  // browser sends it automatically and JavaScript never sees it.
  useEffect(() => {
    let cancelled = false
    localStorage.removeItem('user') // left over from the old mock login
    api
      .get('/auth/me')
      .then((data) => {
        if (!cancelled) setUser(withAvatar(data.user))
      })
      .catch(() => {
        if (!cancelled) setUser(null)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  // Call after a successful /auth/login or /auth/register with the user from the API
  const login = useCallback((userData) => {
    setUser(withAvatar(userData))
  }, [])

  const logout = useCallback(async () => {
    setUser(null)
    try {
      await api.post('/auth/logout')
    } catch {
      // Already signed out locally; nothing else to do
    }
  }, [])

  const value = {
    user,
    login,
    logout,
    loading,
    isAuthenticated: !!user,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
