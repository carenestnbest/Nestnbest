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
      subject: `Reminder: your visit to "${v.property_title}"`,
      text: `Hi ${v.buyer_first_name},\n\nThis is a reminder of your visit to "${v.property_title}" on ${when(v.visit_at)}.\n\nThe lister's phone number is with the visit in your account. If you cannot make it, please cancel there so they are not kept waiting.\n\nYour visits: ${config.appUrl}/account?tab=visits`,
    })
    await send({
      to: v.owner_email,
      notify: { kind: 'visits', link: '/dashboard?tab=visits', body: `${v.buyer_name} is coming on ${when(v.visit_at)}.` },
      subject: `Reminder: visit to "${v.property_title}"`,
      text: `Hi ${v.owner_first_name},\n\n${v.buyer_name} is visiting "${v.property_title}" on ${when(v.visit_at)}.\n\nTheir phone: ${v.buyer_phone || 'not given'}\n\nYour visits: ${config.appUrl}/dashboard?tab=visits`,
    })
  }
  return rows.length
}

// Checks once at start-up and then every hour
export const startReminderTimer = () => {
  const run = async () => {
    try {
      const [listings, visits] = [await sendExpiryReminders(), await sendVisitReminders()]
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
