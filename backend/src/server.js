import app from './app.js'
import config from './config.js'
import pool from './db/pool.js'
import { startExpiryTimer } from './services/expiry.js'
import { startAlertTimer } from './services/savedSearches.js'
import { startReminderTimer } from './services/reminders.js'

const start = async () => {
  try {
    await pool.query('SELECT 1')
  } catch (err) {
    console.error('Could not connect to the database. Check DATABASE_URL in your .env file.')
    console.error(err.message)
    process.exit(1)
  }

  app.listen(config.port, () => {
    console.log(`Nestnbest API running on http://localhost:${config.port}`)
    startExpiryTimer()
    startAlertTimer()
    startReminderTimer()
    if (config.otpDevMode) console.log('OTP dev mode is ON: codes are printed here and returned as "devCode".')
  })
}

start()
