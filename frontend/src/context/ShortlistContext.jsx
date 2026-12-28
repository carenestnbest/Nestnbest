import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react'
import api from '../lib/api'
import { useAuth } from './AuthContext'
import { AppContext } from './AppContext'

const ShortlistContext = createContext(null)

export const useShortlist = () => useContext(ShortlistContext)

// Remembers which listings the signed-in person saved, so every heart on the site agrees.
// A visitor who taps a heart is asked to sign in, and the listing is saved right after.
export const ShortlistProvider = ({ children }) => {
  const { user } = useAuth()
  const { openSignup } = useContext(AppContext)
  const [ids, setIds] = useState(() => new Set())
  const [error, setError] = useState('')
  const pending = useRef(null)
  const userId = user?.id

  const change = useCallback(async (id, save) => {
    const apply = (on) => setIds((current) => {
      const next = new Set(current)
      if (on) next.add(id)
      else next.delete(id)
      return next
    })
    apply(save) // shown at once; undone below if the server refuses
    setError('')
    try {
      if (save) await api.put(`/me/shortlist/${id}`)
      else await api.delete(`/me/shortlist/${id}`)
    } catch (err) {
      apply(!save)
      setError(err.message)
      setTimeout(() => setError(''), 4000)
    }
  }, [])

  useEffect(() => {
    if (!userId) {
      setIds(new Set())
      return undefined
    }
    let cancelled = false
    api
      .get('/me/shortlist/ids')
      .then((res) => {
        if (cancelled) return
        setIds(new Set(res.ids))
        if (pending.current) {
          change(pending.current, true)
          pending.current = null
        }
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [userId, change])

  const toggle = useCallback((id) => {
    if (!userId) {
      pending.current = id
      openSignup('login')
      return
    }
    change(id, !ids.has(id))
  }, [userId, ids, change, openSignup])

  return (
    <ShortlistContext.Provider value={{ ids, isSaved: (id) => ids.has(id), toggle, count: ids.size }}>
      {children}
      {error && (
        <div role="alert" className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[70] px-5 py-3 rounded-xl bg-slate-900 text-white text-sm font-medium shadow-xl max-w-[90vw]">
          {error}
        </div>
      )}
    </ShortlistContext.Provider>
  )
}
