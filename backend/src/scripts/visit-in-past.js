// For testing on a developer's computer only: moves the newest confirmed visit two hours into the
// past, so the "after the visit" steps (mark as done, the buyer's feedback) can be tried without
// waiting for a real visit time. It refuses to run on the live site.
//   npm run visit-in-past
import config from '../config.js'
import pool, { query } from '../db/pool.js'

if (config.isProduction) {
  console.error('This is a testing helper and does not run on the live site.')
  process.exit(1)
}
const { rows } = await query(
  `UPDATE visits SET visit_at = now() - interval '2 hours'
   WHERE id = (SELECT id FROM visits WHERE status = 'confirmed' ORDER BY updated_at DESC LIMIT 1)
   RETURNING property_title, buyer_name`,
)
if (rows[0]) console.log(`Done. The confirmed visit of ${rows[0].buyer_name} to "${rows[0].property_title}" now counts as having taken place.`)
else console.log('There is no confirmed visit. Book a visit as a buyer, confirm it as the lister, then run this again.')
await pool.end()
