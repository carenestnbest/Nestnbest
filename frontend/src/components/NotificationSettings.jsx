import React, { useEffect, useState } from 'react'
import api from '../lib/api'

// The alerts a person can switch off. "listers" marks the ones only owners, builders and consultants get.
const KINDS = [
  { id: 'leads', label: 'New enquiries', text: 'A buyer sends an enquiry about your listing or project.', listers: true },
  { id: 'requests', label: 'Buyer requests', text: 'A buyer posts a requirement that one of your live listings may fit.', listers: true },
  { id: 'listings', label: 'Your listings', text: 'A listing is approved, is about to expire, or has expired.', listers: true },
  { id: 'reviews', label: 'Reviews', text: 'Someone who contacted you writes a review of you.', business: true },
  { id: 'messages', label: 'Messages', text: 'A buyer or a lister writes to you in a conversation on the website.' },
  { id: 'visits', label: 'Visits', text: 'A visit is requested, confirmed, changed or cancelled, and a reminder the day before.' },
  { id: 'searches', label: 'Saved searches', text: 'New properties that match a search you saved.' },
  { id: 'prices', label: 'Price drops', text: 'The price of a property you saved comes down.' },
  { id: 'requirements', label: 'Answers to your requirements', text: 'An owner or agent answers a requirement you posted.' },
]

const Switch = ({ on, onChange, label, disabled }) => (
  <button
    type="button"
    role="switch"
    aria-checked={on}
    aria-label={label}
    disabled={disabled}
    onClick={() => onChange(!on)}
    className={`relative inline-flex h-6 w-11 flex-shrink-0 rounded-full transition-colors disabled:opacity-50 ${on ? 'bg-[#193C06]' : 'bg-slate-300'}`}
  >
    <span className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-5' : ''}`} />
  </button>
)

// Account → Profile: choose which alerts arrive by email and which show in the bell.
const NotificationSettings = ({ isLister, isBusiness }) => {
  const [off, setOff] = useState(null)
  const [saving, setSaving] = useState(false)
  const [note, setNote] = useState(null) // { ok, text }

  useEffect(() => {
    api.get('/me/notification-settings').then((res) => setOff(res.off)).catch((err) => setNote({ ok: false, text: err.message }))
  }, [])

  const toggle = async (key, on) => {
    const before = off
    const next = on ? off.filter((k) => k !== key) : [...off, key]
    setOff(next) // show the change at once; put it back if saving fails
    setSaving(true)
    setNote(null)
    try {
      setOff((await api.put('/me/notification-settings', { off: next })).off)
      setNote({ ok: true, text: 'Saved.' })
    } catch (err) {
      setOff(before)
      setNote({ ok: false, text: err.message })
    } finally {
      setSaving(false)
    }
  }

  if (!off) return note ? <p className="text-sm text-red-600">{note.text}</p> : <div className="h-24 rounded-xl bg-slate-100 animate-pulse" />

  const kinds = KINDS.filter((k) => (isLister || !k.listers) && (isBusiness || !k.business))
  return (
    <div>
      <div className="grid grid-cols-[1fr_auto_auto] gap-x-5 sm:gap-x-8 gap-y-4 items-center">
        <span />
        <span className="text-xs font-semibold text-slate-500 text-center">Email</span>
        <span className="text-xs font-semibold text-slate-500 text-center">Bell</span>
        {kinds.map((k) => (
          <React.Fragment key={k.id}>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-800">{k.label}</p>
              <p className="text-xs text-slate-500 mt-0.5">{k.text}</p>
            </div>
            <Switch on={!off.includes(`${k.id}.email`)} onChange={(on) => toggle(`${k.id}.email`, on)} label={`${k.label} by email`} disabled={saving} />
            <Switch on={!off.includes(`${k.id}.bell`)} onChange={(on) => toggle(`${k.id}.bell`, on)} label={`${k.label} in the bell`} disabled={saving} />
          </React.Fragment>
        ))}
      </div>
      <p className="text-xs text-slate-500 mt-5">
        Some messages are always sent: one-time codes, password resets, and a notice when our team rejects or removes a listing.
      </p>
      {note && <p role="status" className={`mt-3 text-sm font-medium ${note.ok ? 'text-emerald-700' : 'text-red-600'}`}>{note.text}</p>}
    </div>
  )
}

export default NotificationSettings
