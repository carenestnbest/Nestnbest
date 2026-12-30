import React, { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { X, ArrowRight } from 'lucide-react'
import api from '../lib/api'

// Colours for the three kinds of message
export const TONES = {
  info: { label: 'Information', bar: 'bg-[#1E88E5] text-white', button: 'bg-white/20 hover:bg-white/30 text-white' },
  good: { label: 'Good news', bar: 'bg-[#193C06] text-white', button: 'bg-white/20 hover:bg-white/30 text-white' },
  warning: { label: 'Warning', bar: 'bg-amber-400 text-slate-900', button: 'bg-slate-900/10 hover:bg-slate-900/20 text-slate-900' },
}
const CLOSED_KEY = 'nnb_announcement_closed'
// The browser may refuse storage (private mode); then the message simply shows again next visit
const closedVersion = () => {
  try { return Number(window.localStorage.getItem(CLOSED_KEY)) || 0 } catch { return 0 }
}
const rememberClosed = (version) => {
  try { window.localStorage.setItem(CLOSED_KEY, String(version)) } catch { /* nothing to do */ }
}

// The strip itself, also used as the preview in the admin panel
export const AnnouncementStrip = ({ announcement, onClose }) => {
  const tone = TONES[announcement.tone] || TONES.info
  const { linkUrl, linkLabel } = announcement
  const linkClass = `inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap ${tone.button}`
  return (
    <div className={`${tone.bar} px-4 py-2 flex items-center justify-center gap-3 text-sm`} role="status">
      <p className="min-w-0 text-center leading-snug break-words">{announcement.message}</p>
      {linkUrl && linkLabel && (linkUrl.startsWith('/')
        ? <Link to={linkUrl} className={linkClass}>{linkLabel} <ArrowRight className="w-3 h-3" /></Link>
        : <a href={linkUrl} target="_blank" rel="noopener noreferrer" className={linkClass}>{linkLabel} <ArrowRight className="w-3 h-3" /></a>)}
      {onClose && (
        <button type="button" onClick={onClose} aria-label="Close this message" className="shrink-0 p-1 rounded-full hover:bg-black/10">
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  )
}

// The team's message at the very top of every public page. A visitor can close it; it comes back
// only when the team writes a new one. The rest of the page moves down by the strip's height
// (the --announce-h value, used in App.jsx and Navbar.jsx).
const AnnouncementBar = ({ show }) => {
  const [announcement, setAnnouncement] = useState(null)
  const [closed, setClosed] = useState(closedVersion)
  const box = useRef(null)

  useEffect(() => {
    api.get('/meta/announcement').then((data) => setAnnouncement(data.announcement)).catch(() => {})
  }, [])

  const visible = show && announcement && announcement.version !== closed

  useEffect(() => {
    const root = document.documentElement
    if (!visible || !box.current) {
      root.style.setProperty('--announce-h', '0px')
      return undefined
    }
    const measure = () => root.style.setProperty('--announce-h', `${box.current?.offsetHeight || 0}px`)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(box.current)
    return () => {
      observer.disconnect()
      root.style.setProperty('--announce-h', '0px')
    }
  }, [visible, announcement])

  if (!visible) return null
  const close = () => {
    rememberClosed(announcement.version)
    setClosed(announcement.version)
  }
  return (
    <div ref={box} className="fixed top-0 inset-x-0 z-[60]">
      <AnnouncementStrip announcement={announcement} onClose={close} />
    </div>
  )
}

export default AnnouncementBar
