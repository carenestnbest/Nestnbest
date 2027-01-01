// A builder's or consultant's team — mounted at /api/team. Team members have no login; the
// lister adds them by name and phone and gives leads to them in Dashboard → Leads.
import { Router } from 'express'
import { z } from 'zod'
import { query } from '../db/pool.js'
import { ApiError } from '../middleware/errors.js'
import { requireAuth, requireRole } from '../middleware/auth.js'

const router = Router()
export const TEAM_ROLES = ['builder', 'consultant', 'admin']
router.use(requireAuth, requireRole(...TEAM_ROLES))

const MAX_MEMBERS = 20
const memberSchema = z.object({
  name: z.string().trim().min(2, 'Please enter the name').max(80, 'Please keep the name within 80 letters'),
  phone: z.string().trim().regex(/^\+?[0-9][0-9 -]{7,17}$/, 'Please enter a valid phone number'),
})

// The team with how many leads each person holds that are still open (not closed, not lost)
export const teamOf = async (ownerId) => {
  const { rows } = await query(
    `SELECT m.id, m.name, m.phone,
            (SELECT count(*)::int FROM leads l WHERE l.assigned_to = m.id AND l.status NOT IN ('closed', 'lost')) AS open_leads
     FROM team_members m WHERE m.owner_id = $1 ORDER BY m.created_at, m.id`,
    [ownerId],
  )
  return rows.map((m) => ({ id: m.id, name: m.name, phone: m.phone, openLeads: m.open_leads }))
}

// GET /api/team
router.get('/', async (req, res) => {
  res.json({ members: await teamOf(req.user.id), max: MAX_MEMBERS })
})

// POST /api/team  { name, phone }
router.post('/', async (req, res) => {
  const data = memberSchema.parse(req.body)
  const count = await query('SELECT count(*)::int AS count FROM team_members WHERE owner_id = $1', [req.user.id])
  if (count.rows[0].count >= MAX_MEMBERS) throw new ApiError(409, `A team can have up to ${MAX_MEMBERS} people. Remove someone to add another.`, 'team_full')
  await query('INSERT INTO team_members (owner_id, name, phone) VALUES ($1, $2, $3)', [req.user.id, data.name, data.phone])
  res.status(201).json({ members: await teamOf(req.user.id), max: MAX_MEMBERS })
})

// DELETE /api/team/:id — their leads stay with the lister, given to nobody
router.delete('/:id', async (req, res) => {
  if (!z.uuid().safeParse(req.params.id).success) throw new ApiError(404, 'This person is not in your team.', 'not_found')
  const { rowCount } = await query('DELETE FROM team_members WHERE id = $1 AND owner_id = $2', [req.params.id, req.user.id])
  if (rowCount === 0) throw new ApiError(404, 'This person is not in your team.', 'not_found')
  res.json({ members: await teamOf(req.user.id), max: MAX_MEMBERS })
})

export default router
