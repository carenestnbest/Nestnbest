// Reminder emails, checked every hour:
//  - to the lister, three days before a live listing expires
//  - to the buyer and the lister, within a day before a confirmed visit
import { sendMonthlyReports } from './monthlyReport.js'
import config from '../config.js'
import { query } from '../db/pool.js'
import { sendEmail } from './notifier.js'

const REMIND_DAYS_BEFORE_EXPIRY = 3

const when = (at) =>
  new Date(at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

const send = (message) => sendEmail(message).catch((err) => console.error('Could not send a reminder:', err.message))

export const sendExpiryReminders = async () => {
  // Marked first, so a listing is never reminded twice even if two checks overlap
  const { rows } = await query(
    `UPDATE properties p SET expiry_reminder_for = p.published_at
     FROM users u
     WHERE u.id = p.owner_id AND u.status = 'active' AND p.status = 'live'
       AND p.published_at < now() - make_interval(days => $1)
       AND p.expiry_reminder_for IS DISTINCT FROM p.published_at
     RETURNING p.title, p.published_at, u.email, u.first_name`,
    [Math.max(0, config.listingDays - REMIND_DAYS_BEFORE_EXPIRY)],
  )
  for (const row of rows) {
    const expires = new Date(new Date(row.published_at).getTime() + config.listingDays * 86_400_000)
    await send({
      to: row.email,
      notify: { kind: 'listings', link: '/dashboard', body: 'Renew it from your dashboard once it has expired, or mark it sold or rented.' },
      wording: ['listing.expiring', {
        name: row.first_name, title: row.title, days: config.listingDays, dashboard: `${config.appUrl}/dashboard`,
        date: expires.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'long', year: 'numeric' }),
      }],
    })
  }
  return rows.length
}

export const sendVisitReminders = async () => {
  const { rows } = await query(
    `UPDATE visits v SET reminded_at = now()
     FROM users b, users o
     WHERE b.id = v.buyer_id AND o.id = v.owner_id
       AND v.status = 'confirmed' AND v.reminded_at IS NULL
       AND v.visit_at > now() AND v.visit_at < now() + interval '24 hours'
     RETURNING v.property_title, v.visit_at, v.buyer_name, v.buyer_phone,
               b.email AS buyer_email, b.first_name AS buyer_first_name, o.email AS owner_email, o.first_name AS owner_first_name`,
  )
  for (const v of rows) {
    await send({
      to: v.buyer_email,
      notify: { kind: 'visits', link: '/account?tab=visits', body: `On ${when(v.visit_at)}.` },
      wording: ['visit.reminderBuyer', { name: v.buyer_first_name, title: v.property_title, when: when(v.visit_at), link: `${config.appUrl}/account?tab=visits` }],
    })
    await send({
      to: v.owner_email,
      notify: { kind: 'visits', link: '/dashboard?tab=visits', body: `${v.buyer_name} is coming on ${when(v.visit_at)}.` },
      wording: ['visit.reminderLister', { name: v.owner_first_name, buyer: v.buyer_name, title: v.property_title, when: when(v.visit_at), phone: v.buyer_phone || 'not given', link: `${config.appUrl}/dashboard?tab=visits` }],
    })
  }
  return rows.length
}

// The leads a lister chose to follow up today (F7.8): one email per lister, sent once per chosen day.
// A day that was missed (server off) is still reminded about, at the next check.
export const sendFollowUpReminders = async () => {
  const { rows } = await query(
    `UPDATE leads l SET follow_up_reminded_for = l.follow_up_on
     FROM users o
     WHERE o.id = l.owner_id AND o.status = 'active'
       AND l.follow_up_on <= (now() AT TIME ZONE 'Asia/Kolkata')::date
       AND l.follow_up_reminded_for IS DISTINCT FROM l.follow_up_on
       AND l.status NOT IN ('closed', 'lost')
     RETURNING l.owner_id, l.buyer_name, l.buyer_phone, l.property_title, l.follow_up_on, o.email, o.first_name`,
  )
  const byOwner = new Map()
  for (const row of rows) byOwner.set(row.owner_id, [...(byOwner.get(row.owner_id) || []), row])
  for (const leads of byOwner.values()) {
    const shown = leads.slice(0, 15).map((l) => `- ${l.buyer_name}${l.buyer_phone ? `, ${l.buyer_phone}` : ''}, about "${l.property_title}"`)
    if (leads.length > shown.length) shown.push(`...and ${leads.length - shown.length} more`)
    const count = `${leads.length} ${leads.length === 1 ? 'lead' : 'leads'}`
    await send({
      to: leads[0].email,
      notify: { kind: 'leads', link: '/dashboard?tab=leads&due=1', title: `Follow up today: ${count}`, body: leads.slice(0, 3).map((l) => l.buyer_name).join(', ') + (leads.length > 3 ? ` and ${leads.length - 3} more` : '') },
      wording: ['enquiry.followUp', { name: leads[0].first_name, count, leads: shown.join('\n'), link: `${config.appUrl}/dashboard?tab=leads&due=1` }],
    })
  }
  return rows.length
}

// Checks once at start-up and then every hour
export const startReminderTimer = () => {
  const run = async () => {
    try {
      const [listings, visits] = [await sendExpiryReminders(), await sendVisitReminders()]
      const followUps = await sendFollowUpReminders()
      if (followUps) console.log(`Follow-up reminders sent for ${followUps} lead(s).`)
      if (listings || visits) console.log(`Reminders sent: ${listings} listing(s) expiring soon, ${visits} visit(s) coming up.`)
      // In the first week of a month: last month's report to each lister, once
      const reports = await sendMonthlyReports()
      if (reports) console.log(`Monthly reports sent to ${reports} lister(s).`)
    } catch (err) {
      console.error('Could not send reminders:', err.message)
    }
  }
  run()
  setInterval(run, 60 * 60 * 1000).unref()
}
