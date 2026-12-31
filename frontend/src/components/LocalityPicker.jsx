import React, { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, Search, Check, Building2 } from 'lucide-react'

// Search page: tick several localities and see the properties of all of them together (F2.10)
const LocalityPicker = ({ options, selected, onToggle, onClear }) => {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const box = useRef(null)

  useEffect(() => {
    if (!open) return undefined
    const outside = (event) => { if (!box.current?.contains(event.target)) setOpen(false) }
    const escape = (event) => { if (event.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('mousedown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])

  // Ticked ones first (also those that came from a link and are not in the list), then the rest
  const shown = useMemo(() => {
    const lower = (v) => v.toLowerCase()
    const picked = new Set(selected.map(lower))
    const all = [...selected, ...options.filter((o) => !picked.has(lower(o)))]
    const wanted = lower(text.trim())
    return wanted ? all.filter((o) => lower(o).includes(wanted)) : all
  }, [options, selected, text])
  const isPicked = (name) => selected.some((s) => s.toLowerCase() === name.toLowerCase())

  const label = selected.length === 0 ? 'All localities' : selected.length === 1 ? selected[0] : `${selected.length} localities`
  return (
    <div ref={box} className="relative">
      <Building2 size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
      <button type="button" onClick={() => setOpen((v) => !v)} aria-haspopup="listbox" aria-expanded={open}
        className={`w-full sm:min-w-[190px] text-left pl-12 pr-10 py-3 rounded-xl border bg-white truncate transition-all duration-200 ${open ? 'border-blue-500 ring-2 ring-blue-100' : 'border-slate-200'} ${selected.length ? 'text-slate-900 font-medium' : 'text-slate-900'}`}>
        {label}
      </button>
      <ChevronDown size={16} className={`absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none transition-transform ${open ? 'rotate-180' : ''}`} />

      {open && (
        <div className="absolute z-30 mt-2 right-0 left-0 sm:left-auto sm:w-72 bg-white rounded-xl border border-slate-200 shadow-xl overflow-hidden">
          <div className="p-2 border-b border-slate-100 relative">
            <Search size={15} className="absolute left-5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="Find a locality" aria-label="Find a locality"
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-sm outline-none focus:border-blue-500" />
          </div>
          <ul role="listbox" aria-multiselectable="true" className="max-h-64 overflow-y-auto py-1">
            {shown.length === 0 && <li className="px-4 py-3 text-sm text-slate-500">No locality with that name. You can type it in the search box instead.</li>}
            {shown.map((name) => {
              const picked = isPicked(name)
              return (
                <li key={name} role="option" aria-selected={picked}>
                  <button type="button" onClick={() => onToggle(selected.find((s) => s.toLowerCase() === name.toLowerCase()) || name)}
                    className="w-full flex items-center gap-3 px-4 py-2 text-sm text-left hover:bg-slate-50">
                    <span className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${picked ? 'bg-[#193C06] border-[#193C06]' : 'border-slate-300'}`}>
                      {picked && <Check size={12} className="text-white" />}
                    </span>
                    <span className={picked ? 'font-semibold text-slate-900' : 'text-slate-700'}>{name}</span>
                  </button>
                </li>
              )
            })}
          </ul>
          <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-t border-slate-100 bg-slate-50">
            <button type="button" onClick={onClear} disabled={selected.length === 0} className="text-sm font-semibold text-slate-600 disabled:opacity-40">Clear</button>
            <button type="button" onClick={() => setOpen(false)} className="px-4 py-1.5 rounded-lg text-white text-sm font-semibold bg-[#193C06]">Done</button>
          </div>
        </div>
      )}
    </div>
  )
}

export default LocalityPicker
