import React, { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { MailX, MailCheck } from 'lucide-react'
import api from '../lib/api'
import { setSeo } from '../lib/seo'

const NAVY = '#193C06'
// What each kind of email is about, in the middle of a sentence
const KINDS = {
  leads: 'new enquiries on your listings',
  visits: 'visits',
  listings: 'your listings (approved, expiring, expired)',
  searches: 'new properties for your saved searches',
  prices: 'price drops on properties you saved',
  requirements: 'answers to your requirements',
  reviews: 'new reviews of you',
  requests: 'buyer requests that fit your listings',
  messages: 'messages in your conversations on the website',
}

// Opened from the "Stop emails like this one" link in an email. Works without logging in.
const Unsubscribe = () => {
  const [params] = useSearchParams()
  const token = params.get('token') || ''
  const [state, setState] = useState(null) // { kind, stopped }
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [changed, setChanged] = useState(false)

  useEffect(() => {
    setSeo({ title: 'Email settings', noindex: true })
    api.get(`/unsubscribe?token=${encodeURIComponent(token)}`).then(setState).catch((err) => setError(err.message))
  }, [token])

  const set = async (stop) => {
    setBusy(true)
    setError('')
    try {
      setState(await api.post('/unsubscribe', { token, stop }))
      setChanged(true)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const about = state ? KINDS[state.kind] || 'this kind of update' : ''
  return (
    <div className="w-full min-h-screen bg-slate-50 pt-20 flex items-center">
      <div className="max-w-lg mx-auto px-4 sm:px-6 py-16 text-center w-full">
        {error && !state ? (
          <>
            <h1 className="text-2xl font-bold" style={{ color: NAVY }}>This link cannot be used</h1>
            <p className="text-slate-600 mt-3">{error}</p>
            <Link to="/account?tab=profile" className="inline-block mt-6 px-6 py-3 rounded-lg text-white text-sm font-semibold" style={{ backgroundColor: NAVY }}>Open my email settings</Link>
          </>
        ) : !state ? (
          <div className="h-40 rounded-2xl bg-slate-100 animate-pulse" aria-label="Loading" />
        ) : state.stopped ? (
          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-8">
            <MailX size={40} className="mx-auto text-slate-400" />
            <h1 className="text-2xl font-bold mt-4" style={{ color: NAVY }}>{changed ? 'Done. These emails are stopped' : 'These emails are already stopped'}</h1>
            <p className="text-slate-600 mt-3">We will no longer email you about {about}. You will still see them in the bell when you are logged in.</p>
            {error && <p role="alert" className="mt-4 text-sm text-red-600">{error}</p>}
            <button onClick={() => set(false)} disabled={busy} className="mt-6 text-sm font-semibold text-[#1E88E5] hover:underline disabled:opacity-50">That was a mistake. Send me these emails again</button>
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-8">
            <MailCheck size={40} className="mx-auto" style={{ color: NAVY }} />
            <h1 className="text-2xl font-bold mt-4" style={{ color: NAVY }}>{changed ? 'You will get these emails again' : 'Stop these emails?'}</h1>
            <p className="text-slate-600 mt-3">{changed ? `We will email you about ${about}.` : `You get emails from Nestnbest about ${about}.`}</p>
            {error && <p role="alert" className="mt-4 text-sm text-red-600">{error}</p>}
            <button onClick={() => set(true)} disabled={busy} className="mt-6 px-6 py-3 rounded-lg text-white text-sm font-semibold disabled:opacity-50" style={{ backgroundColor: NAVY }}>{busy ? 'Saving...' : changed ? 'Stop them after all' : 'Yes, stop these emails'}</button>
          </div>
        )}
        <p className="text-xs text-slate-500 mt-6">
          One-time codes, password resets and notices from our team about your listings are always sent.{' '}
          <Link to="/account?tab=profile" className="underline">All email settings</Link>
        </p>
      </div>
    </div>
  )
}

export default Unsubscribe
