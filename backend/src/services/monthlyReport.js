// Once a month each lister gets an email: how many views, leads and visit requests each of their
// listings had in the month that just ended (F17.4).
import config from '../config.js'
import { query } from '../db/pool.js'
import { sendEmail } from './notifier.js'
import { responseOf } from './responseTime.js'

const IST = 5.5 * 3_600_000
const SEND_UNTIL_DAY = 7
const MAX_LINES = 10
const plural = (n, one, many) => `${n.toLocaleString('en-IN')} ${n === 1 ? one : many}`
const line = (r) => `${plural(r.views, 'view', 'views')}, ${plural(r.leads, 'new lead', 'new leads')}, ${plural(r.visits, 'visit request', 'visit requests')}`

// The calendar month before `now`, in India time
export const lastMonth = (now = new Date()) => {
  const india = new Date(now.getTime() + IST)
  const startDay = new Date(Date.UTC(india.getUTCFullYear(), india.getUTCMonth() - 1, 1))
  const endDay = new Date(Date.UTC(india.getUTCFullYear(), india.getUTCMonth(), 1))
  return {
    key: startDay.toISOString().slice(0, 10),
    endKey: endDay.toISOString().slice(0, 10),
    start: new Date(startDay.getTime() - IST),
    end: new Date(endDay.getTime() - IST),
    name: startDay.toLocaleDateString('en-IN', { timeZone: 'UTC', month: 'long', year: 'numeric' }),
    dayOfMonth: india.getUTCDate(),
  }
}

// Sends the report for last month to every lister who has not had it yet. Returns how many went out.
//   force: send whatever the day of the month (the timer only sends in the first week)
export const sendMonthlyReports = async ({ now = new Date(), force = false } = {}) => {
  const month = lastMonth(now)
  if (!force && month.dayOfMonth > SEND_UNTIL_DAY) return 0
  // Marked first, so nobody gets the report twice even if two checks overlap
  const listers = await query(
    `UPDATE users u SET monthly_report_for = $1
     WHERE u.status = 'active' AND u.monthly_report_for IS DISTINCT FROM $1::date
       AND EXISTS (SELECT 1 FROM properties p WHERE p.owner_id = u.id AND p.published_at < $2
                   AND (p.status = 'live' OR EXISTS (SELECT 1 FROM property_daily_views v WHERE v.property_id = p.id AND v.day >= $1::date AND v.day < $3::date)))
     RETURNING u.id, u.email, u.first_name`,
    [month.key, month.end, month.endKey],
  )
  let sent = 0
  for (const lister of listers.rows) {
    const { rows } = await query(
      `SELECT p.title,
              coalesce((SELECT sum(v.views) FROM property_daily_views v WHERE v.property_id = p.id AND v.day >= $2::date AND v.day < $3::date), 0)::int AS views,
              (SELECT count(*)::int FROM leads l WHERE l.property_id = p.id AND l.created_at >= $4 AND l.created_at < $5) AS leads,
              (SELECT count(*)::int FROM visits t WHERE t.property_id = p.id AND t.created_at >= $4 AND t.created_at < $5) AS visits
       FROM properties p WHERE p.owner_id = $1 AND p.published_at < $5
       ORDER BY views DESC, leads DESC, p.published_at DESC`,
      [lister.id, month.key, month.endKey, month.start, month.end],
    )
    if (rows.length === 0) continue
    const total = rows.reduce((sum, r) => ({ views: sum.views + r.views, leads: sum.leads + r.leads, visits: sum.visits + r.visits }), { views: 0, leads: 0, visits: 0 })
    const waiting = (await query(`SELECT count(*)::int AS count FROM leads WHERE owner_id = $1 AND status = 'new'`, [lister.id])).rows[0].count
    const reply = await responseOf(lister.id)
    const shown = rows.slice(0, MAX_LINES)
    const parts = [
      `Hi ${lister.first_name},`,
      `Here is how your ${rows.length === 1 ? 'listing' : 'listings'} did on Nestnbest in ${month.name}.`,
      ...(rows.length > 1 ? [`All ${rows.length} listings together: ${line(total)}.`] : []),
      shown.map((r, i) => `${i + 1}. "${r.title}": ${line(r)}`).join('\n') + (rows.length > shown.length ? `\n...and ${rows.length - shown.length} more in your dashboard.` : ''),
      ...(reply.words ? [`You usually answer a new lead ${reply.words}.`] : []),
      ...(waiting > 0 ? [`${plural(waiting, 'lead is', 'leads are')} still marked New. Buyers usually choose the lister who answers first: ${config.appUrl}/dashboard?tab=leads`] : []),
      ...(total.views === 0 ? ['No views this month. Clear photos, the right price and a full description bring more buyers to a listing.'] : []),
      `Your dashboard: ${config.appUrl}/dashboard`,
    ]
    await sendEmail({
      to: lister.email,
      notify: { kind: 'listings', link: '/dashboard', body: `${line(total)}.` },
      subject: `Your Nestnbest report for ${month.name}`,
      text: parts.join('\n\n'),
    }).catch((err) => console.error('Could not send a monthly report:', err.message))
    sent += 1
  }
  return sent
}
