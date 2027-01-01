// The wording of the main emails. An admin can change it in Admin → Emails (F15.4); until then the
// wording below is used. Words in curly brackets, like {name}, are filled in when the email is sent.
import { query } from '../db/pool.js'

const DASHBOARD = 'Address of the dashboard'
export const EMAIL_TEMPLATES = [
  {
    key: 'listing.approved', name: 'Listing approved', when: 'To the lister, when the team approves a listing.',
    subject: 'Your Nestnbest listing is live',
    body: 'Hi {name},\n\nYour listing "{title}" has been approved and is now live on Nestnbest.\n\nYou can manage it from your dashboard: {dashboard}',
    fields: { name: 'First name of the lister', title: 'Title of the listing', dashboard: DASHBOARD },
    sample: { name: 'Ravi', title: '3 BHK flat in Sector 62' },
  },
  {
    key: 'listing.rejected', name: 'Listing not approved', when: 'To the lister, when the team sends a listing back with a reason.',
    subject: 'Your Nestnbest listing needs changes',
    body: 'Hi {name},\n\nYour listing "{title}" was not approved.\n\nReason: {reason}\n\nPlease update the listing from your dashboard and submit it again: {dashboard}',
    fields: { name: 'First name of the lister', title: 'Title of the listing', reason: 'The reason the team wrote', dashboard: DASHBOARD },
    required: ['reason'],
    sample: { name: 'Ravi', title: '3 BHK flat in Sector 62', reason: 'The photos are of a different property.' },
  },
  {
    key: 'listing.takenDown', name: 'Listing taken down', when: 'To the lister, when the team takes a live listing off the site.',
    subject: 'Your Nestnbest listing was taken down',
    body: 'Hi {name},\n\nOur team has taken your listing "{title}" off the site.\n\nReason: {reason}\n\nYou can correct the listing from your dashboard and submit it again: {dashboard}',
    fields: { name: 'First name of the lister', title: 'Title of the listing', reason: 'The reason the team wrote', dashboard: DASHBOARD },
    required: ['reason'],
    sample: { name: 'Ravi', title: '3 BHK flat in Sector 62', reason: 'The property is already sold.' },
  },
  {
    key: 'listing.removed', name: 'Listing removed', when: 'To the lister, when the team deletes a listing.',
    subject: 'Your Nestnbest listing was removed',
    body: 'Hi {name},\n\nOur team has removed your listing "{title}" from Nestnbest.\n\nReason: {reason}\n\nIf you think this is a mistake, reply to this email or write to us: {contact}',
    fields: { name: 'First name of the lister', title: 'Title of the listing', reason: 'The reason the team wrote', contact: 'Address of the contact page' },
    required: ['reason'],
    sample: { name: 'Ravi', title: '3 BHK flat in Sector 62', reason: 'The same property was listed twice.' },
  },
  {
    key: 'listing.expiring', name: 'Listing expires soon', when: 'To the lister, three days before a listing stops showing.',
    subject: 'Your listing "{title}" expires soon',
    body: 'Hi {name},\n\nYour listing "{title}" will stop being shown to buyers on {date}, {days} days after it went live.\n\nIf the property is still available, renew it from your dashboard once it has expired: one click makes it live again. If it is sold or rented, please mark it so.\n\nYour dashboard: {dashboard}',
    fields: { name: 'First name of the lister', title: 'Title of the listing', date: 'The day it stops showing', days: 'Days a listing stays live', dashboard: DASHBOARD },
    sample: { name: 'Ravi', title: '3 BHK flat in Sector 62', date: '14 January 2027', days: '60' },
  },
  {
    key: 'listing.expired', name: 'Listing expired', when: 'To the lister, when a listing has stopped showing.',
    subject: 'Your listing "{title}" has expired',
    body: 'Hi {name},\n\nYour listing "{title}" has been on Nestnbest for {days} days, so it is no longer shown to buyers.\n\nIf the property is still available, renew it with one click from your dashboard: {dashboard}',
    fields: { name: 'First name of the lister', title: 'Title of the listing', days: 'Days a listing stays live', dashboard: DASHBOARD },
    sample: { name: 'Ravi', title: '3 BHK flat in Sector 62', days: '60' },
  },
  {
    key: 'enquiry.new', name: 'New enquiry', when: 'To the lister, when a buyer sends an enquiry about a listing.',
    subject: 'New enquiry for "{title}"',
    body: 'Hi {name},\n\n{buyer} is interested in your listing "{title}".\n\nMessage: {message}\n\nPhone: {phone}\nEmail: {email}\n\nReply soon: buyers usually choose the owner who answers first.\n\nYour dashboard: {dashboard}',
    fields: { name: 'First name of the lister', title: 'Title of the listing', buyer: 'Name of the buyer', message: 'What the buyer wrote', phone: 'Phone of the buyer', email: 'Email of the buyer', dashboard: DASHBOARD },
    required: ['buyer', 'message', 'phone', 'email'],
    sample: { name: 'Ravi', title: '3 BHK flat in Sector 62', buyer: 'Meena Kumar', message: 'Is it still available? Can I visit on Sunday?', phone: '+91 98XXXXXX10', email: 'meena@example.com' },
  },
  {
    key: 'password.reset', name: 'Password reset', when: 'To anyone who asks for a new password.',
    subject: 'Reset your Nestnbest password',
    body: 'Hi {name},\n\nUse this link to set a new password. It is valid for {minutes} minutes.\n\n{link}\n\nIf you did not ask for this, you can ignore this email.',
    fields: { name: 'First name of the person', minutes: 'Minutes the link works for', link: 'The link that sets a new password' },
    required: ['link'],
    sample: { name: 'Ravi', minutes: '30', link: 'https://nestnbest.com/reset-password?token=example' },
  },
  {
    key: 'price.drop', name: 'Price reduced', when: 'To a buyer, when the price of a property they saved comes down.',
    subject: 'Price reduced on a property you saved: {title}',
    body: 'Hi {name},\n\nThe price of "{title}", which you saved on Nestnbest, {change}.\n\nNow: {now}\nWas: {was}\n\nSee it here: {link}\n\nYou are getting this because the property is in your shortlist. Remove it from your shortlist to stop these messages.',
    fields: { name: 'First name of the buyer', title: 'Title of the listing', change: '"has come down by about 10%"', now: 'The new price', was: 'The old price', link: 'Address of the listing' },
    required: ['now', 'link'],
    sample: { name: 'Meena', title: 'Lake villa', change: 'has come down by about 10%', now: '₹1.8 Crore', was: '₹2 Crore', link: 'https://nestnbest.com/property/lake-villa-example' },
  },
  {
    key: 'search.alert', name: 'Saved search alert', when: 'To a buyer, when new properties match a search they saved.',
    subject: '{count} for your search "{search}"',
    body: 'Hi {name},\n\nNew on Nestnbest for your saved search "{search}":\n\n{list}\n\nSee them all: {link}\n\nTo stop these emails, switch off alerts for this search: {settings}',
    fields: { name: 'First name of the buyer', search: 'Name of the saved search', count: '"3 new properties"', list: 'The new properties, one on each line', link: 'Address of the search', settings: 'Address of the saved searches' },
    required: ['list', 'link'],
    sample: { name: 'Meena', search: '2 BHK in Sector 62', count: '2 new properties', list: '- 2 BHK flat, Sector 62, Noida (₹85 Lakh)\n- 2 BHK builder floor, Sector 62, Noida (₹72 Lakh)', link: 'https://nestnbest.com/filter?type=buy&city=Noida', settings: 'https://nestnbest.com/account?tab=searches' },
  },
  {
    key: 'review.new', name: 'New review', when: 'To a builder or consultant, when someone reviews them.',
    subject: 'You have a new {stars}-star review on Nestnbest',
    body: 'Hi {name},\n\nSomeone who contacted you on Nestnbest has reviewed you: {stars} out of 5 stars.\n\n"{comment}"\n\nSee your profile page: {link}\n\nIf a review breaks our rules (abuse, false claims, not a real customer), tell us from the Contact page and our team will look at it.',
    fields: { name: 'First name of the lister', stars: 'Number of stars, 1 to 5', comment: 'What the person wrote', link: 'Address of the profile page' },
    required: ['comment'],
    sample: { name: 'Ravi', stars: '4', comment: 'Answered quickly and showed the flat the same week.', link: 'https://nestnbest.com/lister/example' },
  },
  {
    key: 'message.new', name: 'New message', when: 'To a buyer or a lister, when the other person writes in their conversation.',
    subject: 'New message about "{title}"',
    body: 'Hi {name},\n\n{from} wrote to you about "{title}":\n\n{message}\n\nRead and answer here: {link}',
    fields: { name: 'First name of the person', from: 'Who wrote', title: 'Title of the listing', message: 'What they wrote', link: 'Address of the conversation' },
    required: ['message', 'link'],
    sample: { name: 'Ravi', from: 'Meena Kumar', title: '3 BHK flat in Sector 62', message: 'Can I visit on Sunday around 11 am?', link: 'https://nestnbest.com/dashboard?tab=leads' },
  },
]
export const findTemplate = (key) => EMAIL_TEMPLATES.find((t) => t.key === key) || null

// Words in curly brackets that the template does not know stay as they are written
const fill = (template, text, values) =>
  text.replace(/\{([a-zA-Z]+)\}/g, (whole, word) => (word in template.fields && values[word] !== undefined ? String(values[word]) : whole))

export const wordsIn = (text) => [...new Set([...text.matchAll(/\{([a-zA-Z]+)\}/g)].map((m) => m[1]))]

// The subject and text of one email, ready to send: the admin's wording if there is one
export const emailWording = async (key, values) => {
  const template = findTemplate(key)
  const { rows } = await query('SELECT subject, body FROM email_templates WHERE key = $1', [key]).catch(() => ({ rows: [] }))
  const source = rows[0] || template
  return { subject: fill(template, source.subject, values).replace(/\s+/g, ' ').trim(), text: fill(template, source.body, values) }
}
