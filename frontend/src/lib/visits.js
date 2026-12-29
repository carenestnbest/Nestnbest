// Shared by the visit form and the visit lists. Dates and times are always India time.

// Every half hour from 8:00 am to 8:00 pm: [['08:00', '8:00 am'], ...]
export const TIME_SLOTS = Array.from({ length: 25 }, (_, i) => {
  const hour = 8 + Math.floor(i / 2)
  const minute = i % 2 ? '30' : '00'
  const label = `${hour % 12 || 12}:${minute} ${hour < 12 ? 'am' : 'pm'}`
  return [`${String(hour).padStart(2, '0')}:${minute}`, label]
})

// 'YYYY-MM-DD' in India, some days from today
export const indiaDate = (daysAhead = 0) =>
  new Date(Date.now() + daysAhead * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })

export const formatVisit = (at) =>
  new Date(at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

export const VISIT_STATUS = {
  requested: { label: 'Waiting for reply', className: 'bg-amber-100 text-amber-700' },
  proposed: { label: 'New time suggested', className: 'bg-blue-50 text-[#1E88E5]' },
  confirmed: { label: 'Confirmed', className: 'bg-emerald-100 text-emerald-700' },
  declined: { label: 'Declined', className: 'bg-red-100 text-red-700' },
  cancelled: { label: 'Cancelled', className: 'bg-slate-100 text-slate-600' },
  completed: { label: 'Visit done', className: 'bg-slate-100 text-slate-600' },
}

export const isOpen = (visit) => ['requested', 'proposed', 'confirmed'].includes(visit.status)
