import 'dotenv/config'
import { fileURLToPath } from 'node:url'

const env = process.env
const isProduction = env.NODE_ENV === 'production'

const required = (name, fallback) => {
  const value = env[name] ?? fallback
  if (value === undefined || value === '') {
    throw new Error(`Missing environment variable ${name}. Copy .env.example to .env and set it.`)
  }
  return value
}

const jwtSecret = required('JWT_SECRET', isProduction ? undefined : 'dev-only-secret-change-me')
if (isProduction && jwtSecret.length < 32) {
  throw new Error('JWT_SECRET must be at least 32 characters in production.')
}

const config = {
  env: env.NODE_ENV || 'development',
  isProduction,
  port: Number(env.PORT || 5000),

  databaseUrl: required('DATABASE_URL', 'postgres://postgres:postgres@localhost:5432/nestnbest'),
  databaseSsl: env.DATABASE_SSL === 'true',

  jwtSecret,
  jwtExpiresDays: Number(env.JWT_EXPIRES_DAYS || 7),
  cookieName: 'nnb_session',

  clientUrls: (env.CLIENT_URLS || 'http://localhost:5173').split(',').map((u) => u.trim()).filter(Boolean),
  appUrl: env.APP_URL || 'http://localhost:5173',

  // OTP dev mode can never be on in production, whatever the .env says.
  otpDevMode: !isProduction && env.OTP_DEV_MODE !== 'false',
  otpTtlMinutes: 10,
  otpMaxAttempts: 5,
  otpMaxPerHour: 5,
  otpVerifiedWindowMinutes: 30,

  resetTokenTtlMinutes: 30,

  // Where a copy of each contact-page message is emailed. Empty = admin panel only.
  contactEmail: env.CONTACT_EMAIL || '',
  // Days a listing stays live before it expires and the owner must renew it
  listingDays: Number(env.LISTING_DAYS || 60),
  // Folder of the built website (frontend: npm run build). When it exists, this server also serves the website.
  frontendDist: env.FRONTEND_DIST || fileURLToPath(new URL('../../frontend/dist', import.meta.url)),

  // The login cookie is sent only on requests that start from the website itself ("lax").
  // Use "none" only if the website and the API live on different domains.
  cookieSameSite: ['lax', 'strict', 'none'].includes(env.COOKIE_SAMESITE) ? env.COOKIE_SAMESITE : 'lax',

  // When true, an account must have a verified email or phone before it can post, enquire or book a visit.
  // Leave it off until real email (SMTP) works, or new users cannot receive their code.
  requireVerified: env.REQUIRE_VERIFIED === 'true',

  // How many listings one account may post in 24 hours (admins are not limited)
  listingsPerDay: Number(env.LISTINGS_PER_DAY || 20),
  // How many new listings one account may contact in 24 hours
  contactsPerDay: Number(env.CONTACTS_PER_DAY || 15),

  // Property images. Leave UPLOAD_DIR empty to use backend/uploads.
  uploadDir: env.UPLOAD_DIR || '',
  // Where files that need a sign-in are kept (brochures). Empty = a "private" folder beside uploads.
  privateDir: env.PRIVATE_DIR || '',
  maxImageSizeMb: 5,
  maxImagesPerProperty: 20,
  // The site's name in a corner of listing and project photos; WATERMARK_PHOTOS=false switches it off
  watermarkPhotos: env.WATERMARK_PHOTOS !== 'false',

  // Alert emails written at night wait until the morning (India time). Off while the tests run.
  quietHours: env.QUIET_HOURS ? env.QUIET_HOURS !== 'false' : env.NODE_ENV !== 'test',
  quietStart: 22,
  quietEnd: 7,
  // The most alert emails one account gets in 24 hours; the rest still show under the bell
  emailsPerDay: Number(env.EMAILS_PER_DAY || 30),

  smtp: {
    host: env.SMTP_HOST || '',
    port: Number(env.SMTP_PORT || 587),
    user: env.SMTP_USER || '',
    pass: env.SMTP_PASS || '',
    from: env.MAIL_FROM || 'Nestnbest <no-reply@nestnbest.com>',
  },
}

export default config
