// The website's own forms: contact page, job applications and the newsletter box.
// They are open to everyone, so each visitor can send only a few per hour.
import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { z } from 'zod'
import config from '../config.js'
import { query } from '../db/pool.js'
import { sendEmail } from '../services/notifier.js'

const router = Router()

const limiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => config.env === 'test',
  message: { error: { message: 'Too many messages. Please try again in an hour.', code: 'rate_limited' } },
})

const email = z.string().trim().toLowerCase().pipe(z.email('Please enter a valid email address'))

const contactSchema = z.object({
  kind: z.enum(['contact', 'job']).default('contact'),
  subject: z.string().trim().min(2, 'Please choose a subject').max(150),
  name: z.string().trim().min(2, 'Please enter your name').max(120),
  email,
  phone: z.string().trim().regex(/^\+?[0-9][0-9 -]{5,17}$/, 'Please enter a valid phone number').optional().or(z.literal('')),
  message: z.string().trim().min(10, 'Please write a few words about how we can help').max(3000),
})

// POST /api/contact
router.post('/contact', limiter, async (req, res) => {
  const data = contactSchema.parse(req.body)
  await query(
    'INSERT INTO contact_messages (kind, subject, name, email, phone, message) VALUES ($1, $2, $3, $4, $5, $6)',
    [data.kind, data.subject, data.name, data.email, data.phone || null, data.message],
  )
  // The team reads messages in the admin panel; an email copy is sent when CONTACT_EMAIL is set
  if (config.contactEmail) {
    sendEmail({
      to: config.contactEmail,
      subject: `Website ${data.kind === 'job' ? 'job application' : 'message'}: ${data.subject}`,
      text: `From: ${data.name}\nEmail: ${data.email}\nPhone: ${data.phone || 'not given'}\n\n${data.message}`,
    }).catch((err) => console.error('Could not email the contact message:', err.message))
  }
  res.status(201).json({ message: 'Thank you. Our team will get back to you.' })
})

// POST /api/newsletter  { email } — subscribing twice is fine
router.post('/newsletter', limiter, async (req, res) => {
  const data = z.object({ email }).parse(req.body)
  await query('INSERT INTO newsletter_subscribers (email) VALUES ($1) ON CONFLICT DO NOTHING', [data.email])
  res.status(201).json({ message: 'You are subscribed.' })
})

export default router
