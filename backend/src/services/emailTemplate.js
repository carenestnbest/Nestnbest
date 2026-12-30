// Turns the plain text of an email into the branded HTML version.
// Every email is still sent with its plain text too, for mail programs that do not show HTML.
import config from '../config.js'

const NAVY = '#193C06'
const BLUE = '#1E88E5'

// Text from people (names, messages, listing titles) must never become HTML
export const escapeHtml = (text) =>
  String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')

const URL = /https?:\/\/[^\s<>"']+/g
const site = () => config.appUrl.replace(/\/$/, '')

// What the button says, from where its link goes
const buttonLabel = (url) => {
  const path = url.slice(site().length)
  if (/reset-password|\/reset/.test(path)) return 'Choose a new password'
  if (/tab=leads/.test(path)) return 'Open your leads'
  if (/tab=visits/.test(path)) return 'See the visit'
  if (/tab=requirements/.test(path)) return 'See the answers'
  if (/^\/dashboard/.test(path)) return 'Open your dashboard'
  if (/^\/filter/.test(path)) return 'See the properties'
  if (/^\/(property|commercial|industrial|land|pg|project)\//.test(path)) return 'View the property'
  if (/^\/contact/.test(path)) return 'Contact us'
  return 'Open Nestnbest'
}

// One paragraph of the text as HTML: escaped, with links made clickable
const paragraph = (block) => {
  let html = ''
  let last = 0
  for (const match of block.matchAll(URL)) {
    // A full stop or comma right after a link belongs to the sentence, not to the address
    const url = match[0].replace(/[.,;:!?)]+$/, '')
    html += escapeHtml(block.slice(last, match.index))
    html += `<a href="${escapeHtml(url)}" style="color:${BLUE};word-break:break-all;">${escapeHtml(url)}</a>`
    last = match.index + url.length
  }
  html += escapeHtml(block.slice(last))
  return html.replace(/\n/g, '<br>')
}

// { subject, text, settingsLink? } -> a complete HTML document
export const renderEmail = ({ subject, text, canSwitchOff = false, stopLink = null }) => {
  // The stop link has its own place in the footer, so its line is left out of the message itself
  const blocks = text.trim().split(/\n{2,}/).filter((block) => !(stopLink && block.includes(stopLink)))
  text = blocks.join('\n\n')
  // The first link to our own site becomes the button
  const own = (text.match(URL) || []).map((u) => u.replace(/[.,;:!?)]+$/, '')).find((u) => u.startsWith(site()))
  // "123456 is your Nestnbest verification code" gets the code in large digits
  const code = /^(\d{6}) is your /.exec(text)?.[1]

  const body = blocks
    .map((block) => {
      // A paragraph that is only the button's link is replaced by the button itself
      if (own && block.trim() === own) return ''
      return `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#334155;">${paragraph(block)}</p>`
    })
    .join('')

  const codeBox = code
    ? `<p style="margin:0 0 20px;padding:16px;border-radius:12px;background:#f1f5f9;text-align:center;font-size:30px;font-weight:700;letter-spacing:8px;color:${NAVY};">${code}</p>`
    : ''
  const button = own
    ? `<p style="margin:8px 0 20px;"><a href="${escapeHtml(own)}" style="display:inline-block;padding:12px 24px;border-radius:10px;background:${NAVY};color:#ffffff;font-size:15px;font-weight:600;text-decoration:none;">${buttonLabel(own)}</a></p>`
    : ''
  const footer = [
    'You are getting this email because you have an account on Nestnbest.',
    stopLink ? `<a href="${escapeHtml(stopLink)}" style="color:#64748b;">Stop emails like this one</a>` : '',
    canSwitchOff ? `<a href="${site()}/account?tab=profile" style="color:#64748b;">Choose which emails you get</a>` : '',
    config.contactEmail ? `Questions? Write to <a href="mailto:${escapeHtml(config.contactEmail)}" style="color:#64748b;">${escapeHtml(config.contactEmail)}</a>` : `<a href="${site()}/contact" style="color:#64748b;">Contact us</a>`,
  ].filter(Boolean).join(' &middot; ')

  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:24px 12px;"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden;">
<tr><td style="background:${NAVY};padding:20px 28px;"><a href="${site()}" style="color:#ffffff;font-size:22px;font-weight:700;text-decoration:none;letter-spacing:0.3px;">Nestnbest</a></td></tr>
<tr><td style="padding:28px;">
<h1 style="margin:0 0 18px;font-size:20px;line-height:1.35;color:${NAVY};">${escapeHtml(subject)}</h1>
${codeBox}${body}${button}
</td></tr>
<tr><td style="padding:18px 28px;border-top:1px solid #e2e8f0;font-size:12px;line-height:1.6;color:#64748b;">${footer}</td></tr>
</table>
</td></tr></table>
</body>
</html>`
}
