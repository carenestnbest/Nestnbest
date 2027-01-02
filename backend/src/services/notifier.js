// Sends emails and text messages.
// - Email: uses SMTP when SMTP_HOST is set, otherwise prints to the console.
// - SMS / WhatsApp: prints to the console until a provider (for example MSG91
//   or Twilio) is connected in sendSms below.
import nodemailer from 'nodemailer'
import config from '../config.js'
import { query } from '../db/pool.js'
import { renderEmail } from './emailTemplate.js'
import { unsubscribeLink } from '../routes/unsubscribe.js'
import { emailWording } from './emailWording.js'

let transporter = null
if (config.smtp.host) {
  transporter = nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.port === 465,
    auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
  })
}

const logMessage = (kind, to, text) => {
  if (config.env !== 'test') console.log(`\n[${kind} -> ${to}]\n${text}\n`)
}

// Emails "sent" while the automated tests run, so the tests can check them
export const testOutbox = []

// The same message for the bell in the site header. It is saved for the account that owns the
// email address, so the person sees it even while real email is not set up or lands in spam.
//   notify: { link: '/dashboard?tab=leads', title?: defaults to the subject, body?: defaults to the first paragraph }
const saveNotification = async (to, subject, text, notify) => {
  const body = notify.body ?? (text.split('\n\n')[1] || '')
  await query(
    `INSERT INTO notifications (user_id, title, body, link)
     SELECT id, $2, $3, $4 FROM users WHERE lower(email) = lower($1)`,
    [to, (notify.title || subject).slice(0, 200), body.replace(/\s+/g, ' ').trim().slice(0, 400) || null, notify.link || null],
  ).catch((err) => console.error('Could not save a notification:', err.message))
  // Each person keeps their latest 200
  await query(
    `DELETE FROM notifications n USING users u
     WHERE u.id = n.user_id AND lower(u.email) = lower($1)
       AND n.id NOT IN (SELECT id FROM notifications WHERE user_id = u.id ORDER BY created_at DESC LIMIT 200)`,
    [to],
  ).catch(() => {})
}

// The kinds of alert a person can switch off in Account -> Profile. Anything sent without a kind
// (one-time codes, password resets, a listing rejected or taken down by the team) always goes out.
export const NOTIFICATION_KINDS = ['leads', 'visits', 'listings', 'searches', 'prices', 'requirements', 'reviews', 'requests', 'messages']

// What the account behind an email address has switched off, e.g. ['searches.email']
// The account behind an email address: its id and what it has switched off, e.g. ['searches.email']
const accountOf = async (to) => {
  const { rows } = await query('SELECT id, notifications_off FROM users WHERE lower(email) = lower($1)', [to]).catch(() => ({ rows: [] }))
  return { id: rows[0]?.id || null, off: rows[0]?.notifications_off || [] }
}

// The time "now"; the tests set it to check quiet hours
export const clock = { now: () => new Date() }

const IST = 5.5 * 3_600_000
// When an alert email written now may go out: null = right away, otherwise the end of quiet hours.
// Quiet hours are in India time and may run over midnight (22 to 7).
export const quietUntil = (now = clock.now()) => {
  const { quietHours, quietStart: start, quietEnd: end } = config
  if (!quietHours || start === end) return null
  const india = new Date(now.getTime() + IST)
  const hour = india.getUTCHours()
  const quiet = start < end ? hour >= start && hour < end : hour >= start || hour < end
  if (!quiet) return null
  let until = Date.UTC(india.getUTCFullYear(), india.getUTCMonth(), india.getUTCDate(), end) - IST
  if (until <= now.getTime()) until += 86_400_000
  return new Date(until)
}

// Hands one email to the mail server (or the console / the test outbox)
const deliver = async ({ to, subject, text, stopLink = null, canSwitchOff = false }) => {
  // The branded version; the plain text goes along for mail programs that do not show HTML
  const html = renderEmail({ subject, text, canSwitchOff, stopLink })
  if (config.env === 'test') {
    testOutbox.push({ to, subject, text, html })
  } else if (!transporter) {
    logMessage('EMAIL (not sent, SMTP not configured)', to, `${subject}\n${text}`)
  } else {
    await transporter.sendMail({
      from: config.smtp.from, to, subject, text, html,
      // Lets Gmail, Outlook and others show their own "Unsubscribe" button next to the sender
      ...(stopLink ? { headers: { 'List-Unsubscribe': `<${stopLink.replace('/unsubscribe?', '/api/unsubscribe?')}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } } : {}),
    })
  }
}

// Emails on their way. Most are started without being waited for, so a slow mail server never holds
// up a page; the tests wait for them here.
const pending = new Set()
export const emailsDone = () => Promise.allSettled([...pending])

//   wording: ['listing.approved', { name, title }] takes the subject and text from the email wording
//   an admin can change, in place of `subject` and `text`
export const sendEmail = (email) => {
  const sending = sendNow(email)
  pending.add(sending)
  sending.catch(() => {}).finally(() => pending.delete(sending))
  return sending
}

const sendNow = async ({ to, subject, text, notify, wording }) => {
  if (wording) ({ subject, text } = await emailWording(...wording))
  const account = notify?.kind ? await accountOf(to) : { id: null, off: [] }
  const wantsEmail = !account.off.includes(`${notify?.kind}.email`)
  const wantsBell = !account.off.includes(`${notify?.kind}.bell`)
  // Emails of a kind that can be switched off carry a link that stops them with one click
  const stopLink = account.id ? unsubscribeLink(account.id, notify.kind) : null
  if (stopLink) text = `${text}\n\nTo stop emails like this one: ${stopLink}`
  // Started first and not waited for here, so the email itself is never held up by it
  const saved = notify && wantsBell ? saveNotification(to, subject, text, notify) : null
  try {
    if (!wantsEmail) {
      // The person asked not to be emailed about this
    } else if (!account.id) {
      // Codes, password resets and decisions of the team: always sent, and sent at once
      await deliver({ to, subject, text, canSwitchOff: Boolean(notify?.kind) })
    } else {
      // An alert to an account: at most so many in 24 hours, and none during the night
      const now = clock.now()
      const recent = await query(`SELECT count(*)::int AS count FROM email_outbox WHERE user_id = $1 AND created_at > $2::timestamptz - interval '24 hours'`, [account.id, now])
      if (recent.rows[0].count < config.emailsPerDay) {
        const holdUntil = quietUntil(now)
        await query(
          `INSERT INTO email_outbox (user_id, to_email, subject, body, stop_link, created_at, send_after, sent_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [account.id, to, subject, text, stopLink, now, holdUntil, holdUntil ? null : now],
        )
        if (!holdUntil) await deliver({ to, subject, text, stopLink, canSwitchOff: true })
      }
    }
  } finally {
    await saved
  }
}

// Sends the emails that waited through quiet hours. Returns how many went out.
export const sendHeldEmails = async (now = clock.now()) => {
  // Marked first, so an email is never sent twice even if two checks overlap
  const { rows } = await query(
    `UPDATE email_outbox SET sent_at = $1 WHERE sent_at IS NULL AND send_after <= $1 RETURNING to_email, subject, body, stop_link`,
    [now],
  )
  for (const row of rows) {
    await deliver({ to: row.to_email, subject: row.subject, text: row.body, stopLink: row.stop_link, canSwitchOff: true })
      .catch((err) => console.error('Could not send a held email:', err.message))
  }
  await query(`DELETE FROM email_outbox WHERE created_at < now() - interval '14 days'`)
  return rows.length
}

// Checks once at start-up and then every five minutes
export const startHeldEmailTimer = () => {
  const run = () => sendHeldEmails()
    .then((count) => { if (count) console.log(`Sent ${count} email(s) that waited through quiet hours.`) })
    .catch((err) => console.error('Could not send the held emails:', err.message))
  run()
  setInterval(run, 5 * 60_000).unref()
}

export const sendSms = async ({ to, text, channel = 'sms' }) => {
  // TODO: connect an SMS / WhatsApp provider here before launch.
  logMessage(`${channel.toUpperCase()} (not sent, provider not configured)`, to, text)
}

export const sendOtp = async ({ channel, target, code }) => {
  const text = `${code} is your Nestnbest verification code. It is valid for ${config.otpTtlMinutes} minutes. Do not share it with anyone.`
  if (channel === 'email') {
    await sendEmail({ to: target, subject: 'Your Nestnbest verification code', text })
  } else {
    await sendSms({ to: target, text, channel })
  }
}

export const sendPasswordReset = async ({ to, name, link }) => {
  await sendEmail({ to, wording: ['password.reset', { name, link, minutes: config.resetTokenTtlMinutes }] })
}

export const sendListingDecision = async ({ to, name, title, approved, reason, link = '/dashboard' }) => {
  await sendEmail({
    to,
    notify: {
      // An approval can be switched off; a refusal always reaches the lister
      kind: approved ? 'listings' : undefined,
      link,
      title: approved ? `"${title}" is approved and live` : `"${title}" was not approved`,
      body: approved ? 'Buyers can now see it on Nestnbest.' : `Reason: ${reason}`,
    },
    wording: [approved ? 'listing.approved' : 'listing.rejected', { name, title, reason, dashboard: `${config.appUrl}/dashboard` }],
  })
}

export const sendListingTakenDown = async ({ to, name, title, reason, deleted }) => {
  await sendEmail({
    to,
    notify: { link: '/dashboard', title: deleted ? `"${title}" was removed by our team` : `"${title}" was taken down`, body: `Reason: ${reason}` },
    wording: [deleted ? 'listing.removed' : 'listing.takenDown', { name, title, reason, dashboard: `${config.appUrl}/dashboard`, contact: `${config.appUrl}/contact` }],
  })
}

export const sendListingExpired = async ({ to, name, title }) => {
  await sendEmail({
    to,
    notify: { kind: 'listings', link: '/dashboard', body: 'Buyers can no longer see it. Renew it with one click if it is still available.' },
    wording: ['listing.expired', { name, title, days: config.listingDays, dashboard: `${config.appUrl}/dashboard` }],
  })
}

export const sendCallbackRequest = async ({ to, ownerName, title, buyerName, buyerPhone, time }) => {
  await sendEmail({
    to,
    notify: { kind: 'leads', link: '/dashboard?tab=leads', body: `${buyerName} asked for a call back (${time}): ${buyerPhone}` },
    wording: ['enquiry.callback', { name: ownerName, title, buyer: buyerName, phone: buyerPhone, time, dashboard: `${config.appUrl}/dashboard?tab=leads` }],
  })
}

export const sendNewEnquiry = async ({ to, ownerName, title, buyerName, buyerPhone, buyerEmail, message }) => {
  await sendEmail({
    to,
    notify: { kind: 'leads', link: '/dashboard?tab=leads', body: `${buyerName}: ${message}` },
    wording: ['enquiry.new', {
      name: ownerName, title, buyer: buyerName, message, phone: buyerPhone || 'not given', email: buyerEmail, dashboard: `${config.appUrl}/dashboard`,
    }],
  })
}
