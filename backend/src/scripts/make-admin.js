// Gives an existing account a staff role.
//
//   npm run make-admin -- someone@example.com            (admin)
//   npm run make-admin -- someone@example.com moderator  (moderator)
//
// The person must sign up on the website first; this only changes their role.
import pool, { query } from '../db/pool.js'

const STAFF_ROLES = ['admin', 'moderator', 'support']
const email = (process.argv[2] || '').trim().toLowerCase()
const role = (process.argv[3] || 'admin').trim().toLowerCase()

const run = async () => {
  if (!email) {
    console.error('Usage: npm run make-admin -- someone@example.com [admin|moderator|support]')
    return 1
  }
  if (!STAFF_ROLES.includes(role)) {
    console.error(`Role must be one of: ${STAFF_ROLES.join(', ')}`)
    return 1
  }
  const { rows } = await query('UPDATE users SET role = $1, updated_at = now() WHERE email = $2 RETURNING email, role', [role, email])
  if (rows.length === 0) {
    console.error(`No account found with the email ${email}. Sign up on the website first, then run this again.`)
    return 1
  }
  console.log(`${rows[0].email} is now ${rows[0].role}. Sign out and sign in again to see the admin panel.`)
  return 0
}

run()
  .catch((err) => {
    console.error(err.message)
    return 1
  })
  .then(async (code) => {
    await pool.end()
    process.exit(code)
  })
