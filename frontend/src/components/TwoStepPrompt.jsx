import React, { useEffect, useRef, useState } from 'react'
import { ShieldCheck, X } from 'lucide-react'
import api from '../lib/api'
import { registerTwoStepPrompt } from '../lib/signIn'

const NAVY = '#193C06'

// The second step of signing in: a window that asks for the code from the authenticator app.
// It is placed once in App.jsx and opened by signIn() in lib/signIn.js.
const TwoStepPrompt = () => {
  const [request, setRequest] = useState(null) // { ticket, resolve, reject }
  const [code, setCode] = useState('')
  const [useBackup, setUseBackup] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const input = useRef(null)

  useEffect(() => registerTwoStepPrompt((ticket) => new Promise((resolve, reject) => {
    setCode('')
    setError('')
    setUseBackup(false)
    setRequest({ ticket, resolve, reject })
  })), [])

  useEffect(() => { if (request) input.current?.focus() }, [request, useBackup])

  if (!request) return null

  const close = () => {
    request.reject(new Error('Sign-in was cancelled.'))
    setRequest(null)
  }
  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const res = await api.post('/auth/login/two-step', { ticket: request.ticket, code })
      request.resolve(res)
      setRequest(null)
    } catch (err) {
      // The 5-minute pass ran out: back to the password
      if (err.code === 'two_step_expired') {
        request.reject(err)
        setRequest(null)
      } else {
        setError(err.message)
        setCode('')
        input.current?.focus()
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[2000] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="two-step-title">
      <div className="fixed inset-0 bg-black/60" onClick={close} />
      <form onSubmit={submit} className="relative w-full max-w-sm bg-white rounded-2xl shadow-2xl p-6 sm:p-7">
        <button type="button" onClick={close} aria-label="Close" className="absolute top-3 right-3 p-2 rounded-lg hover:bg-slate-100 text-slate-500">
          <X size={20} />
        </button>
        <div className="w-12 h-12 rounded-xl flex items-center justify-center mb-4" style={{ backgroundColor: 'rgba(25, 60, 6, 0.1)', color: NAVY }}>
          <ShieldCheck size={24} />
        </div>
        <h2 id="two-step-title" className="text-xl font-bold" style={{ color: NAVY }}>Enter your code</h2>
        <p className="text-sm text-slate-600 mt-1 mb-5">
          {useBackup
            ? 'Type one of the backup codes you saved when you turned on two-step login. Each one works once.'
            : 'Open the authenticator app on your phone and type the 6-digit code it shows for Nestnbest.'}
        </p>
        <label htmlFor="two-step-code" className="block text-xs font-semibold text-slate-500 mb-1.5">{useBackup ? 'Backup code' : '6-digit code'}</label>
        <input
          id="two-step-code"
          ref={input}
          value={code}
          onChange={(e) => setCode(useBackup ? e.target.value.slice(0, 12) : e.target.value.replace(/\D/g, '').slice(0, 6))}
          inputMode={useBackup ? 'text' : 'numeric'}
          autoComplete="one-time-code"
          placeholder={useBackup ? 'abcd-efgh' : '123456'}
          className="w-full px-4 py-3 rounded-xl border border-slate-200 text-lg tracking-widest text-center text-slate-800 focus:outline-none focus:border-[#1E88E5]"
        />
        {error && <p role="alert" className="mt-3 px-3 py-2.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">{error}</p>}
        <button type="submit" disabled={busy || code.length < 6} className="w-full mt-5 px-5 py-3 rounded-xl text-white font-semibold disabled:opacity-50" style={{ backgroundColor: NAVY }}>
          {busy ? 'Checking...' : 'Sign in'}
        </button>
        <button type="button" onClick={() => { setUseBackup(!useBackup); setCode(''); setError('') }} className="w-full mt-3 text-sm font-semibold text-[#1E88E5] hover:underline">
          {useBackup ? 'Use the code from my app instead' : 'I cannot use my phone. Use a backup code'}
        </button>
      </form>
    </div>
  )
}

export default TwoStepPrompt
