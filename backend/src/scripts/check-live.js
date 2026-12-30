// Checks that this server is ready for real visitors, and prints what is still missing.
//   npm run check-live
// It only reads; it changes nothing. It never prints a password or a secret.
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import nodemailer from 'nodemailer'
import config from '../config.js'
import pool, { query } from '../db/pool.js'
import { UPLOAD_ROOT } from '../services/storage.js'

const results = []
const ok = (text) => results.push(['OK  ', text])
const warn = (text) => results.push(['WARN', text])
const fail = (text) => results.push(['FAIL', text])
const info = (text) => results.push(['INFO', text])

const env = process.env
const isLocal = (url) => /localhost|127\.0\.0\.1/.test(url)

// ---- Settings ----
if (config.isProduction) ok('NODE_ENV is production')
else fail('NODE_ENV is not "production". Set NODE_ENV=production in .env on the live server.')

if (/change-me|dev-only/.test(config.jwtSecret) || config.jwtSecret.length < 32) fail('JWT_SECRET is the example value or too short. Use a long random one (see .env.example).')
else ok('JWT_SECRET is long and not the example value')

if (isLocal(config.appUrl)) fail(`APP_URL is ${config.appUrl}. Set it to the real address, for example https://www.your-domain.com`)
else if (!config.appUrl.startsWith('https://')) fail('APP_URL does not start with https://. The login cookie needs a secure address.')
else ok(`APP_URL is ${config.appUrl}`)

const appOrigin = (() => { try { return new URL(config.appUrl).origin } catch { return '' } })()
if (config.clientUrls.some(isLocal)) warn('CLIENT_URLS still lists a localhost address. Remove it on the live server.')
if (appOrigin && !config.clientUrls.includes(appOrigin)) fail(`CLIENT_URLS does not include ${appOrigin}, so the website would be refused by the API.`)
else if (appOrigin) ok('CLIENT_URLS includes the website address')

if (env.OTP_DEV_MODE === 'true') warn('OTP_DEV_MODE=true is in .env. It is ignored in production, but remove the line to avoid confusion.')

// ---- Email ----
if (!config.smtp.host) {
  fail('SMTP_HOST is empty: no email can be sent (codes, password resets, enquiries).')
} else {
  try {
    const transporter = nodemailer.createTransport({
      host: config.smtp.host, port: config.smtp.port, secure: config.smtp.port === 465,
      auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
      connectionTimeout: 8000, greetingTimeout: 8000,
    })
    await transporter.verify()
    ok(`Email server ${config.smtp.host} accepted the login`)
  } catch (err) {
    fail(`Email server ${config.smtp.host} did not accept the connection or login: ${err.message}`)
  }
  if (/no-reply@nestnbest\.com/.test(config.smtp.from) && appOrigin && !appOrigin.includes('nestnbest.com')) warn('MAIL_FROM is the example address. Use an address on your own domain.')
}
if (config.contactEmail) ok('CONTACT_EMAIL is set: contact-page messages are also emailed to the team')
else warn('CONTACT_EMAIL is empty: contact-page messages will only appear in the admin panel.')
if (config.requireVerified) ok('REQUIRE_VERIFIED is on: people confirm an email or phone before posting or enquiring')
else warn('REQUIRE_VERIFIED is off. Switch it on once email works, to keep out fake accounts.')

// ---- Database ----
let dbUp = false
try {
  await query('SELECT 1')
  dbUp = true
  ok('The database answers')
} catch (err) {
  fail(`The database cannot be reached: ${err.message}`)
}

if (dbUp) {
  const dir = fileURLToPath(new URL('../db/migrations', import.meta.url))
  const files = (await fs.readdir(dir)).filter((f) => f.endsWith('.sql')).sort()
  const applied = await query('SELECT name FROM schema_migrations').then((r) => new Set(r.rows.map((x) => x.name))).catch(() => new Set())
  const missing = files.filter((f) => !applied.has(f))
  if (missing.length) fail(`${missing.length} database update(s) not applied yet (first: ${missing[0]}). Run: npm run migrate`)
  else ok(`All ${files.length} database updates are applied`)

  if (!missing.length) {
    const admins = (await query("SELECT count(*)::int AS all, count(totp_enabled_at)::int AS protected FROM users WHERE role = 'admin' AND status = 'active'")).rows[0]
    if (admins.all === 0) fail('There is no admin account. Create one: npm run make-admin -- person@example.com')
    else if (admins.protected < admins.all) warn(`${admins.all - admins.protected} of ${admins.all} admin account(s) do not use two-step login. Turn it on in Account -> Profile.`)
    else ok(`All ${admins.all} admin account(s) use two-step login`)

    const tests = (await query("SELECT count(*)::int AS count FROM users WHERE email LIKE '%@example.com' OR email LIKE '%@test.com'")).rows[0].count
    if (tests > 0) warn(`${tests} account(s) use an example.com or test.com email. Remove test accounts before real users arrive.`)

    const cities = (await query('SELECT c.name, (SELECT count(*)::int FROM localities l WHERE l.city_id = c.id) AS localities FROM cities c WHERE c.active AND c.launch')).rows
    if (cities.length === 0) warn('No launch city is switched on in Admin -> Cities.')
    cities.filter((c) => c.localities === 0).forEach((c) => warn(`${c.name} has no localities in Admin -> Cities.`))

    const live = (await query("SELECT count(*)::int AS count FROM properties WHERE status = 'live'")).rows[0].count
    info(`${live} live listing(s). The launch plan asks for 20 real ones.`)
    const posts = (await query("SELECT count(*)::int AS count FROM blog_posts WHERE status = 'published'")).rows[0].count
    info(`${posts} published blog article(s).`)
  }
}

// ---- Files ----
try {
  await fs.mkdir(UPLOAD_ROOT, { recursive: true })
  const probe = path.join(UPLOAD_ROOT, `.write-test-${process.pid}`)
  await fs.writeFile(probe, 'ok')
  await fs.rm(probe)
  ok(`Photos folder is writable: ${UPLOAD_ROOT}`)
} catch (err) {
  fail(`Photos cannot be saved in ${UPLOAD_ROOT}: ${err.message}`)
}
try {
  const html = await fs.readFile(path.join(config.frontendDist, 'index.html'), 'utf8')
  if (html.includes('<!--seo-->')) ok('The built website is in place (frontend/dist)')
  else warn('frontend/dist/index.html is there but looks old. Build again: cd ../frontend; npm run build')
} catch {
  warn('The built website is missing. Run "npm run build" in the frontend folder, unless the website is hosted separately.')
}

// ---- Report ----
console.log('\nNestnbest: is this server ready to go live?\n')
for (const [level, text] of results) console.log(`  ${level}  ${text}`)
const count = (level) => results.filter(([l]) => l.trim() === level).length
console.log(`\n${count('FAIL')} to fix, ${count('WARN')} to look at, ${count('OK')} fine.`)
console.log(count('FAIL') ? 'Not ready yet: fix the FAIL lines and run this again.\n' : 'No blocking problems found.\n')
await pool.end()
process.exit(count('FAIL') ? 1 : 0)
