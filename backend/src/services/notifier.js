// Sends emails and text messages.
// - Email: uses SMTP when SMTP_HOST is set, otherwise prints to the console.
// - SMS / WhatsApp: prints to the console until a provider (for example MSG91
//   or Twilio) is connected in sendSms below.
import nodemailer from 'nodemailer'
import config from '../config.js'
import { query } from '../db/pool.js'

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

export const sendEmail = async ({ to, subject, text, notify }) => {
  // Started first and not waited for here, so the email itself is never held up by it
  const saved = notify ? saveNotification(to, subject, text, notify) : null
  try {
    if (config.env === 'test') {
      testOutbox.push({ to, subject, text })
    } else if (!transporter) {
      logMessage('EMAIL (not sent, SMTP not configured)', to, `${subject}\n${text}`)
    } else {
      await transporter.sendMail({ from: config.smtp.from, to, subject, text })
    }
  } finally {
    await saved
  }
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
  await sendEmail({
    to,
    subject: 'Reset your Nestnbest password',
    text: `Hi ${name},\n\nUse this link to set a new password. It is valid for ${config.resetTokenTtlMinutes} minutes.\n\n${link}\n\nIf you did not ask for this, you can ignore this email.`,
  })
}

export const sendListingDecision = async ({ to, name, title, approved, reason, link = '/dashboard' }) => {
  await sendEmail({
    to,
    notify: {
      link,
      title: approved ? `"${title}" is approved and live` : `"${title}" was not approved`,
      body: approved ? 'Buyers can now see it on Nestnbest.' : `Reason: ${reason}`,
    },
    subject: approved ? 'Your Nestnbest listing is live' : 'Your Nestnbest listing needs changes',
    text: approved
      ? `Hi ${name},\n\nYour listing "${title}" has been approved and is now live on Nestnbest.\n\nYou can manage it from your dashboard: ${config.appUrl}/dashboard`
      : `Hi ${name},\n\nYour listing "${title}" was not approved.\n\nReason: ${reason}\n\nPlease update the listing from your dashboard and submit it again: ${config.appUrl}/dashboard`,
  })
}

export const sendListingTakenDown = async ({ to, name, title, reason, deleted }) => {
  await sendEmail({
    to,
    notify: { link: '/dashboard', title: deleted ? `"${title}" was removed by our team` : `"${title}" was taken down`, body: `Reason: ${reason}` },
    subject: deleted ? 'Your Nestnbest listing was removed' : 'Your Nestnbest listing was taken down',
    text: deleted
      ? `Hi ${name},\n\nOur team has removed your listing "${title}" from Nestnbest.\n\nReason: ${reason}\n\nIf you think this is a mistake, reply to this email or write to us: ${config.appUrl}/contact`
      : `Hi ${name},\n\nOur team has taken your listing "${title}" off the site.\n\nReason: ${reason}\n\nYou can correct the listing from your dashboard and submit it again: ${config.appUrl}/dashboard`,
  })
}

export const sendListingExpired = async ({ to, name, title }) => {
  await sendEmail({
    to,
    notify: { link: '/dashboard', body: 'Buyers can no longer see it. Renew it with one click if it is still available.' },
    subject: `Your listing "${title}" has expired`,
    text: `Hi ${name},\n\nYour listing "${title}" has been on Nestnbest for ${config.listingDays} days, so it is no longer shown to buyers.\n\nIf the property is still available, renew it with one click from your dashboard: ${config.appUrl}/dashboard`,
  })
}

// One email for every step of a visit: asked, confirmed, new time suggested, declined, cancelled
export const sendVisitUpdate = async ({ to, name, subject, lines, link }) => {
  await sendEmail({ to, subject, text: `Hi ${name},\n\n${lines.join('\n\n')}`, notify: { link } })
}

export const sendNewEnquiry = async ({ to, ownerName, title, buyerName, buyerPhone, buyerEmail, message }) => {
  await sendEmail({
    to,
    notify: { link: '/dashboard?tab=leads', body: `${buyerName}: ${message}` },
    subject: `New enquiry for "${title}"`,
    text: `Hi ${ownerName},\n\n${buyerName} is interested in your listing "${title}".\n\nMessage: ${message}\n\nPhone: ${buyerPhone || 'not given'}\nEmail: ${buyerEmail}\n\nReply soon: buyers usually choose the owner who answers first.\n\nYour dashboard: ${config.appUrl}/dashboard`,
  })
}
