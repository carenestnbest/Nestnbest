import React, { useState, useEffect, useContext } from 'react'
import { Link } from 'react-router-dom'
import { Send, CheckCircle2, AlertCircle } from 'lucide-react'
import api from '../lib/api'
import { useAuth } from '../context/AuthContext'
import { AppContext } from '../context/AppContext'

const NAVY = '#193C06'
const BLUE = '#1E88E5'
const FIELD = 'w-full bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 text-sm text-slate-700 placeholder-slate-400 focus:outline-none focus:border-[#1E88E5]'

// "Enquire about this project" on a live project page. The enquiry goes to the builder's Leads.
// Visitors are asked to sign in first, then the enquiry is sent by itself.
const ProjectEnquiry = ({ project }) => {
  const { user } = useAuth()
  const { openSignup } = useContext(AppContext)
  const [message, setMessage] = useState(`I am interested in ${project.name}. Please share the price list and payment plan.`)
  const [phone, setPhone] = useState('')
  const [sent, setSent] = useState(null) // { enquiredAt, message } once an enquiry exists
  const [own, setOwn] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const userId = user?.id

  useEffect(() => {
    if (!userId) {
      setSent(null)
      setOwn(false)
      setLoaded(false)
      return undefined
    }
    let cancelled = false
    setPhone((current) => current || [user.countryCode, user.phone].filter(Boolean).join(' '))
    api
      .get(`/projects/${project.id}/enquiry`)
      .then((res) => { if (!cancelled) { setOwn(Boolean(res.own)); setSent(res.enquiredAt ? res : null) } })
      .catch(() => {})
      .finally(() => { if (!cancelled) setLoaded(true) })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, project.id])

  const send = async () => {
    setError('')
    if (message.trim().length < 5) return setError('Please write a short message.')
    if (!user) {
      setPending(true)
      openSignup('login')
      return undefined
    }
    setBusy(true)
    try {
      setSent(await api.post(`/projects/${project.id}/enquiries`, { message: message.trim(), phone: phone.trim() || undefined }))
      setEditing(false)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
    return undefined
  }

  // Carry on after sign-in, unless this person turned out to be the builder or had already asked
  useEffect(() => {
    if (!user || !pending || !loaded) return
    setPending(false)
    if (!own && !sent) send()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, pending, loaded])

  if (own) return null

  return (
    <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6 sm:p-7">
      <h2 className="text-lg font-bold" style={{ color: NAVY }}>Enquire about this project</h2>

      {sent && !editing ? (
        <div className="mt-4">
          <div className="flex items-start gap-3 px-4 py-3.5 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800 text-sm">
            <CheckCircle2 size={18} className="flex-shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="font-semibold">Your enquiry was sent to {project.builderName}.</p>
              <p className="mt-1 break-words">“{sent.message}”</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-4 mt-3 text-sm font-semibold">
            <button type="button" onClick={() => { setMessage(sent.message); setEditing(true) }} className="hover:underline" style={{ color: BLUE }}>Change my message</button>
            <Link to="/account?tab=enquiries" className="hover:underline" style={{ color: BLUE }}>See all my enquiries</Link>
          </div>
        </div>
      ) : (
        <form className="mt-1 space-y-3 max-w-2xl" onSubmit={(e) => { e.preventDefault(); send() }}>
          <p className="text-slate-500 text-sm">Ask {project.builderName} about prices, availability or a site visit. They will call or email you.</p>
          <textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={3} maxLength={1000} aria-label="Your message" className={FIELD} />
          <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={18} aria-label="Your phone number" placeholder="Your phone number" className={`${FIELD} sm:max-w-xs`} />
          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" disabled={busy} className="flex items-center gap-2 px-5 py-3 rounded-lg text-white text-sm font-semibold transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg disabled:opacity-60" style={{ backgroundColor: NAVY }}>
              <Send size={15} />
              {busy ? 'Sending...' : sent ? 'Send changed message' : 'Send enquiry'}
            </button>
            {editing && <button type="button" onClick={() => { setEditing(false); setError('') }} className="text-sm font-semibold text-slate-500 hover:underline">Cancel</button>}
          </div>
        </form>
      )}

      {error && (
        <p role="alert" className="flex items-start gap-2 text-sm font-medium text-red-600 mt-3">
          <AlertCircle size={15} className="flex-shrink-0 mt-0.5" />
          {error}
        </p>
      )}
    </div>
  )
}

export default ProjectEnquiry
