import express from 'express'
import helmet from 'helmet'
import cors from 'cors'
import cookieParser from 'cookie-parser'
import compression from 'compression'
import { rateLimit } from 'express-rate-limit'
import config from './config.js'
import pool from './db/pool.js'
import authRoutes from './routes/auth.js'
import propertyRoutes from './routes/properties.js'
import adminRoutes from './routes/admin.js'
import blogRoutes, { adminBlogRouter } from './routes/blog.js'
import areaRoutes from './routes/areas.js'
import unsubscribeRoutes from './routes/unsubscribe.js'
import listerRoutes from './routes/listers.js'
import reviewRoutes from './routes/reviews.js'
import requirementRoutes from './routes/requirements.js'
import twoStepRoutes from './routes/twoStep.js'
import leadRoutes from './routes/leads.js'
import inboxRoutes from './routes/inbox.js'
import accountRoutes from './routes/account.js'
import chatRoutes from './routes/chats.js'
import teamRoutes from './routes/team.js'
import sharedShortlistRoutes from './routes/sharedShortlist.js'
import metaRoutes from './routes/meta.js'
import messageRoutes from './routes/messages.js'
import visitRoutes from './routes/visits.js'
import projectRoutes from './routes/projects.js'
import siteRoutes from './routes/site.js'
import { UPLOAD_ROOT } from './services/storage.js'
import { ApiError, errorHandler, notFound } from './middleware/errors.js'
import { emailsDone } from './services/notifier.js'

const app = express()

// Needed for correct client IPs and secure cookies behind a hosting proxy
app.set('trust proxy', 1)

// Tests only: an answer waits for the emails it started, so a test can check them straight away
if (config.env === 'test') {
  app.use((req, res, next) => {
    const end = res.end.bind(res)
    res.end = (...args) => {
      emailsDone().then(() => end(...args))
      return res
    }
    next()
  })
}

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
      frameSrc: ['https://www.google.com', 'https://maps.google.com', 'https://www.youtube-nocookie.com', 'https://kuula.co', 'https://my.matterport.com'],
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

// A change (anything that is not just reading) is accepted only when it comes from the website itself.
// Browsers say where a request started in the Origin header, and another website cannot fake it.
// This stops a malicious page from acting as a visitor who is signed in here.
const ownOrigins = new Set([...config.clientUrls, config.appUrl].map((u) => u.replace(/\/$/, '')))
app.use('/api', (req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next()
  // The unsubscribe link proves itself with its own signed pass, and mail programs call it from their own sites
  if (req.path === '/unsubscribe') return next()
  const origin = req.get('origin')
  if (!origin || ownOrigins.has(origin) || origin === `${req.protocol}://${req.get('host')}`) return next()
  throw new ApiError(403, 'This request did not come from the Nestnbest website.', 'bad_origin')
})

// A generous ceiling per address, so one computer cannot flood the server
app.use('/api', rateLimit({
  windowMs: 5 * 60 * 1000,
  limit: 1500,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => config.env === 'test',
  message: { error: { message: 'Too many requests. Please slow down and try again in a few minutes.', code: 'rate_limited' } },
}))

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
app.use('/api/chats', chatRoutes)
app.use('/api/team', teamRoutes)
app.use('/api/projects', projectRoutes)
app.use('/api/me/two-step', twoStepRoutes)
app.use('/api/me', accountRoutes)
app.use('/api/shortlists', sharedShortlistRoutes)
app.use('/api/meta', metaRoutes)
app.use('/api/blog', blogRoutes)
app.use('/api/areas', areaRoutes)
app.use('/api/unsubscribe', unsubscribeRoutes)
app.use('/api/listers/:id/reviews', reviewRoutes)
app.use('/api/listers', listerRoutes)
app.use('/api/requirements', requirementRoutes)
app.use('/api/admin/blog', adminBlogRouter)
app.use('/api/admin', adminRoutes)
app.use('/api', visitRoutes)
app.use('/api', messageRoutes)

// Unknown API addresses answer in JSON; everything else may be a page of the website
app.use('/api', notFound)
app.use(siteRoutes)

app.use(notFound)
app.use(errorHandler)

export default app
