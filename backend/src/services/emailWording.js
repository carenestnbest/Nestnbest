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
    key: 'enquiry.callback', name: 'Call back request', when: 'To the lister, when a buyer asks to be called back about a listing.',
    subject: 'Please call {buyer} back about "{title}"',
    body: 'Hi {name},\n\n{buyer} asked you to call back about your listing "{title}".\n\nPhone: {phone}\nBest time to call: {time}\n\nCall soon: buyers usually choose the owner who answers first. After the call, press "Mark as called" on the lead.\n\nYour leads: {dashboard}',
    fields: { name: 'First name of the lister', title: 'Title of the listing', buyer: 'Name of the buyer', phone: 'Phone of the buyer', time: 'When the buyer wants the call', dashboard: DASHBOARD },
    required: ['buyer', 'phone', 'time'],
    sample: { name: 'Ravi', title: '3 BHK flat in Sector 62', buyer: 'Meena Kumar', phone: '+91 98XXXXXX10', time: 'Evening (4 pm to 8 pm)' },
  },
  {
    key: 'enquiry.followUp', name: 'Follow-up reminder', when: 'To the lister, on the morning of the day they chose to follow a lead up.',
    subject: 'Follow up today: {count}',
    body: 'Hi {name},\n\nYou asked to be reminded about {count} today:\n\n{leads}\n\nOpen your leads to call them, write a note or choose a new day: {link}',
    fields: { name: 'First name of the lister', count: 'How many leads, in words ("1 lead", "3 leads")', leads: 'The list of leads: name, phone and listing, one per line', link: 'Address of the leads that are due' },
    required: ['leads'],
    sample: { name: 'Ravi', count: '2 leads', leads: '- Meena Kumar, +91 98XXXXXX10, about "3 BHK flat in Sector 62"\n- Arun Singh, +91 97XXXXXX22, about "Shop in Sector 18"', link: 'https://nestnbest.com/dashboard?tab=leads' },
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
    body: 'Hi {name},\n\nNew on Nestnbest for your saved search "{search}":\n\n{list}\n\nSee them all: {link}\n\nTo get these emails less often, or to stop them, open your saved searches: {settings}',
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
  {
    key: 'visit.request', name: 'Visit: requested', when: 'To the lister, when a buyer asks for a site visit.',
    subject: 'Visit request for "{title}"',
    body: 'Hi {name},\n\n{buyer} would like to visit your property "{title}" on {when}.\n\n{note}\n\nPhone: {phone}\n\nConfirm, decline or suggest another time from your dashboard: {link}',
    fields: { name: 'First name of the lister', buyer: 'Name of the buyer', title: 'Title of the listing', when: 'Day and time of the visit', note: 'The note of the buyer, if they wrote one', phone: 'Phone of the buyer', link: 'Address of the visits in the dashboard' },
    required: ['when'],
    sample: { name: 'Ravi', buyer: 'Meena Kumar', title: '3 BHK flat in Sector 62', when: 'Sunday 10 January, 11:00 am', note: 'Their note: I will come with my parents.', phone: '+91 98XXXXXX10', link: 'https://nestnbest.com/dashboard?tab=visits' },
  },
  {
    key: 'visit.confirmed', name: 'Visit: confirmed', when: 'To the buyer, when the lister confirms the visit.',
    subject: 'Visit confirmed: "{title}"',
    body: 'Hi {name},\n\nYour visit to "{title}" is confirmed for {when}.\n\n{note}\n\nThe lister\'s phone number is now shown with the visit.\n\nYour visits: {link}',
    fields: { name: 'First name of the buyer', title: 'Title of the listing', when: 'Day and time of the visit', note: 'The note of the lister, if they wrote one', link: 'Address of the visits in the account' },
    required: ['when'],
    sample: { name: 'Meena', title: '3 BHK flat in Sector 62', when: 'Sunday 10 January, 11:00 am', note: 'Note: Please call when you reach the gate.', link: 'https://nestnbest.com/account?tab=visits' },
  },
  {
    key: 'visit.proposed', name: 'Visit: new time suggested', when: 'To the buyer, when the lister suggests another time.',
    subject: 'New time suggested for your visit to "{title}"',
    body: 'Hi {name},\n\nThe lister suggests {when} for your visit to "{title}".\n\n{note}\n\nPlease accept the new time or cancel the visit.\n\nYour visits: {link}',
    fields: { name: 'First name of the buyer', title: 'Title of the listing', when: 'The new day and time', note: 'The note of the lister, if they wrote one', link: 'Address of the visits in the account' },
    required: ['when'],
    sample: { name: 'Meena', title: '3 BHK flat in Sector 62', when: 'Monday 11 January, 5:00 pm', note: 'Note: Sunday is not possible for me.', link: 'https://nestnbest.com/account?tab=visits' },
  },
  {
    key: 'visit.declined', name: 'Visit: not possible', when: 'To the buyer, when the lister cannot host the visit.',
    subject: 'Visit not possible: "{title}"',
    body: 'Hi {name},\n\nThe lister cannot host your visit to "{title}".\n\n{note}\n\nYour visits: {link}',
    fields: { name: 'First name of the buyer', title: 'Title of the listing', note: 'The note of the lister, if they wrote one', link: 'Address of the visits in the account' },
    sample: { name: 'Meena', title: '3 BHK flat in Sector 62', note: 'Note: The flat has been rented out.', link: 'https://nestnbest.com/account?tab=visits' },
  },
  {
    key: 'visit.accepted', name: 'Visit: new time accepted', when: 'To the lister, when the buyer accepts the new time.',
    subject: 'Visit confirmed: "{title}"',
    body: 'Hi {name},\n\n{buyer} accepted the new time. The visit to "{title}" is confirmed for {when}.\n\nYour visits: {link}',
    fields: { name: 'First name of the lister', buyer: 'Name of the buyer', title: 'Title of the listing', when: 'Day and time of the visit', link: 'Address of the visits in the dashboard' },
    required: ['when'],
    sample: { name: 'Ravi', buyer: 'Meena Kumar', title: '3 BHK flat in Sector 62', when: 'Monday 11 January, 5:00 pm', link: 'https://nestnbest.com/dashboard?tab=visits' },
  },
  {
    key: 'visit.cancelled', name: 'Visit: cancelled', when: 'To the lister, when the buyer cancels the visit.',
    subject: 'Visit cancelled: "{title}"',
    body: 'Hi {name},\n\n{buyer} cancelled the visit to "{title}" planned for {when}.\n\nYour visits: {link}',
    fields: { name: 'First name of the lister', buyer: 'Name of the buyer', title: 'Title of the listing', when: 'Day and time of the visit', link: 'Address of the visits in the dashboard' },
    sample: { name: 'Ravi', buyer: 'Meena Kumar', title: '3 BHK flat in Sector 62', when: 'Sunday 10 January, 11:00 am', link: 'https://nestnbest.com/dashboard?tab=visits' },
  },
  {
    key: 'visit.reminderBuyer', name: 'Visit: reminder to the buyer', when: 'To the buyer, the day before a confirmed visit.',
    subject: 'Reminder: your visit to "{title}"',
    body: 'Hi {name},\n\nThis is a reminder of your visit to "{title}" on {when}.\n\nThe lister\'s phone number is with the visit in your account. If you cannot make it, please cancel there so they are not kept waiting.\n\nYour visits: {link}',
    fields: { name: 'First name of the buyer', title: 'Title of the listing', when: 'Day and time of the visit', link: 'Address of the visits in the account' },
    required: ['when'],
    sample: { name: 'Meena', title: '3 BHK flat in Sector 62', when: 'Sunday 10 January, 11:00 am', link: 'https://nestnbest.com/account?tab=visits' },
  },
  {
    key: 'visit.reminderLister', name: 'Visit: reminder to the lister', when: 'To the lister, the day before a confirmed visit.',
    subject: 'Reminder: visit to "{title}"',
    body: 'Hi {name},\n\n{buyer} is visiting "{title}" on {when}.\n\nTheir phone: {phone}\n\nYour visits: {link}',
    fields: { name: 'First name of the lister', buyer: 'Name of the buyer', title: 'Title of the listing', when: 'Day and time of the visit', phone: 'Phone of the buyer', link: 'Address of the visits in the dashboard' },
    required: ['when'],
    sample: { name: 'Ravi', buyer: 'Meena Kumar', title: '3 BHK flat in Sector 62', when: 'Sunday 10 January, 11:00 am', phone: '+91 98XXXXXX10', link: 'https://nestnbest.com/dashboard?tab=visits' },
  },
  {
    key: 'request.match', name: 'Buyer request that fits', when: 'To a lister, when a buyer posts a requirement that their listings may fit.',
    subject: 'A buyer is looking for a property like yours',
    body: 'Hi {name},\n\nA buyer on Nestnbest is looking for a {wanted}, with a budget up to {budget}.\n\nYou have {listings} that may fit. Answer the request and your name and phone number are sent to the buyer.\n\nSee the request: {link}',
    fields: { name: 'First name of the lister', wanted: 'What the buyer wants, in words', budget: 'The budget of the buyer', listings: '"2 live listings"', link: 'Address of the buyer requests' },
    required: ['link'],
    sample: { name: 'Ravi', wanted: '3 BHK flat to buy in Sector 62, Noida', budget: '₹1.2 Crore', listings: '2 live listings', link: 'https://nestnbest.com/dashboard?tab=requests' },
  },
  {
    key: 'request.answer', name: 'Answer to a requirement', when: 'To a buyer, when a lister answers the requirement they posted.',
    subject: '{lister} has a property for your requirement',
    body: 'Hi {name},\n\n{lister} answered the requirement you posted on Nestnbest ({requirement}).\n\nMessage: {message}\n\nPhone: {phone}\n{property}\n\nSee all answers: {link}',
    fields: { name: 'First name of the buyer', lister: 'Name of the lister', requirement: 'The city and budget of the requirement', message: 'What the lister wrote', phone: 'Phone of the lister', property: 'The property the lister offers, if they chose one', link: 'Address of the requirements in the account' },
    required: ['message', 'phone'],
    sample: { name: 'Meena', lister: 'Ravi Shah', requirement: 'Noida, up to ₹1.2 Crore', message: 'I have a 3 BHK in Sector 62 that fits.', phone: '+91 98XXXXXX10', property: 'Property: https://nestnbest.com/property/example', link: 'https://nestnbest.com/account?tab=requirements' },
  },
  {
    key: 'review.reply', name: 'Reply to a review', when: 'To the person who wrote a review, when the lister replies to it.',
    subject: '{lister} replied to your review on Nestnbest',
    body: 'Hi {name},\n\n{lister} has replied to the review you wrote on Nestnbest:\n\n"{reply}"\n\nSee it here: {link}\n\nNestnbest',
    fields: { name: 'First name of the reviewer', lister: 'Name of the lister', reply: 'What the lister wrote', link: 'Address of the lister page' },
    required: ['reply'],
    sample: { name: 'Meena', lister: 'Ravi Shah', reply: 'Thank you. Glad the visit went well.', link: 'https://nestnbest.com/lister/example' },
  },
  {
    key: 'listing.verified', name: 'Listing verified', when: 'To the lister, when the team gives a listing the Verified badge.',
    subject: 'Your Nestnbest listing is now Verified',
    body: 'Hi {name},\n\nOur team has checked the ownership papers you uploaded for "{title}". The listing now carries a Verified badge, which buyers can also filter by.\n\nNestnbest',
    fields: { name: 'First name of the lister', title: 'Title of the listing' },
    sample: { name: 'Ravi', title: '3 BHK flat in Sector 62' },
  },
  {
    key: 'brochure.downloaded', name: 'Brochure downloaded', when: 'To a builder, when a buyer downloads the brochure of a project.',
    subject: '{buyer} downloaded the brochure of {project}',
    body: 'Hi {name},\n\n{buyer} downloaded the brochure of "{project}" on Nestnbest.\n\nPhone: {phone}\nEmail: {email}\n\nThey are now in your Leads. A quick call while they are reading often helps.',
    fields: { name: 'First name of the builder', buyer: 'Name of the buyer', project: 'Name of the project', phone: 'Phone of the buyer', email: 'Email of the buyer' },
    required: ['buyer', 'phone', 'email'],
    sample: { name: 'Ravi', buyer: 'Meena Kumar', project: 'Green Heights', phone: '+91 98XXXXXX10', email: 'meena@example.com' },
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
  // A word that is empty this time (no note was written) must not leave a hole of empty lines
  return { subject: fill(template, source.subject, values).replace(/\s+/g, ' ').trim(), text: fill(template, source.body, values).replace(/\n{3,}/g, '\n\n').trim() }
}
