// Sends emails and text messages.
// - Email: uses SMTP when SMTP_HOST is set, otherwise prints to the console.
// - SMS / WhatsApp: prints to the console until a provider (for example MSG91
//   or Twilio) is connected in sendSms below.
import nodemailer from 'nodemailer'
import config from '../config.js'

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

export const sendEmail = async ({ to, subject, text }) => {
  if (config.env === 'test') {
    testOutbox.push({ to, subject, text })
    return
  }
  if (!transporter) {
    logMessage('EMAIL (not sent, SMTP not configured)', to, `${subject}\n${text}`)
    return
  }
  await transporter.sendMail({ from: config.smtp.from, to, subject, text })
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

export const sendListingDecision = async ({ to, name, title, approved, reason }) => {
  await sendEmail({
    to,
    subject: approved ? 'Your Nestnbest listing is live' : 'Your Nestnbest listing needs changes',
    text: approved
      ? `Hi ${name},\n\nYour listing "${title}" has been approved and is now live on Nestnbest.\n\nYou can manage it from your dashboard: ${config.appUrl}/dashboard`
      : `Hi ${name},\n\nYour listing "${title}" was not approved.\n\nReason: ${reason}\n\nPlease update the listing from your dashboard and submit it again: ${config.appUrl}/dashboard`,
  })
}

export const sendListingTakenDown = async ({ to, name, title, reason, deleted }) => {
  await sendEmail({
    to,
    subject: deleted ? 'Your Nestnbest listing was removed' : 'Your Nestnbest listing was taken down',
    text: deleted
      ? `Hi ${name},\n\nOur team has removed your listing "${title}" from Nestnbest.\n\nReason: ${reason}\n\nIf you think this is a mistake, reply to this email or write to us: ${config.appUrl}/contact`
      : `Hi ${name},\n\nOur team has taken your listing "${title}" off the site.\n\nReason: ${reason}\n\nYou can correct the listing from your dashboard and submit it again: ${config.appUrl}/dashboard`,
  })
}

export const sendListingExpired = async ({ to, name, title }) => {
  await sendEmail({
    to,
    subject: `Your listing "${title}" has expired`,
    text: `Hi ${name},\n\nYour listing "${title}" has been on Nestnbest for ${config.listingDays} days, so it is no longer shown to buyers.\n\nIf the property is still available, renew it with one click from your dashboard: ${config.appUrl}/dashboard`,
  })
}

// One email for every step of a visit: asked, confirmed, new time suggested, declined, cancelled
export const sendVisitUpdate = async ({ to, name, subject, lines }) => {
  await sendEmail({ to, subject, text: `Hi ${name},\n\n${lines.join('\n\n')}` })
}

export const sendNewEnquiry = async ({ to, ownerName, title, buyerName, buyerPhone, buyerEmail, message }) => {
  await sendEmail({
    to,
    subject: `New enquiry for "${title}"`,
    text: `Hi ${ownerName},\n\n${buyerName} is interested in your listing "${title}".\n\nMessage: ${message}\n\nPhone: ${buyerPhone || 'not given'}\nEmail: ${buyerEmail}\n\nReply soon: buyers usually choose the owner who answers first.\n\nYour dashboard: ${config.appUrl}/dashboard`,
  })
}
