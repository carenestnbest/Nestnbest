import React, { useEffect, useRef, useState } from 'react'
import { Share2, Link2, Mail, Check, MessageCircle, MoreHorizontal } from 'lucide-react'

// A "Share" button with a small menu: WhatsApp, email, copy the link, and the phone's own share sheet.
// `text` is the sentence sent along with the link; the page's own address is shared unless `url` is given.
const ShareButton = ({ title, text, url, className = '', align = 'right', iconSize = 16 }) => {
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const box = useRef(null)

  useEffect(() => {
    if (!open) return undefined
    const outside = (e) => { if (!box.current?.contains(e.target)) setOpen(false) }
    const escape = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('mousedown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])

  const link = url || window.location.href
  const message = `${text || title}\n${link}`
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
      setTimeout(() => { setCopied(false); setOpen(false) }, 1500)
    } catch {
      window.prompt('Copy this link:', link)
    }
  }
  const more = () => {
    setOpen(false)
    navigator.share({ title, text: text || title, url: link }).catch(() => {})
  }
  const item = 'w-full flex items-center gap-3 px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50 text-left'

  return (
    <div className="relative" ref={box}>
      <button type="button" onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open} className={className}>
        <Share2 size={iconSize} />
        Share
      </button>
      {open && (
        <div role="menu" className={`absolute z-30 mt-2 w-56 bg-white rounded-xl border border-slate-100 shadow-xl py-1.5 ${align === 'left' ? 'left-0' : 'right-0'}`}>
          <a role="menuitem" href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer" onClick={() => setOpen(false)} className={item}>
            <MessageCircle size={17} className="text-emerald-600" /> WhatsApp
          </a>
          <a role="menuitem" href={`mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(message)}`} onClick={() => setOpen(false)} className={item}>
            <Mail size={17} className="text-slate-500" /> Email
          </a>
          <button role="menuitem" type="button" onClick={copy} className={item}>
            {copied ? <Check size={17} className="text-emerald-600" /> : <Link2 size={17} className="text-slate-500" />}
            {copied ? 'Link copied' : 'Copy link'}
          </button>
          {typeof navigator !== 'undefined' && navigator.share && (
            <button role="menuitem" type="button" onClick={more} className={item}>
              <MoreHorizontal size={17} className="text-slate-500" /> More apps
            </button>
          )}
        </div>
      )}
    </div>
  )
}

export default ShareButton
