// Turns two-step login off for one account, for someone who lost both their phone and their backup codes.
//   npm run two-step-off -- person@example.com
import pool, { query } from '../db/pool.js'
import { turnOff } from '../services/twoStep.js'

const email = String(process.argv[2] || '').trim().toLowerCase()
if (!email) {
  console.error('Usage: npm run two-step-off -- person@example.com')
  process.exit(1)
}
const { rows } = await query('SELECT id, totp_enabled_at FROM users WHERE email = $1', [email])
if (!rows[0]) console.error(`No account with the email ${email}.`)
else if (!rows[0].totp_enabled_at) console.log(`Two-step login is already off for ${email}.`)
else {
  await turnOff(rows[0].id)
  console.log(`Two-step login is now off for ${email}. They can sign in with only their password and set it up again.`)
}
await pool.end()
