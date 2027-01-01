import app from './app.js'
import config from './config.js'
import pool from './db/pool.js'
import { startExpiryTimer } from './services/expiry.js'
import { startAlertTimer } from './services/savedSearches.js'
import { startReminderTimer } from './services/reminders.js'
import { applySettings } from './services/settings.js'
import { startHeldEmailTimer } from './services/notifier.js'

const start = async () => {
  try {
    await pool.query('SELECT 1')
  } catch (err) {
    console.error('Could not connect to the database. Check DATABASE_URL in your .env file.')
    console.error(err.message)
    process.exit(1)
  }

  // Limits changed in Admin → Settings. An older database without the table just keeps the .env values.
  await applySettings().catch((err) => console.error(`Could not read the saved settings (run "npm run migrate"): ${err.message}`))

  app.listen(config.port, () => {
    console.log(`Nestnbest API running on http://localhost:${config.port}`)
    startExpiryTimer()
    startAlertTimer()
    startReminderTimer()
    startHeldEmailTimer()
    if (config.otpDevMode) console.log('OTP dev mode is ON: codes are printed here and returned as "devCode".')
  })
}

start()
