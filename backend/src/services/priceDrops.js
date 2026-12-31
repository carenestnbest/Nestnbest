// Price-drop alerts: tells the buyers who saved a listing when it becomes cheaper.
// A lister's edit sends the listing back to review, so the alert goes out when it is live again.
import config from '../config.js'
import { query } from '../db/pool.js'
import { sendEmail } from './notifier.js'

// Smaller cuts than this are not worth an email
const MIN_DROP = 0.01

const DETAIL_PATHS = { residential: 'property', commercial: 'commercial', industrial: 'industrial', land: 'land', pg: 'pg' }
const slugOf = (title) => title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80)
// Same address as listingPath in routes/site.js
const pathOf = (p) => `/${DETAIL_PATHS[p.category] || 'property'}/${slugOf(p.title) ? `${slugOf(p.title)}-` : ''}${p.id}`

// How long a listing keeps its "Price reduced" badge
export const BADGE_DAYS = 30

// What the website shows for a recent price cut; null when there is none to show
export const priceDropOf = (row) => {
  if (!row.price_dropped_at || row.previous_price === null || row.previous_price === undefined) return null
  const was = Number(row.previous_price)
  const now = Number(row.price_amount)
  if (now >= was || Date.now() - new Date(row.price_dropped_at).getTime() > BADGE_DAYS * 24 * 60 * 60 * 1000) return null
  return {
    wasDisplay: rupeesText(was) + (row.listing_for === 'rent' ? ' /month' : ''),
    percent: Math.round(((was - now) / was) * 100),
    at: row.price_dropped_at,
  }
}

// The prices a listing has been shown at, oldest first, for its page. Empty until the price has changed at least once.
export const priceHistoryOf = async (property) => {
  const { rows } = await query('SELECT amount, shown_at FROM property_price_history WHERE property_id = $1 ORDER BY shown_at, id LIMIT 50', [property.id])
  if (rows.length < 2) return []
  const perMonth = property.listing_for === 'rent' ? ' /month' : ''
  return rows.map((r, i) => {
    const before = i > 0 ? Number(rows[i - 1].amount) : null
    const amount = Number(r.amount)
    return {
      amount,
      display: rupeesText(amount) + perMonth,
      at: r.shown_at,
      // Against the price before it: -5 means 5% cheaper; null for the first price
      changePercent: before ? Math.round(((amount - before) / before) * 1000) / 10 : null,
    }
  })
}

// 8500000 -> "₹85 Lakh", 12500000 -> "₹1.25 Crore", 25000 -> "₹25,000"
export const rupeesText = (amount) => {
  const n = Number(amount)
  const short = (value) => String(Number(value.toFixed(2)))
  if (n >= 10_000_000) return `₹${short(n / 10_000_000)} Crore`
  if (n >= 100_000) return `₹${short(n / 100_000)} Lakh`
  return `₹${Math.round(n).toLocaleString('en-IN')}`
}

// Call after a listing has gone live or was changed while live.
// Remembers the price now shown and, if it fell, tells everyone who has the listing saved.
// Returns how many people were told.
export const checkPriceDrop = async (propertyId) => {
  const { rows } = await query('SELECT * FROM properties WHERE id = $1', [propertyId])
  const p = rows[0]
  if (!p || p.status !== 'live') return 0

  const before = p.shown_price === null ? null : Number(p.shown_price)
  const now = Number(p.price_amount)
  if (before !== now) {
    await query('UPDATE properties SET shown_price = price_amount WHERE id = $1', [p.id])
    // Kept for the "Price history" on the listing page
    await query('INSERT INTO property_price_history (property_id, amount) VALUES ($1, $2)', [p.id, now])
  }
  const dropped = before !== null && now <= before * (1 - MIN_DROP)
  // The listing carries a "Price reduced" badge after a cut; any other price change removes it
  if (dropped) await query('UPDATE properties SET previous_price = $1, price_dropped_at = now() WHERE id = $2', [before, p.id])
  else if (before !== now) await query('UPDATE properties SET previous_price = NULL, price_dropped_at = NULL WHERE id = $1', [p.id])
  if (!dropped) return 0

  const savers = await query(
    `SELECT u.email, u.first_name FROM shortlists s JOIN users u ON u.id = s.user_id
     WHERE s.property_id = $1 AND u.status = 'active' AND u.id <> $2`,
    [p.id, p.owner_id],
  )
  const perMonth = p.listing_for === 'rent' ? ' /month' : ''
  const was = rupeesText(before) + perMonth
  const is = rupeesText(now) + perMonth
  const percent = Math.round(((before - now) / before) * 100)
  const link = pathOf(p)

  await Promise.all(
    savers.rows.map((u) =>
      sendEmail({
        to: u.email,
        notify: { kind: 'prices', link, title: `Price reduced: ${p.title}`, body: `Now ${is}, was ${was}.` },
        subject: `Price reduced on a property you saved: ${p.title}`,
        text: `Hi ${u.first_name},\n\nThe price of "${p.title}", which you saved on Nestnbest, has come down${percent >= 1 ? ` by about ${percent}%` : ''}.\n\nNow: ${is}\nWas: ${was}\n\nSee it here: ${config.appUrl.replace(/\/$/, '')}${link}\n\nYou are getting this because the property is in your shortlist. Remove it from your shortlist to stop these messages.`,
      }).catch((err) => console.error('Could not send a price-drop alert:', err.message)),
    ),
  )
  return savers.rows.length
}
