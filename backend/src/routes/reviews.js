// Reviews of builders and consultants — mounted under /api/listers/:id/reviews.
// Only a person who contacted the lister through Nestnbest may write one, once.
import { Router } from 'express'
import { z } from 'zod'
import { query } from '../db/pool.js'
import { ApiError } from '../middleware/errors.js'
import { optionalAuth, requireAuth } from '../middleware/auth.js'
import { sendEmail } from '../services/notifier.js'
import config from '../config.js'
import { findLister } from './listers.js'

const router = Router({ mergeParams: true })
const PAGE_SIZE = 10
const STAFF = ['admin', 'moderator', 'support']

// "Meena K." — enough to look real, not enough to find the person
const authorName = (r) => `${r.first_name} ${r.last_name ? `${r.last_name[0]}.` : ''}`.trim()

// Average and count of the published reviews of one lister
export const ratingOf = async (listerId) => {
  const { rows } = await query(
    "SELECT count(*)::int AS count, round(avg(rating), 1)::float AS average FROM lister_reviews WHERE lister_id = $1 AND status = 'published'",
    [listerId],
  )
  return { count: rows[0].count, average: rows[0].count ? rows[0].average : null }
}

const mustFind = async (id) => {
  const lister = await findLister(id)
  if (!lister) throw new ApiError(404, 'This profile is not available.', 'not_found')
  return lister
}

// Has this person dealt with the lister here? (An enquiry, a phone view or a visit all create a lead.)
const hasContacted = async (userId, listerId) =>
  (await query('SELECT 1 FROM leads WHERE buyer_id = $1 AND owner_id = $2 LIMIT 1', [userId, listerId])).rows.length > 0

// GET /api/listers/:id/reviews?page= — published reviews, the rating, and what the signed-in visitor may do
router.get('/', optionalAuth, async (req, res) => {
  const lister = await mustFind(req.params.id)
  const page = /^[1-9]\d{0,3}$/.test(req.query.page || '') ? Number(req.query.page) : 1
  const { rows } = await query(
    `SELECT r.id, r.rating, r.comment, r.created_at, r.updated_at, r.reply, r.replied_at, u.first_name, u.last_name
     FROM lister_reviews r JOIN users u ON u.id = r.author_id
     WHERE r.lister_id = $1 AND r.status = 'published'
     ORDER BY r.created_at DESC, r.id LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`,
    [lister.id],
  )
  let mine = null
  let canReview = false
  let whyNot = 'signed_out'
  if (req.user) {
    const own = await query('SELECT rating, comment, status FROM lister_reviews WHERE lister_id = $1 AND author_id = $2', [lister.id, req.user.id])
    mine = own.rows[0] || null
    if (req.user.id === lister.id) whyNot = 'own_profile'
    else if (STAFF.includes(req.user.role)) whyNot = 'staff'
    else if (!(await hasContacted(req.user.id, lister.id))) whyNot = 'not_contacted'
    else {
      canReview = true
      whyNot = null
    }
  }
  res.json({
    rating: await ratingOf(lister.id),
    reviews: rows.map((r) => ({
      id: r.id, rating: r.rating, comment: r.comment, author: authorName(r), at: r.created_at, edited: r.updated_at > r.created_at,
      reply: r.reply, repliedAt: r.replied_at,
    })),
    // The person this page is about may answer each review
    canReply: req.user?.id === lister.id,
    page,
    pageSize: PAGE_SIZE,
    mine,
    canReview,
    whyNot,
  })
})

// POST /api/listers/:id/reviews  { rating, comment } — write a review, or replace the one written before
router.post('/', requireAuth, async (req, res) => {
  const lister = await mustFind(req.params.id)
  const data = z
    .object({
      rating: z.coerce.number({ message: 'Please choose 1 to 5 stars' }).int().min(1, 'Please choose 1 to 5 stars').max(5, 'Please choose 1 to 5 stars'),
      comment: z.string().trim().min(20, 'Please write at least 20 characters about your experience').max(800, 'Please keep the review under 800 characters'),
    })
    .parse(req.body)
  if (req.user.id === lister.id) throw new ApiError(403, 'You cannot review yourself.', 'own_profile')
  if (STAFF.includes(req.user.role)) throw new ApiError(403, 'Staff accounts cannot write reviews.', 'forbidden')
  if (!(await hasContacted(req.user.id, lister.id))) {
    throw new ApiError(403, 'You can review someone after you have contacted them about one of their listings.', 'not_contacted')
  }
  const before = await query('SELECT id, status FROM lister_reviews WHERE lister_id = $1 AND author_id = $2', [lister.id, req.user.id])
  // A review the team hid stays hidden; rewriting it does not put it back on the site
  if (before.rows[0]?.status === 'hidden') throw new ApiError(403, 'Your review of this person was removed by our team.', 'review_hidden')
  const { rows } = await query(
    `INSERT INTO lister_reviews (lister_id, author_id, rating, comment) VALUES ($1, $2, $3, $4)
     ON CONFLICT (lister_id, author_id) DO UPDATE SET rating = EXCLUDED.rating, comment = EXCLUDED.comment, updated_at = now()
     RETURNING rating, comment, status`,
    [lister.id, req.user.id, data.rating, data.comment],
  )
  if (!before.rows[0]) {
    const to = (await query('SELECT email, first_name FROM users WHERE id = $1', [lister.id])).rows[0]
    sendEmail({
      to: to.email,
      notify: { kind: 'reviews', link: `/lister/${lister.id}`, title: `You have a new ${data.rating}-star review`, body: data.comment },
      subject: `You have a new ${data.rating}-star review on Nestnbest`,
      text: `Hi ${to.first_name},\n\nSomeone who contacted you on Nestnbest has reviewed you: ${data.rating} out of 5 stars.\n\n"${data.comment}"\n\nSee your profile page: ${config.appUrl.replace(/\/$/, '')}/lister/${lister.id}\n\nIf a review breaks our rules (abuse, false claims, not a real customer), tell us from the Contact page and our team will look at it.`,
    }).catch((err) => console.error('Could not tell the lister about a review:', err.message))
  }
  res.status(before.rows[0] ? 200 : 201).json({ mine: rows[0], rating: await ratingOf(lister.id) })
})

// PUT /api/listers/:id/reviews/:reviewId/reply  { reply } — the lister answers a review, or changes the answer
router.put('/:reviewId/reply', requireAuth, async (req, res) => {
  const lister = await mustFind(req.params.id)
  if (req.user.id !== lister.id) throw new ApiError(403, 'Only the person who was reviewed can reply.', 'forbidden')
  const data = z.object({ reply: z.string().trim().min(2, 'Please write your reply').max(600, 'Please keep the reply under 600 characters') }).parse(req.body)
  if (!z.uuid().safeParse(req.params.reviewId).success) throw new ApiError(404, 'That review is not on the site any more.', 'not_found')
  const before = await query("SELECT id, author_id, reply FROM lister_reviews WHERE id = $1 AND lister_id = $2 AND status = 'published'", [req.params.reviewId, lister.id])
  if (!before.rows[0]) throw new ApiError(404, 'That review is not on the site any more.', 'not_found')
  const { rows } = await query('UPDATE lister_reviews SET reply = $1, replied_at = now() WHERE id = $2 RETURNING reply, replied_at', [data.reply, before.rows[0].id])

  // The reviewer hears about the first reply, not about every correction of it
  if (!before.rows[0].reply) {
    const to = (await query("SELECT email, first_name FROM users WHERE id = $1 AND status = 'active'", [before.rows[0].author_id])).rows[0]
    const who = lister.company_name || `${lister.first_name} ${lister.last_name}`
    if (to) {
      sendEmail({
        to: to.email,
        notify: { kind: 'reviews', link: `/lister/${lister.id}`, title: `${who} replied to your review`, body: data.reply },
        subject: `${who} replied to your review on Nestnbest`,
        text: `Hi ${to.first_name},\n\n${who} has replied to the review you wrote on Nestnbest:\n\n"${data.reply}"\n\nSee it here: ${config.appUrl.replace(/\/$/, '')}/lister/${lister.id}\n\nNestnbest`,
      }).catch((err) => console.error('Could not tell the reviewer about a reply:', err.message))
    }
  }
  res.json({ reply: rows[0].reply, repliedAt: rows[0].replied_at })
})

// DELETE /api/listers/:id/reviews/:reviewId/reply — the lister takes the answer back
router.delete('/:reviewId/reply', requireAuth, async (req, res) => {
  const lister = await mustFind(req.params.id)
  if (req.user.id !== lister.id) throw new ApiError(403, 'Only the person who was reviewed can do this.', 'forbidden')
  if (z.uuid().safeParse(req.params.reviewId).success) {
    await query('UPDATE lister_reviews SET reply = NULL, replied_at = NULL WHERE id = $1 AND lister_id = $2', [req.params.reviewId, lister.id])
  }
  res.json({ reply: null })
})

// DELETE /api/listers/:id/reviews — take back my own review
router.delete('/', requireAuth, async (req, res) => {
  const lister = await mustFind(req.params.id)
  await query("DELETE FROM lister_reviews WHERE lister_id = $1 AND author_id = $2 AND status = 'published'", [lister.id, req.user.id])
  res.json({ rating: await ratingOf(lister.id) })
})

export default router
