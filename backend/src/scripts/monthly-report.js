// Sends last month's report to the listers now, also to those who already had it. Useful to see the
// email without waiting for the first week of a month. Without real email set up, the emails are
// printed in this window.
//   npm run monthly-report
import pool, { query } from '../db/pool.js'
import { applySettings } from '../services/settings.js'
import { lastMonth, sendMonthlyReports } from '../services/monthlyReport.js'
import { emailsDone } from '../services/notifier.js'

await applySettings().catch(() => {})
const month = lastMonth()
await query('UPDATE users SET monthly_report_for = NULL WHERE monthly_report_for = $1', [month.key])
const sent = await sendMonthlyReports({ force: true })
await emailsDone()
console.log(sent > 0
  ? `Done. ${sent} report(s) for ${month.name} written. (Between 10 pm and 7 am they wait for the morning.)`
  : `Nobody had a listing on the site in ${month.name}, so there is no report to send.`)
await pool.end()
