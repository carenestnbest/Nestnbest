import express from 'express'
import helmet from 'helmet'
import cors from 'cors'
import cookieParser from 'cookie-parser'
import compression from 'compression'
import config from './config.js'
import pool from './db/pool.js'
import authRoutes from './routes/auth.js'
import propertyRoutes from './routes/properties.js'
import adminRoutes from './routes/admin.js'
import leadRoutes from './routes/leads.js'
import inboxRoutes from './routes/inbox.js'
import accountRoutes from './routes/account.js'
import metaRoutes from './routes/meta.js'
import messageRoutes from './routes/messages.js'
import siteRoutes from './routes/site.js'
import { UPLOAD_ROOT } from './services/storage.js'
import { errorHandler, notFound } from './middleware/errors.js'

const app = express()

// Needed for correct client IPs and secure cookies behind a hosting proxy
app.set('trust proxy', 1)

// Photos are loaded by the website from another address, so allow cross-origin image loading
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  // What the website's pages may load. Scripts come only from this site.
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com', 'https://cdn.jsdelivr.net'],
      fontSrc: ["'self'", 'data:', 'https://fonts.gstatic.com', 'https://cdn.jsdelivr.net'],
      imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
      connectSrc: ["'self'"],
      frameSrc: ['https://www.google.com', 'https://maps.google.com'],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      frameAncestors: ["'self'"],
      formAction: ["'self'"],
      // Only a real (https) site should force https; on a developer's computer the site runs on http
      upgradeInsecureRequests: config.env === 'production' ? [] : null,
    },
  },
}))
// Pages, scripts and API answers are sent compressed (photos already are)
app.use(compression())
app.use(cors({ origin: config.clientUrls, credentials: true }))
app.use(express.json({ limit: '1mb' }))
app.use(cookieParser())

app.get('/api/health', async (req, res) => {
  await pool.query('SELECT 1')
  res.json({ status: 'ok' })
})

// Uploaded photos. Only image files are ever saved here, and they are never executed.
app.use('/uploads', express.static(UPLOAD_ROOT, { index: false, maxAge: '7d', setHeaders: (res) => res.set('X-Content-Type-Options', 'nosniff') }))

app.use('/api/auth', authRoutes)
app.use('/api/properties', propertyRoutes)
app.use('/api/properties', leadRoutes)
app.use('/api/leads', inboxRoutes)
app.use('/api/me', accountRoutes)
app.use('/api/meta', metaRoutes)
app.use('/api/admin', adminRoutes)
app.use('/api', messageRoutes)

// Unknown API addresses answer in JSON; everything else may be a page of the website
app.use('/api', notFound)
app.use(siteRoutes)

app.use(notFound)
app.use(errorHandler)

export default app
