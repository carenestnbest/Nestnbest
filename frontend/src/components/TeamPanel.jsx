import React, { useState } from 'react'
import { UsersRound, Trash2, ChevronDown, ChevronUp } from 'lucide-react'
import api from '../lib/api'

const NAVY = '#193C06'
const input = 'px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-[#1E88E5]'

// Dashboard → Leads, for builders and consultants: the people of the team. They have no login;
// the lister gives leads to them and sends the details on WhatsApp.
const TeamPanel = ({ team, onTeam }) => {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const run = async (work) => {
    setBusy(true)
    setError('')
    try {
      onTeam(await work())
      return true
    } catch (err) {
      setError(err.fields?.[0]?.message || err.message)
      return false
    } finally {
      setBusy(false)
    }
  }
  const add = async (event) => {
    event.preventDefault()
    if (await run(() => api.post('/team', { name, phone }))) { setName(''); setPhone('') }
  }
  const remove = (member) => {
    const note = member.openLeads > 0 ? ` Their ${member.openLeads} open ${member.openLeads === 1 ? 'lead stays' : 'leads stay'} with you, given to nobody.` : ''
    if (window.confirm(`Remove ${member.name} from your team?${note}`)) run(() => api.delete(`/team/${member.id}`))
  }

  return (
    <div className="mb-5 rounded-2xl bg-white border border-slate-100 shadow-sm">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="w-full flex items-center gap-3 px-5 py-3.5 text-left">
        <UsersRound size={18} className="text-slate-400 shrink-0" />
        <span className="flex-1 min-w-0">
          <span className="font-semibold text-slate-800">My team</span>
          <span className="text-sm text-slate-500"> · {team.members.length === 0 ? 'Add the people who follow up leads for you' : `${team.members.length} ${team.members.length === 1 ? 'person' : 'people'}`}</span>
        </span>
        {open ? <ChevronUp size={16} className="text-slate-400" /> : <ChevronDown size={16} className="text-slate-400" />}
      </button>
      {open && (
        <div className="px-5 pb-5 border-t border-slate-100">
          <p className="text-sm text-slate-500 mt-3">To give a lead to someone, open the "Give this lead to" box inside that lead (below the buyer's phone and email), then send them the details on WhatsApp. Team members do not get a login.</p>
          {team.members.length > 0 && (
            <ul className="mt-3 divide-y divide-slate-100">
              {team.members.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5 text-sm">
                  <span className="font-semibold text-slate-800 break-words">{m.name}</span>
                  <span className="text-slate-500 tabular-nums">{m.phone}</span>
                  <span className="text-slate-500">{m.openLeads} open {m.openLeads === 1 ? 'lead' : 'leads'}</span>
                  <button type="button" onClick={() => remove(m)} disabled={busy} className="ml-auto inline-flex items-center gap-1 text-red-600 font-medium hover:underline disabled:opacity-50"><Trash2 size={14} />Remove</button>
                </li>
              ))}
            </ul>
          )}
          {team.members.length < team.max && (
            <form onSubmit={add} className="flex flex-wrap items-end gap-2 mt-4">
              <div>
                <label htmlFor="team-name" className="block text-xs font-semibold text-slate-500 mb-1">Name</label>
                <input id="team-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className={`${input} w-44`} />
              </div>
              <div>
                <label htmlFor="team-phone" className="block text-xs font-semibold text-slate-500 mb-1">Phone (WhatsApp)</label>
                <input id="team-phone" value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" maxLength={18} className={`${input} w-40`} />
              </div>
              <button type="submit" disabled={busy || !name.trim() || !phone.trim()} className="px-4 py-2 rounded-lg text-white text-sm font-semibold disabled:opacity-50" style={{ backgroundColor: NAVY }}>Add to team</button>
            </form>
          )}
          {error && <p className="text-sm text-red-600 mt-2">{error}</p>}
        </div>
      )}
    </div>
  )
}

export default TeamPanel
