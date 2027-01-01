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

const FEEDBACK_TOPICS = { problem: 'Something is not working', idea: 'An idea', other: 'Something else' }
const feedbackSchema = z.object({
  topic: z.enum(['problem', 'idea', 'other']).default('other'),
  rating: z.number().int().min(1).max(5).nullable().default(null),
  message: z.string().trim().max(2000, 'Please keep it within 2,000 letters').default(''),
  name: z.string().trim().max(120).default(''),
  // Only needed if the person wants an answer
  email: email.or(z.literal('')).default(''),
  // Where they were on the site: a path on this site only
  page: z.string().trim().max(300).regex(/^\/(?!\/)[^\s]*$/).or(z.literal('')).default(''),
}).superRefine((data, ctx) => {
  if (data.rating === null && data.message.length < 10) ctx.addIssue({ code: 'custom', path: ['message'], message: 'Please give a rating or write a few words' })
})

// POST /api/feedback  { topic, rating, message, name, email, page } — the Feedback button on every page
router.post('/feedback', limiter, async (req, res) => {
  const data = feedbackSchema.parse(req.body)
  await query(
    `INSERT INTO contact_messages (kind, subject, name, email, message, rating, page) VALUES ('feedback', $1, $2, $3, $4, $5, $6)`,
    [FEEDBACK_TOPICS[data.topic], data.name || 'A visitor', data.email, data.message || '(rating only)', data.rating, data.page || null],
  )
  res.status(201).json({ message: 'Thank you. Your feedback has reached our team.' })
})

// POST /api/newsletter  { email } — subscribing twice is fine
router.post('/newsletter', limiter, async (req, res) => {
  const data = z.object({ email }).parse(req.body)
  await query('INSERT INTO newsletter_subscribers (email) VALUES ($1) ON CONFLICT DO NOTHING', [data.email])
  res.status(201).json({ message: 'You are subscribed.' })
})

export default router
