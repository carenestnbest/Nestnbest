// A live listing is shown for LISTING_DAYS (60) days, then it expires until the owner renews it.
// This keeps sold or forgotten properties from staying on the site.
import config from '../config.js'
import { query } from '../db/pool.js'
import { sendListingExpired } from './notifier.js'

export const expireListings = async () => {
  const { rows } = await query(
    `UPDATE properties p SET status = 'expired', updated_at = now()
     FROM users u
     WHERE u.id = p.owner_id AND p.status = 'live'
       AND p.published_at < now() - make_interval(days => $1)
     RETURNING p.id, p.title, u.email, u.first_name`,
    [config.listingDays],
  )
  for (const row of rows) {
    sendListingExpired({ to: row.email, name: row.first_name, title: row.title })
      .catch((err) => console.error('Could not send the expiry email:', err.message))
  }
  return rows.length
}

// Checks once at start-up and then every hour
export const startExpiryTimer = () => {
  const run = () => expireListings()
    .then((count) => { if (count) console.log(`Expired ${count} listing(s) older than ${config.listingDays} days.`) })
    .catch((err) => console.error('Could not check for expired listings:', err.message))
  run()
  setInterval(run, 60 * 60 * 1000).unref()
}
