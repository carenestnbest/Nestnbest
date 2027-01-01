// A shortlist someone shared with a private link: open to anyone who has the link, no sign-in.
import { Router } from 'express'
import { query } from '../db/pool.js'
import { ApiError } from '../middleware/errors.js'
import { loadImages, toCard } from './properties.js'

const router = Router()

// GET /api/shortlists/:token — the first name of the person and the properties they saved that
// are still on the site. Their private notes are never included.
router.get('/:token', async (req, res) => {
  const token = String(req.params.token)
  const owner = /^[0-9a-f]{32}$/.test(token)
    ? (await query(`SELECT id, first_name FROM users WHERE shortlist_share_token = $1 AND status = 'active'`, [token])).rows[0]
    : null
  if (!owner) throw new ApiError(404, 'This link does not work any more. Ask the person for a new one.', 'not_found')
  const { rows } = await query(
    `SELECT p.* FROM shortlists s JOIN properties p ON p.id = s.property_id JOIN users u ON u.id = p.owner_id
     WHERE s.user_id = $1 AND p.status = 'live' AND u.status = 'active' ORDER BY s.created_at DESC`,
    [owner.id],
  )
  const images = await loadImages(rows.map((r) => r.id))
  res.set('Cache-Control', 'no-store')
  res.json({ name: owner.first_name, properties: rows.map((r) => toCard(r, images.get(r.id))) })
})

export default router
