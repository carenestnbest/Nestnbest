import React, { useEffect, useState } from 'react'
import { ShieldCheck, Copy, Check } from 'lucide-react'
import api from '../lib/api'

const NAVY = '#193C06'
const inputClass = 'w-full px-4 py-2.5 rounded-lg border border-slate-200 text-sm text-slate-800 focus:outline-none focus:border-[#1E88E5]'
const labelClass = 'block text-xs font-semibold text-slate-500 mb-1.5'
const primary = 'px-5 py-2.5 rounded-lg text-white text-sm font-semibold disabled:opacity-50'
const plain = 'px-5 py-2.5 rounded-lg border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50'

// Account → Profile: turn two-step login on or off.
// onChange is called with true/false so the rest of the page knows.
const TwoStepBox = ({ onChange }) => {
  const [status, setStatus] = useState(null) // { enabled, enabledAt, backupCodesLeft }
  const [view, setView] = useState('idle') // idle | setup | codes | off
  const [setup, setSetup] = useState(null) // { key, qr }
  const [codes, setCodes] = useState([])
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)

  const load = () => api.get('/me/two-step').then(setStatus).catch((err) => setError(err.message))
  useEffect(() => { load() }, [])

  const run = async (work) => {
    setBusy(true)
    setError('')
    try {
      await work()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  const start = () => run(async () => {
    setSetup(await api.post('/me/two-step/setup'))
    setCode('')
    setView('setup')
  })
  const confirm = (e) => {
    e.preventDefault()
    run(async () => {
      const res = await api.post('/me/two-step/enable', { code })
      setCodes(res.backupCodes)
      setView('codes')
      onChange?.(true)
      await load()
    })
  }
  const turnOff = (e) => {
    e.preventDefault()
    run(async () => {
      await api.post('/me/two-step/disable', { password, code })
      setView('idle')
      setPassword('')
      setCode('')
      onChange?.(false)
      await load()
    })
  }
  const cancel = () => { setView('idle'); setError(''); setCode(''); setPassword('') }
  const copyCodes = async () => {
    try {
      await navigator.clipboard.writeText(codes.join('\n'))
      setCopied(true)
    } catch {
      setError('Could not copy. Please write the codes down.')
    }
  }

  if (!status) return <div className="h-16 rounded-xl bg-slate-100 animate-pulse" />

  return (
    <div>
      {view === 'idle' && (
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="flex items-center gap-2 text-sm">
            <ShieldCheck size={18} className={status.enabled ? 'text-emerald-600' : 'text-slate-400'} />
            {status.enabled ? (
              <span className="text-slate-700"><b className="text-emerald-700">On.</b> {status.backupCodesLeft} backup {status.backupCodesLeft === 1 ? 'code' : 'codes'} left.</span>
            ) : (
              <span className="text-slate-600"><b>Off.</b> Only your password is needed to sign in.</span>
            )}
          </p>
          {status.enabled
            ? <button onClick={() => { setView('off'); setCode('') }} className={plain}>Turn off</button>
            : <button onClick={start} disabled={busy} className={primary} style={{ backgroundColor: NAVY }}>{busy ? 'Starting...' : 'Turn on'}</button>}
        </div>
      )}

      {view === 'setup' && setup && (
        <form onSubmit={confirm} className="space-y-5">
          <ol className="space-y-4 text-sm text-slate-700 list-decimal pl-5">
            <li>On your phone, install an authenticator app such as <b>Google Authenticator</b> or <b>Microsoft Authenticator</b>.</li>
            <li>
              In the app, choose "Add account" or "+", then scan this code with the phone's camera.
              <img src={setup.qr} alt="QR code to scan with your authenticator app" width="200" height="200" className="mt-3 rounded-xl border border-slate-200 bg-white p-2" />
              <span className="block mt-3 text-xs text-slate-500">Cannot scan? Choose "Enter a setup key" in the app and type this key:</span>
              <code className="block mt-1 px-3 py-2 rounded-lg bg-slate-50 border border-slate-100 font-mono text-sm break-all select-all">{setup.key}</code>
            </li>
            <li>
              The app now shows a 6-digit code for Nestnbest. Type it here.
              <div className="mt-3 max-w-[12rem]">
                <label className={labelClass} htmlFor="two-step-first">6-digit code</label>
                <input id="two-step-first" className={`${inputClass} text-center tracking-widest text-base`} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" placeholder="123456" />
              </div>
            </li>
          </ol>
          <div className="flex flex-wrap gap-3">
            <button type="submit" disabled={busy || code.length !== 6} className={primary} style={{ backgroundColor: NAVY }}>{busy ? 'Checking...' : 'Turn on two-step login'}</button>
            <button type="button" onClick={cancel} className={plain}>Cancel</button>
          </div>
        </form>
      )}

      {view === 'codes' && (
        <div>
          <p className="px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-sm font-medium text-emerald-800">Two-step login is on. From now on, signing in asks for a code from your app.</p>
          <h3 className="font-bold mt-5" style={{ color: NAVY }}>Save these backup codes now</h3>
          <p className="text-sm text-slate-600 mt-1">If you lose your phone, one of these codes lets you sign in. Each works once. They are shown only this one time, so write them down or keep them somewhere safe.</p>
          <ul className="grid grid-cols-2 gap-2 mt-4 max-w-xs font-mono text-sm">
            {codes.map((c) => <li key={c} className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-100 text-center select-all">{c}</li>)}
          </ul>
          <div className="flex flex-wrap gap-3 mt-5">
            <button type="button" onClick={copyCodes} className={`${plain} inline-flex items-center gap-2`}>{copied ? <Check size={15} /> : <Copy size={15} />}{copied ? 'Copied' : 'Copy the codes'}</button>
            <button type="button" onClick={() => { setCodes([]); setView('idle') }} className={primary} style={{ backgroundColor: NAVY }}>I have saved them</button>
          </div>
        </div>
      )}

      {view === 'off' && (
        <form onSubmit={turnOff} className="space-y-4">
          <p className="text-sm text-slate-600">To turn two-step login off, enter your password and a code from your app (or a backup code).</p>
          <div className="grid sm:grid-cols-2 gap-4 max-w-lg">
            <div>
              <label className={labelClass} htmlFor="two-step-password">Password</label>
              <input id="two-step-password" type="password" autoComplete="current-password" className={inputClass} value={password} onChange={(e) => setPassword(e.target.value)} required />
            </div>
            <div>
              <label className={labelClass} htmlFor="two-step-off-code">Code</label>
              <input id="two-step-off-code" className={inputClass} value={code} onChange={(e) => setCode(e.target.value.slice(0, 12))} autoComplete="one-time-code" required />
            </div>
          </div>
          <div className="flex flex-wrap gap-3">
            <button type="submit" disabled={busy} className="px-5 py-2.5 rounded-lg border border-red-200 text-red-600 text-sm font-semibold hover:bg-red-50 disabled:opacity-50">{busy ? 'Turning off...' : 'Turn off two-step login'}</button>
            <button type="button" onClick={cancel} className={plain}>Cancel</button>
          </div>
        </form>
      )}

      {error && <p role="alert" className="mt-4 px-3 py-2.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">{error}</p>}
    </div>
  )
}

export default TwoStepBox
