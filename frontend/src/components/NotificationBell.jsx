import React, { useState, useEffect, useRef, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bell, CheckCheck } from 'lucide-react'
import api from '../lib/api'
import { useAuth } from '../context/AuthContext'

const NAVY = '#193C06'
const BLUE = '#1E88E5'
const EVERY = 60_000 // look for new notifications once a minute

const ago = (date) => {
  const minutes = Math.floor((Date.now() - new Date(date).getTime()) / 60000)
  if (minutes < 1) return 'Just now'
  if (minutes < 60) return `${minutes} min ago`
  if (minutes < 60 * 24) return `${Math.floor(minutes / 60)} h ago`
  if (minutes < 60 * 24 * 7) return `${Math.floor(minutes / (60 * 24))} d ago`
  return new Date(date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
}

// The bell in the header: new enquiries, visit updates, listing decisions, saved-search matches.
// Shown only to signed-in people. `align` is the side the list opens towards.
const NotificationBell = ({ align = 'right', className = '' }) => {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [data, setData] = useState({ notifications: [], unread: 0 })
  const [failed, setFailed] = useState(false)
  // On a phone the list is pinned across the screen just under the bell; null on wider screens
  const [phoneTop, setPhoneTop] = useState(null)
  const box = useRef(null)
  const userId = user?.id

  const load = useCallback(() => {
    api
      .get('/me/notifications')
      .then((res) => { setData(res); setFailed(false) })
      .catch(() => setFailed(true))
  }, [])

  useEffect(() => {
    if (!userId) return undefined
    load()
    const timer = setInterval(() => { if (!document.hidden) load() }, EVERY)
    const onFocus = () => load()
    window.addEventListener('focus', onFocus)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', onFocus)
    }
  }, [userId, load])

  // Close on a click outside or the Escape key
  useEffect(() => {
    if (!open) return undefined
    const onDown = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false) }
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  if (!user) return null

  const markRead = (body, change) => {
    setData((current) => change(current)) // shown at once
    api.post('/me/notifications/read', body).then((res) => setData((current) => ({ ...current, unread: res.unread }))).catch(() => load())
  }
  const openOne = (n) => {
    if (!n.read) markRead({ ids: [n.id] }, (c) => ({ ...c, unread: Math.max(0, c.unread - 1), notifications: c.notifications.map((x) => (x.id === n.id ? { ...x, read: true } : x)) }))
    setOpen(false)
    if (n.link) navigate(n.link)
  }
  const readAll = () => markRead({ all: true }, (c) => ({ ...c, unread: 0, notifications: c.notifications.map((x) => ({ ...x, read: true })) }))

  return (
    <div className={`relative ${className}`} ref={box}>
      <button
        type="button"
        onClick={() => {
          if (!open) {
            load()
            setPhoneTop(window.innerWidth < 640 ? Math.round(box.current.getBoundingClientRect().bottom + 8) : null)
          }
          setOpen((now) => !now)
        }}
        aria-label={data.unread > 0 ? `Notifications, ${data.unread} unread` : 'Notifications'}
        aria-expanded={open}
        className="relative w-9 h-9 flex items-center justify-center rounded-full border border-gray-300 text-gray-700 hover:border-[#193C06] hover:text-[#193C06] transition-colors bg-white"
      >
        <Bell size={16} />
        {data.unread > 0 && (
          <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center">
            {data.unread > 99 ? '99+' : data.unread}
          </span>
        )}
      </button>

      {open && (
        <div
          className={`z-[60] bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden ${phoneTop === null ? `absolute top-full mt-2 w-[22rem] ${align === 'left' ? 'left-0' : 'right-0'}` : 'fixed left-4 right-4'}`}
          style={phoneTop === null ? undefined : { top: phoneTop }}
        >
          <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-slate-100">
            <p className="font-bold" style={{ color: NAVY }}>Notifications</p>
            {data.unread > 0 && (
              <button type="button" onClick={readAll} className="flex items-center gap-1 text-xs font-semibold hover:underline" style={{ color: BLUE }}>
                <CheckCheck size={14} />
                Mark all as read
              </button>
            )}
          </div>

          <div className="max-h-[24rem] overflow-y-auto">
            {data.notifications.length === 0 ? (
              <div className="px-6 py-10 text-center">
                <Bell size={36} className="mx-auto text-slate-300 mb-3" />
                <p className="text-sm font-semibold text-slate-600">{failed ? 'Could not load notifications' : 'Nothing new yet'}</p>
                {!failed && <p className="text-xs text-slate-400 mt-1">Enquiries, visit updates and listing decisions appear here.</p>}
              </div>
            ) : (
              data.notifications.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => openOne(n)}
                  className={`w-full text-left flex gap-3 px-4 py-3 border-b border-slate-50 last:border-b-0 hover:bg-slate-50 transition-colors ${n.read ? '' : 'bg-blue-50/50'}`}
                >
                  <span className={`mt-1.5 w-2 h-2 rounded-full flex-shrink-0 ${n.read ? 'bg-transparent' : 'bg-[#1E88E5]'}`} aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className={`block text-sm break-words ${n.read ? 'text-slate-700' : 'font-semibold text-slate-900'}`}>{n.title}</span>
                    {n.body && <span className="block text-xs text-slate-500 mt-0.5 break-words line-clamp-2">{n.body}</span>}
                    <span className="block text-[11px] text-slate-400 mt-1">{ago(n.createdAt)}{n.read ? '' : ' · New'}</span>
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export default NotificationBell
