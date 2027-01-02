import React, { createContext, useContext, useState, useEffect, useCallback } from 'react'
import { Link } from 'react-router-dom'
import { Heart, X } from 'lucide-react'
import api from '../lib/api'
import { useAuth } from './AuthContext'
import { AppContext } from './AppContext'

const ShortlistContext = createContext(null)

export const useShortlist = () => useContext(ShortlistContext)

/* A visitor's saved listings live on their own device until they sign in (F9.1). */
const GUEST_KEY = 'nnb_guest_shortlist'
export const GUEST_LIMIT = 30
const isId = (id) => typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id)
const readGuest = () => {
  try {
    const list = JSON.parse(localStorage.getItem(GUEST_KEY) || '[]')
    return Array.isArray(list) ? list.filter(isId).slice(0, GUEST_LIMIT) : []
  } catch {
    return [] // private window, or storage switched off
  }
}
const writeGuest = (list) => {
  try {
    if (list.length) localStorage.setItem(GUEST_KEY, JSON.stringify(list))
    else localStorage.removeItem(GUEST_KEY)
  } catch { /* the hearts still work until the page is closed */ }
}

// Remembers which listings a person saved, so every heart on the site agrees.
// Signed in: the list is kept in the account. Not signed in: it is kept on this device,
// and joins the account's list the moment the person signs in.
export const ShortlistProvider = ({ children }) => {
  const { user } = useAuth()
  const { openSignup } = useContext(AppContext)
  const [ids, setIds] = useState(() => new Set(readGuest()))
  const [error, setError] = useState('')
  const [tip, setTip] = useState(null) // { text, signIn } shown for a few seconds
  const userId = user?.id

  const say = (message) => {
    setError(message)
    setTimeout(() => setError(''), 4000)
  }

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
      say(err.message)
    }
  }, [])

  useEffect(() => {
    if (!userId) {
      setIds(new Set(readGuest()))
      return undefined
    }
    let cancelled = false
    const guest = readGuest()
    const load = guest.length ? api.post('/me/shortlist/merge', { ids: guest }) : api.get('/me/shortlist/ids')
    load
      .then((res) => {
        if (cancelled) return
        setIds(new Set(res.ids))
        if (guest.length) {
          writeGuest([])
          if (res.added > 0) {
            setTip({ text: `${res.added} saved ${res.added === 1 ? 'property was' : 'properties were'} added to your shortlist.`, link: '/account' })
            setTimeout(() => setTip(null), 7000)
          }
        }
      })
      // The device list is kept, so it is tried again at the next visit
      .catch(() => { if (!cancelled) setIds(new Set()) })
    return () => { cancelled = true }
  }, [userId])

  // Another tab of the same visitor saved or removed something
  useEffect(() => {
    if (userId) return undefined
    const onStorage = (e) => { if (e.key === GUEST_KEY) setIds(new Set(readGuest())) }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [userId])

  const toggle = useCallback((id) => {
    if (userId) return change(id, !ids.has(id))
    const now = readGuest()
    if (now.includes(id)) {
      const next = now.filter((x) => x !== id)
      writeGuest(next)
      setIds(new Set(next))
      return undefined
    }
    if (now.length >= GUEST_LIMIT) {
      setTip({ text: `You can save ${GUEST_LIMIT} properties without an account. Sign in to save more.`, signIn: true })
      setTimeout(() => setTip(null), 7000)
      return undefined
    }
    const next = [...now, id]
    writeGuest(next)
    setIds(new Set(next))
    setTip({ text: 'Saved on this device. Sign in to keep it on every device.', signIn: true, link: '/saved' })
    setTimeout(() => setTip(null), 7000)
    return undefined
  }, [userId, ids, change])

  return (
    <ShortlistContext.Provider value={{ ids, isSaved: (id) => ids.has(id), toggle, count: ids.size, guest: !userId }}>
      {children}
      {error && (
        <div role="alert" className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[70] px-5 py-3 rounded-xl bg-slate-900 text-white text-sm font-medium shadow-xl max-w-[90vw]">
          {error}
        </div>
      )}
      {tip && !error && (
        <div role="status" className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[70] w-max max-w-[92vw] pl-4 pr-2 py-2.5 rounded-xl bg-slate-900 text-white text-sm shadow-xl flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="inline-flex items-center gap-2"><Heart size={15} className="fill-red-500 text-red-500 flex-shrink-0" />{tip.text}</span>
          <span className="inline-flex items-center gap-3 ml-auto">
            {tip.link && <Link to={tip.link} onClick={() => setTip(null)} className="font-semibold underline underline-offset-2">{tip.link === '/saved' ? 'See saved' : 'Open shortlist'}</Link>}
            {tip.signIn && <button type="button" onClick={() => { setTip(null); openSignup('login') }} className="font-semibold underline underline-offset-2">Sign in</button>}
            <button type="button" onClick={() => setTip(null)} aria-label="Close" className="p-1.5 rounded-lg hover:bg-white/10"><X size={15} /></button>
          </span>
        </div>
      )}
    </ShortlistContext.Provider>
  )
}
