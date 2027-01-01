// Messages between a buyer and a lister about one lead — mounted at /api/chats.
// Only the two people of the lead can read or write; the team cannot.
import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { z } from 'zod'
import config from '../config.js'
import { query } from '../db/pool.js'
import { ApiError } from '../middleware/errors.js'
import { requireAuth } from '../middleware/auth.js'
import { sendEmail } from '../services/notifier.js'

const router = Router()
router.use(requireAuth)

const MAX_MESSAGES = 200
const limiter = rateLimit({
  windowMs: 10 * 60 * 1000, limit: 40, standardHeaders: true, legacyHeaders: false, skip: () => config.env === 'test',
  keyGenerator: (req) => req.user.id,
  message: { error: { message: 'You are sending messages very fast. Please wait a few minutes.', code: 'rate_limited' } },
})

// The lead, and which side the signed-in person is on; 404 for everyone else
const findChat = async (req) => {
  if (!z.uuid().safeParse(req.params.leadId).success) throw new ApiError(404, 'Conversation not found.', 'not_found')
  const { rows } = await query(
    `SELECT l.id, l.owner_id, l.buyer_id, l.buyer_name, l.status, l.first_response_at,
            coalesce(p.title, pr.name, l.property_title) AS title,
            o.first_name AS owner_first, o.last_name AS owner_last, o.email AS owner_email, o.status AS owner_status,
            b.first_name AS buyer_first, b.email AS buyer_email, b.status AS buyer_status,
            EXISTS (SELECT 1 FROM user_blocks ub WHERE ub.blocker_id = l.owner_id AND ub.blocked_id = l.buyer_id) AS blocked
     FROM leads l JOIN users o ON o.id = l.owner_id JOIN users b ON b.id = l.buyer_id
          LEFT JOIN properties p ON p.id = l.property_id LEFT JOIN projects pr ON pr.id = l.project_id
     WHERE l.id = $1 AND $2 IN (l.owner_id, l.buyer_id)`,
    [req.params.leadId, req.user.id],
  )
  const lead = rows[0]
  if (!lead) throw new ApiError(404, 'Conversation not found.', 'not_found')
  return { lead, side: lead.owner_id === req.user.id ? 'lister' : 'buyer' }
}

const messagesOf = async (leadId, userId) => {
  const { rows } = await query(
    `SELECT * FROM (SELECT id, sender_id, body, created_at, read_at FROM lead_messages WHERE lead_id = $1 ORDER BY created_at DESC, id LIMIT ${MAX_MESSAGES}) m ORDER BY created_at, id`,
    [leadId],
  )
  return rows.map((m) => ({ id: m.id, mine: m.sender_id === userId, body: m.body, at: m.created_at, read: Boolean(m.read_at) }))
}

// Why this person cannot write right now, or null
const closedReason = (lead, side) => {
  if (lead.owner_status !== 'active' || lead.buyer_status !== 'active') return 'The other person\'s account is not active any more.'
  if (lead.blocked) return side === 'buyer' ? 'This lister is not taking messages from your account.' : 'You have blocked this person. Unblock them to write.'
  return null
}

// How many messages from the other side each lead of this person still has unread
export const unreadByLead = async (userId, leadIds) => {
  if (leadIds.length === 0) return new Map()
  const { rows } = await query(
    `SELECT lead_id, count(*)::int AS count FROM lead_messages WHERE lead_id = ANY($1) AND sender_id <> $2 AND read_at IS NULL GROUP BY lead_id`,
    [leadIds, userId],
  )
  return new Map(rows.map((r) => [r.lead_id, r.count]))
}

// GET /api/chats/:leadId — the conversation; opening it marks the other side's messages as read
router.get('/:leadId', async (req, res) => {
  const { lead, side } = await findChat(req)
  await query('UPDATE lead_messages SET read_at = now() WHERE lead_id = $1 AND sender_id <> $2 AND read_at IS NULL', [lead.id, req.user.id])
  res.set('Cache-Control', 'no-store')
  res.json({
    title: lead.title,
    // Who the signed-in person is talking to
    with: side === 'lister' ? lead.buyer_name : `${lead.owner_first} ${lead.owner_last ? `${lead.owner_last[0]}.` : ''}`.trim(),
    side,
    closed: closedReason(lead, side),
    messages: await messagesOf(lead.id, req.user.id),
  })
})

// POST /api/chats/:leadId  { body } — send a message
router.post('/:leadId', limiter, async (req, res) => {
  const { lead, side } = await findChat(req)
  const closed = closedReason(lead, side)
  if (closed) throw new ApiError(403, closed, 'chat_closed')
  const { body } = z.object({ body: z.string().trim().min(1, 'Please write a message').max(1000, 'Please keep a message within 1,000 letters') }).parse(req.body)

  // The other person is emailed once, for the first message they have not read yet, not for each one
  const waiting = await query('SELECT 1 FROM lead_messages WHERE lead_id = $1 AND sender_id = $2 AND read_at IS NULL LIMIT 1', [lead.id, req.user.id])
  await query('INSERT INTO lead_messages (lead_id, sender_id, body) VALUES ($1, $2, $3)', [lead.id, req.user.id, body])
  if (side === 'lister') {
    // Writing back is an answer: the lead leaves "New", and the first answer is timed
    await query(
      `UPDATE leads SET first_response_at = coalesce(first_response_at, now()), status = CASE WHEN status = 'new' THEN 'contacted' ELSE status END WHERE id = $1`,
      [lead.id],
    )
  } else {
    // A buyer writing again brings the lead back to the top of the lister's list
    await query('UPDATE leads SET updated_at = now() WHERE id = $1', [lead.id])
  }
  if (waiting.rows.length === 0) {
    const toLister = side === 'buyer'
    const link = toLister ? '/dashboard?tab=leads' : '/account?tab=enquiries'
    const from = toLister ? lead.buyer_name : lead.owner_first
    sendEmail({
      to: toLister ? lead.owner_email : lead.buyer_email,
      notify: { kind: 'messages', link, title: `New message about "${lead.title}"`, body: `${from}: ${body}` },
      subject: `New message about "${lead.title}"`,
      text: `Hi ${toLister ? lead.owner_first : lead.buyer_first},\n\n${from} wrote to you about "${lead.title}":\n\n${body}\n\nRead and answer here: ${config.appUrl}${link}`,
    }).catch((err) => console.error('Could not send the message email:', err.message))
  }
  res.status(201).json({ messages: await messagesOf(lead.id, req.user.id) })
})

export default router
