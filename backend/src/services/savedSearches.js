// Saved searches: counting what is new for one, and the daily email about new matches.
import config from '../config.js'
import { query } from '../db/pool.js'
import { buildSearch } from './propertySearch.js'
import { sendEmail } from './notifier.js'

// Only the parts of an address that are a search are kept: no page number, no sort order
const NOT_SAVED = ['page', 'sort']
export const cleanQuery = (text) => {
  const params = new URLSearchParams(String(text || '').replace(/^\?/, '').slice(0, 1500))
  const kept = new URLSearchParams()
  for (const [key, value] of [...params.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    if (!NOT_SAVED.includes(key) && /^[a-zA-Z]{1,20}$/.test(key) && value.trim()) kept.set(key, value.trim().slice(0, 300))
  }
  return kept.toString()
}

// Live listings matching a saved search that were published after `since`
const newMatches = (savedQuery, since) => {
  const search = buildSearch(Object.fromEntries(new URLSearchParams(savedQuery)))
  const params = [...search.params, since]
  return { from: `${search.from} AND coalesce(p.published_at, p.created_at) > $${params.length}`, params }
}

export const countNew = async (savedQuery, since) => {
  const { from, params } = newMatches(savedQuery, since)
  return (await query(`SELECT count(*)::int AS count ${from}`, params)).rows[0].count
}

const formatPrice = (row) => `₹${Number(row.price_value)} ${row.price_unit}`

// How long a saved search waits between two emails (F9.6). "instant" means the next hourly check.
export const ALERT_FREQUENCIES = ['instant', 'daily', 'weekly']

// For each saved search whose wait is over: email its owner the listings added since the last email.
// Returns how many emails were sent.
export const sendSearchAlerts = async () => {
  const due = await query(
    `SELECT s.id, s.name, s.query, s.last_alert_at, u.email, u.first_name
     FROM saved_searches s JOIN users u ON u.id = s.user_id
     WHERE s.alerts AND u.status = 'active'
       AND s.last_alert_at < now() - CASE s.frequency WHEN 'instant' THEN interval '50 minutes' WHEN 'weekly' THEN interval '7 days' ELSE interval '24 hours' END
     ORDER BY s.last_alert_at LIMIT 500`,
  )
  let sent = 0
  for (const search of due.rows) {
    const { from, params } = newMatches(search.query, search.last_alert_at)
    const found = await query(
      `SELECT p.title, p.locality, p.city, p.price_value, p.price_unit, count(*) OVER ()::int AS total
       ${from} ORDER BY coalesce(p.published_at, p.created_at) DESC LIMIT 5`,
      params,
    )
    // The clock moves on either way, so a quiet search is looked at again after its usual wait
    await query('UPDATE saved_searches SET last_alert_at = now() WHERE id = $1', [search.id])
    if (found.rows.length === 0) continue
    const total = found.rows[0].total
    const lines = found.rows.map((p) => `- ${p.title}, ${[p.locality, p.city].filter(Boolean).join(', ')} (${formatPrice(p)})`)
    await sendEmail({
      to: search.email,
      notify: { kind: 'searches', link: `/filter?${search.query}`, body: lines.slice(0, 2).map((l) => l.slice(2)).join('; ') },
      wording: ['search.alert', {
        name: search.first_name, search: search.name, count: `${total} new ${total === 1 ? 'property' : 'properties'}`,
        list: `${lines.join('\n')}${total > lines.length ? `\n...and ${total - lines.length} more` : ''}`,
        link: `${config.appUrl}/filter?${search.query}`, settings: `${config.appUrl}/account?tab=searches`,
      }],
    }).then(() => { sent += 1 }).catch((err) => console.error('Could not send a search alert:', err.message))
  }
  return sent
}

// Checks once at start-up and then every hour
export const startAlertTimer = () => {
  const run = () => sendSearchAlerts()
    .then((count) => { if (count) console.log(`Sent ${count} saved-search alert email(s).`) })
    .catch((err) => console.error('Could not send saved-search alerts:', err.message))
  run()
  setInterval(run, 60 * 60 * 1000).unref()
}
