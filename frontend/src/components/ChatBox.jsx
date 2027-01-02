import React, { useCallback, useEffect, useRef, useState } from 'react'
import { MessagesSquare, Send, ChevronDown, ChevronUp, ImagePlus, X } from 'lucide-react'
import api, { downloadUrl } from '../lib/api'

const NAVY = '#193C06'
const REFRESH_MS = 15_000
const time = (iso) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

// The conversation of one lead, for the buyer (Account → Enquiries) and the lister (Dashboard → Leads).
// Closed by default: a button shows how many messages are new.
const ChatBox = ({ leadId, unread = 0 }) => {
  const [open, setOpen] = useState(false)
  const [chat, setChat] = useState(null)
  const [fresh, setFresh] = useState(unread)
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const list = useRef(null)
  // A photo chosen to go with the next message: { file, preview }
  const [photo, setPhoto] = useState(null)
  const picker = useRef(null)

  const load = useCallback(async () => {
    const data = await api.get(`/chats/${leadId}`)
    setChat(data)
    setFresh(0)
  }, [leadId])

  // While open, look for new messages every few seconds
  useEffect(() => {
    if (!open) return undefined
    load().catch((err) => setError(err.message))
    const timer = setInterval(() => { if (!document.hidden) load().catch(() => {}) }, REFRESH_MS)
    return () => clearInterval(timer)
  }, [open, load])
  // Keep the newest message in view
  const count = chat?.messages.length || 0
  useEffect(() => { if (list.current) list.current.scrollTop = list.current.scrollHeight }, [count, open])

  const choose = (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return setError('Please choose a JPG, PNG or WebP photo.')
    if (file.size > 5 * 1024 * 1024) return setError('A photo must be 5 MB or smaller.')
    setError('')
    setPhoto((old) => { if (old) URL.revokeObjectURL(old.preview); return { file, preview: URL.createObjectURL(file) } })
  }
  const dropPhoto = () => setPhoto((old) => { if (old) URL.revokeObjectURL(old.preview); return null })

  const send = async (event) => {
    event.preventDefault()
    if (!text.trim() && !photo) return
    setBusy(true)
    setError('')
    try {
      let payload = { body: text }
      if (photo) {
        payload = new FormData()
        payload.append('body', text)
        payload.append('photo', photo.file)
      }
      const data = await api.post(`/chats/${leadId}`, payload)
      setChat((c) => ({ ...c, messages: data.messages }))
      setText('')
      dropPhoto()
    } catch (err) {
      setError(err.fields?.[0]?.message || err.message)
    } finally {
      setBusy(false)
    }
  }

  // The buyer stops, or allows again, messages from this lister
  const block = async (on) => {
    if (on && !window.confirm(`Block ${chat.with}? They will not be able to write to you here.`)) return
    setError('')
    try {
      const data = on ? await api.post(`/chats/${leadId}/block`) : await api.delete(`/chats/${leadId}/block`)
      setChat((c) => ({ ...c, iBlocked: data.iBlocked, closed: data.closed }))
    } catch (err) {
      setError(err.message)
    }
  }

  return (
    <div className="mt-4">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}
        className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50">
        <MessagesSquare size={15} />
        Messages
        {fresh > 0 && <span className="min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold text-white flex items-center justify-center" style={{ backgroundColor: '#1E88E5' }}>{fresh} new</span>}
        {open ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
      </button>

      {open && (
        <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50">
          {!chat ? (
            <p className="p-4 text-sm text-slate-500">{error || 'Loading…'}</p>
          ) : (
            <>
              <div ref={list} className="max-h-72 overflow-y-auto p-3 space-y-2" aria-live="polite">
                {chat.messages.length === 0 && (
                  <p className="text-sm text-slate-500 p-1">No messages yet. Write to {chat.with} here; they get an email and see it on the website.</p>
                )}
                {chat.messages.map((m) => (
                  <div key={m.id} className={`flex ${m.mine ? 'justify-end' : 'justify-start'}`}>
                    <div className={`max-w-[85%] px-3 py-2 rounded-2xl text-sm break-words whitespace-pre-line ${m.mine ? 'text-white rounded-br-md' : 'bg-white border border-slate-200 text-slate-800 rounded-bl-md'}`}
                      style={m.mine ? { backgroundColor: NAVY } : undefined}>
                      {m.photo && (
                        <a href={downloadUrl(m.photo)} target="_blank" rel="noopener noreferrer" className="block mb-1">
                          <img src={downloadUrl(m.photo)} alt={m.mine ? 'Photo you sent' : `Photo from ${chat.with}`} loading="lazy" className="rounded-xl max-h-56 w-auto max-w-full bg-slate-200" />
                        </a>
                      )}
                      {m.body}
                      <span className={`block mt-1 text-[10px] ${m.mine ? 'text-white/70' : 'text-slate-400'}`}>{m.mine ? 'You' : chat.with} · {time(m.at)}{m.mine && m.read ? ' · Seen' : ''}</span>
                    </div>
                  </div>
                ))}
              </div>
              {chat.closed ? (
                <p className="px-3 py-3 border-t border-slate-200 text-sm text-slate-500">
                  {chat.closed}
                  {chat.iBlocked && <button type="button" onClick={() => block(false)} className="ml-2 font-semibold text-[#1E88E5] hover:underline">Unblock</button>}
                </p>
              ) : (
                <>
                {photo && (
                  <div className="flex items-center gap-3 px-3 pt-3 border-t border-slate-200">
                    <img src={photo.preview} alt="The photo you chose" className="w-14 h-14 rounded-lg object-cover bg-slate-200" />
                    <span className="flex-1 min-w-0 text-sm text-slate-600 truncate">{photo.file.name}</span>
                    <button type="button" onClick={dropPhoto} aria-label="Remove the photo" className="p-1.5 text-slate-400 hover:text-slate-600"><X size={16} /></button>
                  </div>
                )}
                <form onSubmit={send} className={`flex items-end gap-2 p-3 ${photo ? '' : 'border-t border-slate-200'}`}>
                  <input ref={picker} type="file" accept="image/jpeg,image/png,image/webp" onChange={choose} className="sr-only" aria-label="Choose a photo" />
                  <button type="button" onClick={() => picker.current?.click()} aria-label="Add a photo" title="Add a photo" className="p-2.5 rounded-xl border border-slate-200 bg-white text-slate-500 hover:text-slate-700">
                    <ImagePlus size={16} />
                  </button>
                  <label htmlFor={`chat-${leadId}`} className="sr-only">Your message to {chat.with}</label>
                  <textarea id={`chat-${leadId}`} rows={1} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) send(e) }}
                    placeholder={`Write to ${chat.with}`} className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:border-[#1E88E5] resize-none" />
                  <button type="submit" disabled={busy || (!text.trim() && !photo)} aria-label="Send" className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-white text-sm font-semibold disabled:opacity-50" style={{ backgroundColor: NAVY }}>
                    <Send size={14} /><span className="hidden sm:inline">Send</span>
                  </button>
                </form>
                {chat.canBlock && (
                  <p className="px-3 pb-3 -mt-1 text-xs text-slate-400">
                    Do not want messages from {chat.with}? <button type="button" onClick={() => block(true)} className="font-semibold text-slate-500 hover:underline">Block this lister</button>
                  </p>
                )}
                </>
              )}
              {error && <p className="px-3 pb-3 text-sm text-red-600">{error}</p>}
            </>
          )}
        </div>
      )}
    </div>
  )
}

export default ChatBox
