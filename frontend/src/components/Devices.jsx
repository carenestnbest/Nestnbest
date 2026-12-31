import React, { useCallback, useEffect, useState } from 'react'
import { Monitor, Smartphone, LogOut } from 'lucide-react'
import api from '../lib/api'

const when = (iso) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
// "Active now", "2 hours ago", "3 days ago"
const ago = (iso) => {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60000)
  if (minutes < 10) return 'Active now'
  if (minutes < 60) return `${minutes} minutes ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} ${hours === 1 ? 'hour' : 'hours'} ago`
  const days = Math.round(hours / 24)
  return `${days} ${days === 1 ? 'day' : 'days'} ago`
}

// Account → My profile: where this account is signed in, with a way to sign other devices out
const Devices = () => {
  const [devices, setDevices] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState('')

  const load = useCallback(() => api.get('/me/sessions').then((data) => setDevices(data.devices)).catch((err) => setError(err.message)), [])
  useEffect(() => { load() }, [load])

  const run = async (key, action) => {
    setBusy(key)
    setError('')
    setNotice('')
    try {
      const data = await action()
      setNotice(data.message)
    } catch (err) {
      setError(err.message)
    } finally {
      await load()
      setBusy('')
    }
  }

  if (!devices) return error ? <p className="text-sm text-red-600">{error}</p> : <p className="text-sm text-slate-400">Loading…</p>
  const others = devices.filter((d) => !d.current)
  return (
    <div>
      {error && <p className="text-sm text-red-600 mb-3">{error}</p>}
      {notice && <p className="text-sm text-emerald-700 mb-3">{notice}</p>}
      {devices.length === 0 && <p className="text-sm text-slate-500">This sign-in is older than this list. Log out and sign in again to see it here.</p>}
      <ul className="divide-y divide-slate-100">
        {devices.map((d) => {
          const Icon = d.phone ? Smartphone : Monitor
          return (
            <li key={d.id} className="py-3 flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center shrink-0"><Icon size={18} className="text-slate-500" /></div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-slate-800">
                  {d.device}
                  {d.current && <span className="ml-2 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-xs font-semibold">This device</span>}
                </p>
                <p className="text-xs text-slate-500 break-words">{d.current ? 'Active now' : ago(d.lastSeenAt)} · signed in {when(d.signedInAt)}{d.ip ? ` · ${d.ip}` : ''}</p>
              </div>
              {!d.current && (
                <button type="button" disabled={!!busy} onClick={() => run(d.id, () => api.delete(`/me/sessions/${d.id}`))}
                  className="shrink-0 px-3 py-1.5 rounded-lg border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50 disabled:opacity-50">
                  {busy === d.id ? 'Signing out…' : 'Sign out'}
                </button>
              )}
            </li>
          )
        })}
      </ul>
      {others.length > 0 && (
        <button type="button" disabled={!!busy} onClick={() => run('all', () => api.post('/me/sessions/sign-out-others'))}
          className="mt-3 inline-flex items-center gap-2 px-5 py-2.5 rounded-lg border border-red-200 text-red-600 text-sm font-semibold hover:bg-red-50 disabled:opacity-50">
          <LogOut size={14} />
          {busy === 'all' ? 'Signing out…' : 'Sign out of all other devices'}
        </button>
      )}
      <p className="text-xs text-slate-400 mt-3">See a device you do not know? Sign it out, then change your password.</p>
    </div>
  )
}

export default Devices
