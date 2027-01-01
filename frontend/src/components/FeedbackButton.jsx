import React, { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { MessageSquareText, Star, X, CheckCircle2 } from 'lucide-react'
import api from '../lib/api'
import { useAuth } from '../context/AuthContext'

const NAVY = '#193C06'
const input = 'w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#1E88E5]'
const TOPICS = [['problem', 'Something is not working'], ['idea', 'An idea'], ['other', 'Something else']]
const RATING_WORDS = ['', 'Bad', 'Poor', 'Okay', 'Good', 'Very good']
// The footer link (and anything else) opens the box with: window.dispatchEvent(new Event(OPEN_FEEDBACK))
export const OPEN_FEEDBACK = 'nnb:feedback'

// A small "Feedback" button on every public page: rate the site, report a problem, share an idea
const FeedbackButton = () => {
  const { user } = useAuth()
  const location = useLocation()
  const [open, setOpen] = useState(false)
  const [rating, setRating] = useState(0)
  const [topic, setTopic] = useState('other')
  const [message, setMessage] = useState('')
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState('')
  const box = useRef(null)

  useEffect(() => {
    const show = () => { setDone(''); setError(''); setOpen(true) }
    window.addEventListener(OPEN_FEEDBACK, show)
    return () => window.removeEventListener(OPEN_FEEDBACK, show)
  }, [])
  useEffect(() => {
    if (!open) return undefined
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', onKey)
    box.current?.focus()
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  const send = async (event) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const data = await api.post('/feedback', {
        topic, rating: rating || null, message,
        name: user ? `${user.firstName || ''} ${user.lastName || ''}`.trim() : '',
        email: user?.email || email.trim(),
        page: `${location.pathname}${location.search}`.slice(0, 300),
      })
      setDone(data.message)
      setRating(0)
      setMessage('')
      setTopic('other')
    } catch (err) {
      setError(err.fields?.[0]?.message || err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      {/* Desktop: a small tab at the side. On phones the link in the footer opens the same box. */}
      <button type="button" onClick={() => window.dispatchEvent(new Event(OPEN_FEEDBACK))}
        className="no-print hidden lg:inline-flex fixed right-0 top-1/2 z-30 items-center gap-2 px-3 py-2 rounded-t-xl text-white text-sm font-semibold shadow-lg origin-bottom-right -rotate-90 -translate-y-1/2 hover:brightness-110"
        style={{ backgroundColor: NAVY }}>
        <MessageSquareText className="w-4 h-4" />Feedback
      </button>

      {open && (
        <div className="no-print fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(false) }}>
          <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="feedback-title"
            className="w-full sm:max-w-md bg-white rounded-t-2xl sm:rounded-2xl shadow-xl p-5 sm:p-6 max-h-[90vh] overflow-y-auto focus:outline-none">
            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <h2 id="feedback-title" className="text-xl font-bold" style={{ color: NAVY }}>Tell us what you think</h2>
                <p className="text-sm text-slate-500 mt-0.5">It goes straight to the Nestnbest team.</p>
              </div>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="p-2 -m-2 text-slate-400 hover:text-slate-600"><X className="w-5 h-5" /></button>
            </div>

            {done ? (
              <div className="text-center py-6">
                <CheckCircle2 className="w-10 h-10 mx-auto text-emerald-600" />
                <p className="mt-3 font-semibold text-slate-800">{done}</p>
                <button type="button" onClick={() => setOpen(false)} className="mt-5 px-6 py-2.5 rounded-xl text-white text-sm font-semibold" style={{ backgroundColor: NAVY }}>Close</button>
              </div>
            ) : (
              <form onSubmit={send} className="space-y-4">
                <div>
                  <p className="text-sm font-semibold text-slate-700 mb-1.5">How is the website?</p>
                  <div className="flex items-center gap-1" role="radiogroup" aria-label="Rating">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} out of 5: ${RATING_WORDS[n]}`}
                        onClick={() => setRating(rating === n ? 0 : n)} className="p-1.5 rounded-lg hover:bg-slate-100">
                        <Star className={`w-7 h-7 ${n <= rating ? 'fill-amber-400 text-amber-400' : 'text-slate-300'}`} />
                      </button>
                    ))}
                    <span className="ml-2 text-sm text-slate-500">{RATING_WORDS[rating]}</span>
                  </div>
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-700 mb-1.5">What is it about?</p>
                  <div className="flex flex-wrap gap-2">
                    {TOPICS.map(([id, label]) => (
                      <button key={id} type="button" onClick={() => setTopic(id)} aria-pressed={topic === id}
                        className={`px-3 py-2 rounded-xl text-sm font-medium border ${topic === id ? 'text-white border-transparent' : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'}`}
                        style={topic === id ? { backgroundColor: NAVY } : undefined}>
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label htmlFor="feedback-message" className="block text-sm font-semibold text-slate-700 mb-1.5">Your words <span className="font-normal text-slate-400">(optional with a rating)</span></label>
                  <textarea id="feedback-message" rows={4} maxLength={2000} value={message} onChange={(e) => setMessage(e.target.value)}
                    placeholder={topic === 'problem' ? 'What did you do, and what went wrong?' : 'Write here'} className={input} />
                </div>
                {!user && (
                  <div>
                    <label htmlFor="feedback-email" className="block text-sm font-semibold text-slate-700 mb-1.5">Your email <span className="font-normal text-slate-400">(only if you want an answer)</span></label>
                    <input id="feedback-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={input} />
                  </div>
                )}
                {error && <p className="text-sm text-red-600">{error}</p>}
                <button type="submit" disabled={busy} className="w-full px-6 py-3 rounded-xl text-white text-sm font-semibold disabled:opacity-50" style={{ backgroundColor: NAVY }}>
                  {busy ? 'Sending…' : 'Send feedback'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  )
}

export default FeedbackButton
