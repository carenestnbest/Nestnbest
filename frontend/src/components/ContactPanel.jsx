import React, { useState, useEffect, useContext, useRef } from 'react'
import { Link } from 'react-router-dom'
import { Phone, Send, MessageCircle, Flag, CheckCircle2, AlertCircle, User, ClipboardCheck, PhoneIncoming } from 'lucide-react'
import api from '../lib/api'
import { useAuth } from '../context/AuthContext'
import { AppContext } from '../context/AppContext'

const NAVY = '#193C06'
const BLUE = '#1E88E5'

const QUICK_MESSAGES = ['Is it still available?', 'Is the price negotiable?', 'I would like to visit']
// When a call back suits the buyer: [value sent to the server, label]
const CALL_TIMES = [['anytime', 'Any time'], ['morning', 'Morning (9 am to 12 noon)'], ['afternoon', 'Afternoon (12 noon to 4 pm)'], ['evening', 'Evening (4 pm to 8 pm)']]
const REPORT_REASONS = [
  ['sold_or_rented', 'Already sold or rented'],
  ['wrong_info', 'Wrong price or details'],
  ['fake', 'Fake listing or fake photos'],
  ['duplicate', 'Listed more than once'],
  ['broker_as_owner', 'A broker posing as the owner'],
  ['other', 'Something else'],
]
const FIELD = 'flex items-center gap-2.5 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 focus-within:border-[#1E88E5] transition-colors duration-200'
const INPUT = 'flex-1 min-w-0 bg-transparent text-sm text-slate-700 placeholder-slate-400 focus:outline-none'

const Problem = ({ children }) => (
  <p role="alert" className="flex items-start gap-2 text-xs font-medium text-red-600">
    <AlertCircle size={14} className="flex-shrink-0 mt-0.5" />
    {children}
  </p>
)

// Enquiry form, phone number, WhatsApp and "report" for one live listing.
// Visitors are asked to sign in first; what they were doing then carries on by itself.
const ContactPanel = ({ property, listedBy }) => {
  const { user } = useAuth()
  const { openSignup } = useContext(AppContext)
  const panelRef = useRef(null)

  const [state, setState] = useState(null) // what this user already did: { enquiredAt, message, contact, own }
  const [message, setMessage] = useState('')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [editing, setEditing] = useState(true)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(null) // the action waiting for sign-in
  const [asking, setAsking] = useState(false) // the "call me back" box is open
  const [callTime, setCallTime] = useState('anytime')
  const [callError, setCallError] = useState('')

  const [reporting, setReporting] = useState(false)
  const [reason, setReason] = useState('')
  const [details, setDetails] = useState('')
  const [reported, setReported] = useState(false)
  const [reportError, setReportError] = useState('')

  const path = `/properties/${property.id}`
  // The owner and the team get the listing with its contact details already included
  const isTeamView = property.contactPhone !== undefined
  const whatsappLink = (number) =>
    `https://wa.me/${number}?text=${encodeURIComponent(`Hi, I saw your property on Nestnbest: ${property.title} (${property.priceDisplay}). Is it still available?\n${window.location.href}`)}`

  // Load what this user has already done here, and fill in their name and phone
  useEffect(() => {
    if (!user) {
      setState(null)
      setEditing(true)
      return undefined
    }
    let cancelled = false
    setName((current) => current || user.name || '')
    setPhone((current) => current || [user.countryCode, user.phone].filter(Boolean).join(' '))
    api.get(`${path}/contact`).then((data) => {
      if (cancelled) return
      setState(data)
      if (data.enquiredAt) setEditing(false)
    }).catch(() => {})
    return () => { cancelled = true }
  }, [user, path])

  const signInFirst = (action) => {
    setPending(action)
    openSignup('login')
  }

  const sendEnquiry = async () => {
    setError('')
    if (message.trim().length < 5) return setError('Please write a short message for the owner.')
    if (!user) return signInFirst('enquiry')
    setBusy('enquiry')
    try {
      setState(await api.post(`${path}/enquiries`, { message: message.trim(), name: name.trim() || undefined, phone: phone.trim() || undefined }))
      setEditing(false)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy('')
    }
    return undefined
  }

  const showContact = async (via) => {
    setError('')
    if (!user) return signInFirst(via)
    // Opened now, while the click is still fresh, or the browser would block the new tab
    const tab = via === 'whatsapp' ? window.open('about:blank', '_blank') : null
    setBusy(via)
    try {
      const data = await api.post(`${path}/contact`, { via })
      setState(data)
      if (tab) {
        tab.opener = null
        tab.location.href = whatsappLink(data.contact.whatsappNumber)
      }
    } catch (err) {
      tab?.close()
      setError(err.message)
    } finally {
      setBusy('')
    }
    return undefined
  }

  const askCallback = async () => {
    setCallError('')
    if (!user) return signInFirst('callback')
    if (phone.replace(/\D/g, '').length < 6) return setCallError('Please enter the phone number to call.')
    setBusy('callback')
    try {
      setState(await api.post(`${path}/callback`, { time: callTime, phone: phone.trim() }))
      setAsking(false)
    } catch (err) {
      setCallError(err.message)
    } finally {
      setBusy('')
    }
    return undefined
  }

  const sendReport = async () => {
    setReportError('')
    if (!reason) return setReportError('Please choose a reason.')
    if (!user) return signInFirst('report')
    setBusy('report')
    try {
      await api.post(`${path}/report`, { reason, details: details.trim() || undefined })
      setReported(true)
    } catch (err) {
      setReportError(err.message)
    } finally {
      setBusy('')
    }
    return undefined
  }

  // Carry on with what the visitor was doing before they signed in.
  // WhatsApp is the exception: a new tab needs a fresh click, so only the number is shown.
  useEffect(() => {
    if (!user || !pending || !state) return
    const action = pending
    setPending(null)
    if (state.own) return
    if (action === 'enquiry') sendEnquiry()
    else if (action === 'report') sendReport()
    // The phone number was not known before sign-in: the box stays open so it can be checked first
    else if (action === 'callback') setAsking(true)
    else showContact('phone')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, pending, state])

  if (isTeamView || state?.own) {
    return (
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6">
        <h2 className="font-bold text-base mb-2" style={{ color: NAVY }}>{state?.own || property.ownerId === user?.id ? 'This is your listing' : 'Contact details'}</h2>
        <p className="text-sm text-slate-500 leading-relaxed">
          Buyers see an enquiry form, a phone button and a WhatsApp button here.
          {property.contactPhone ? ` They are given this number: ${property.contactPhone}.` : ' They are given the phone number of the owner\'s account.'}
        </p>
        {(state?.own || property.ownerId === user?.id) && (
          <Link to="/dashboard" className="inline-block mt-4 text-sm font-semibold" style={{ color: BLUE }}>Go to your dashboard</Link>
        )}
      </div>
    )
  }

  const contact = state?.contact
  const sentOn = state?.enquiredAt && new Date(state.enquiredAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })

  return (
    <>
      <div ref={panelRef} id="contact" className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6 scroll-mt-28">
        <h2 className="font-bold text-lg mb-1" style={{ color: NAVY }}>Contact {listedBy.toLowerCase() === 'nestnbest' ? 'us' : `the ${listedBy.toLowerCase()}`}</h2>
        <p className="text-slate-500 text-sm mb-4">
          {user ? 'Your name and phone number are shared with the person who listed this property.' : 'Free to use. You will be asked to sign in first.'}
        </p>

        {!editing && sentOn ? (
          <div className="px-4 py-3.5 rounded-xl border border-emerald-200 bg-emerald-50">
            <p className="flex items-center gap-2 text-sm font-semibold text-emerald-800">
              <CheckCircle2 size={16} />
              Enquiry sent on {sentOn}
            </p>
            <p className="text-sm text-emerald-900/80 mt-1.5 break-words">“{state.message}”</p>
            <button
              type="button"
              onClick={() => { setMessage(state.message || ''); setEditing(true) }}
              className="mt-2 text-xs font-semibold hover:underline"
              style={{ color: BLUE }}
            >
              Send a new message
            </button>
          </div>
        ) : (
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); sendEnquiry() }}>
            <div className="flex flex-wrap gap-2">
              {QUICK_MESSAGES.map((text) => (
                <button
                  key={text}
                  type="button"
                  onClick={() => setMessage(text)}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors duration-200 ${
                    message === text ? 'border-[#1E88E5] bg-blue-50 text-[#1E88E5]' : 'border-slate-200 text-slate-600 hover:border-[#1E88E5]'
                  }`}
                >
                  {text}
                </button>
              ))}
            </div>
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={3}
              maxLength={1000}
              aria-label="Your message"
              placeholder="Write your message to the owner"
              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 text-sm text-slate-700 placeholder-slate-400 focus:outline-none focus:border-[#1E88E5] transition-colors duration-200"
            />
            {user && (
              <>
                <div className={FIELD}>
                  <User size={15} className="text-slate-400 flex-shrink-0" />
                  <input type="text" value={name} onChange={(e) => setName(e.target.value)} aria-label="Your name" placeholder="Your name" autoComplete="name" className={INPUT} />
                </div>
                <div className={FIELD}>
                  <Phone size={15} className="text-slate-400 flex-shrink-0" />
                  <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} aria-label="Your phone number" placeholder="Your phone number" autoComplete="tel" className={INPUT} />
                </div>
              </>
            )}
            <button
              type="submit"
              disabled={busy === 'enquiry'}
              className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-lg text-white text-sm font-semibold transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg disabled:opacity-60"
              style={{ backgroundColor: BLUE }}
            >
              {busy === 'enquiry' ? 'Sending...' : 'Send Enquiry'}
              <Send size={14} />
            </button>
          </form>
        )}

        {error && <div className="mt-3"><Problem>{error}</Problem></div>}

        <div className="grid grid-cols-2 gap-3 mt-4">
          {contact ? (
            <a href={`tel:${contact.phone.replace(/[^\d+]/g, '')}`} className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg border border-slate-200 text-sm font-semibold hover:bg-slate-50 transition-colors duration-200" style={{ color: NAVY }}>
              <Phone size={14} className="flex-shrink-0" />
              <span className="truncate">{contact.phone}</span>
            </a>
          ) : (
            <button type="button" onClick={() => showContact('phone')} disabled={busy === 'phone'} className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors duration-200 disabled:opacity-60">
              <Phone size={14} />
              View Number
            </button>
          )}
          {contact ? (
            <a href={whatsappLink(contact.whatsappNumber)} target="_blank" rel="noopener noreferrer" className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors duration-200">
              <MessageCircle size={14} />
              WhatsApp
            </a>
          ) : (
            <button type="button" onClick={() => showContact('whatsapp')} disabled={busy === 'whatsapp'} className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors duration-200 disabled:opacity-60">
              <MessageCircle size={14} />
              WhatsApp
            </button>
          )}
        </div>
        {contact && <p className="text-xs text-slate-500 mt-2.5">Ask for {contact.name}, and say you found the property on Nestnbest.</p>}

        {/* Call me back */}
        <div className="mt-3" data-callback>
          {state?.callback && !asking ? (
            <div className={`px-4 py-3 rounded-xl border ${state.callback.doneAt ? 'border-slate-200 bg-slate-50' : 'border-emerald-200 bg-emerald-50'}`}>
              <p className={`flex items-start gap-2 text-sm font-semibold ${state.callback.doneAt ? 'text-slate-700' : 'text-emerald-800'}`}>
                <CheckCircle2 size={16} className="flex-shrink-0 mt-0.5" />
                {state.callback.doneAt ? 'The lister marked your call back as done.' : `Call back requested: ${state.callback.timeLabel}`}
              </p>
              {!state.callback.doneAt && <p className="text-xs text-emerald-900/80 mt-1 ml-6">The lister has your number and has been told by email.</p>}
              <button type="button" onClick={() => { setCallTime(state.callback.time || 'anytime'); setAsking(true) }} className="mt-1.5 ml-6 text-xs font-semibold hover:underline" style={{ color: BLUE }}>
                {state.callback.doneAt ? 'Ask for another call' : 'Change the time or number'}
              </button>
            </div>
          ) : !asking ? (
            <button type="button" onClick={() => (user ? setAsking(true) : signInFirst('callback'))} className="w-full flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg border border-slate-200 text-sm font-semibold hover:bg-slate-50 transition-colors duration-200" style={{ color: NAVY }}>
              <PhoneIncoming size={14} />
              Request a call back
            </button>
          ) : (
            <form className="p-4 rounded-xl border border-slate-200 space-y-3" onSubmit={(e) => { e.preventDefault(); askCallback() }}>
              <p className="text-sm font-semibold" style={{ color: NAVY }}>When should they call you?</p>
              <div className="flex flex-wrap gap-2">
                {CALL_TIMES.map(([value, label]) => (
                  <button key={value} type="button" aria-pressed={callTime === value} onClick={() => setCallTime(value)}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors duration-200 ${callTime === value ? 'border-[#1E88E5] bg-blue-50 text-[#1E88E5]' : 'border-slate-200 text-slate-600 hover:border-[#1E88E5]'}`}>
                    {label}
                  </button>
                ))}
              </div>
              <div className={FIELD}>
                <Phone size={15} className="text-slate-400 flex-shrink-0" />
                <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} aria-label="Phone number to call" placeholder="Phone number to call" autoComplete="tel" className={INPUT} />
              </div>
              {callError && <Problem>{callError}</Problem>}
              <div className="flex gap-2">
                <button type="submit" disabled={busy === 'callback'} className="flex-1 px-4 py-2.5 rounded-lg text-white text-sm font-semibold disabled:opacity-60" style={{ backgroundColor: NAVY }}>
                  {busy === 'callback' ? 'Sending...' : 'Ask for a call'}
                </button>
                <button type="button" onClick={() => { setAsking(false); setCallError('') }} className="px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600 hover:bg-slate-50">Cancel</button>
              </div>
            </form>
          )}
        </div>

        {/* Report */}
        <div className="mt-5 pt-4 border-t border-slate-100">
          {reported ? (
            <p className="flex items-center gap-2 text-xs font-medium text-emerald-700">
              <CheckCircle2 size={14} />
              Thank you. Our team will check this listing.
            </p>
          ) : !reporting ? (
            <>
            <Link to="/checklist" className="flex items-center gap-1.5 text-xs font-medium text-[#1E88E5] hover:underline mb-2.5">
              <ClipboardCheck size={12} />
              Papers to check before you pay
            </Link>
            <button type="button" onClick={() => setReporting(true)} className="flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-red-600 transition-colors">
              <Flag size={12} />
              Report this listing
            </button>
            </>
          ) : (
            <div className="space-y-2.5">
              <p className="text-sm font-semibold" style={{ color: NAVY }}>What is wrong with this listing?</p>
              {REPORT_REASONS.map(([value, label]) => (
                <label key={value} className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
                  <input type="radio" name="report-reason" checked={reason === value} onChange={() => setReason(value)} className="accent-[#1E88E5]" />
                  {label}
                </label>
              ))}
              <textarea
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                rows={2}
                maxLength={500}
                aria-label="More details"
                placeholder="More details (optional)"
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-700 placeholder-slate-400 focus:outline-none focus:border-[#1E88E5]"
              />
              {reportError && <Problem>{reportError}</Problem>}
              <div className="flex gap-2">
                <button type="button" onClick={sendReport} disabled={busy === 'report'} className="px-4 py-2 rounded-lg text-white text-xs font-semibold bg-red-600 hover:bg-red-700 transition-colors disabled:opacity-60">
                  {busy === 'report' ? 'Sending...' : 'Send report'}
                </button>
                <button type="button" onClick={() => { setReporting(false); setReportError('') }} className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition-colors">
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Phones: the panel is far down the page, so these two buttons stay in reach */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 px-4 py-3 flex gap-3">
        <button
          type="button"
          onClick={() => panelRef.current?.scrollIntoView({ behavior: 'smooth' })}
          className="flex-1 flex items-center justify-center gap-2 py-3 rounded-lg text-white text-sm font-semibold"
          style={{ backgroundColor: BLUE }}
        >
          <Send size={14} />
          Enquire
        </button>
        {contact ? (
          <a href={`tel:${contact.phone.replace(/[^\d+]/g, '')}`} className="flex-1 flex items-center justify-center gap-2 py-3 rounded-lg text-white text-sm font-semibold" style={{ backgroundColor: NAVY }}>
            <Phone size={14} />
            Call
          </a>
        ) : (
          <button type="button" onClick={() => { panelRef.current?.scrollIntoView({ behavior: 'smooth' }); showContact('phone') }} className="flex-1 flex items-center justify-center gap-2 py-3 rounded-lg text-white text-sm font-semibold" style={{ backgroundColor: NAVY }}>
            <Phone size={14} />
            View Number
          </button>
        )}
      </div>
    </>
  )
}

export default ContactPanel
