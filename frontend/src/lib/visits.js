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

/* ---------- Visiting days and hours of a listing (null = any day, 8 am to 8 pm) ---------- */

export const VISIT_DAYS = [['mon', 'Mon'], ['tue', 'Tue'], ['wed', 'Wed'], ['thu', 'Thu'], ['fri', 'Fri'], ['sat', 'Sat'], ['sun', 'Sun']]
const slotLabel = (time) => (TIME_SLOTS.find(([value]) => value === time) || [time, time])[1]

// 'mon' ... 'sun' for a YYYY-MM-DD date
export const weekdayOf = (date) => ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][new Date(`${date}T12:00:00Z`).getUTCDay()]

// "Mon to Sat, 10:00 am to 6:00 pm" / "Sat, Sun, 8:00 am to 8:00 pm" / "Any day, 8:00 am to 8:00 pm"
export const describeVisitHours = (hours) => {
  if (!hours?.days?.length) return 'Any day, 8:00 am to 8:00 pm'
  const order = VISIT_DAYS.map(([id]) => id)
  const at = hours.days.map((d) => order.indexOf(d)).sort((a, b) => a - b)
  const inARow = at.length >= 3 && at[at.length - 1] - at[0] === at.length - 1
  const days = at.length === 7 ? 'Every day' : inARow ? `${VISIT_DAYS[at[0]][1]} to ${VISIT_DAYS[at[at.length - 1]][1]}` : at.map((i) => VISIT_DAYS[i][1]).join(', ')
  return `${days}, ${slotLabel(hours.from)} to ${slotLabel(hours.to)}`
}

// The time slots a buyer may pick for this listing
export const slotsFor = (hours) => (hours?.days?.length ? TIME_SLOTS.filter(([value]) => value >= hours.from && value <= hours.to) : TIME_SLOTS)

// The first date from "daysAhead" on that is a visiting day
export const firstVisitDay = (hours, daysAhead = 1) => {
  for (let i = daysAhead; i <= 30; i += 1) if (!hours?.days?.length || hours.days.includes(weekdayOf(indiaDate(i)))) return indiaDate(i)
  return indiaDate(daysAhead)
}
