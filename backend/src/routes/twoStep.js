// Two-step login settings for the signed-in person: /api/me/two-step
import { Router } from 'express'
import bcrypt from 'bcryptjs'
import QRCode from 'qrcode'
import { z } from 'zod'
import { query } from '../db/pool.js'
import { ApiError } from '../middleware/errors.js'
import { requireAuth } from '../middleware/auth.js'
import { checkAppCode, checkSecondStep, decryptSecret, encryptSecret, makeBackupCodes, newSecret, setupLink, turnOff } from '../services/twoStep.js'

const router = Router()
router.use(requireAuth)

const codeSchema = z.object({ code: z.string().trim().min(6, 'Please enter the 6-digit code').max(20) })

// GET /api/me/two-step — is it on, and how many backup codes are left
router.get('/', async (req, res) => {
  const { rows } = await query(
    `SELECT u.totp_enabled_at, (SELECT count(*)::int FROM two_step_backup_codes c WHERE c.user_id = u.id AND c.used_at IS NULL) AS codes_left
     FROM users u WHERE u.id = $1`,
    [req.user.id],
  )
  res.json({ enabled: Boolean(rows[0].totp_enabled_at), enabledAt: rows[0].totp_enabled_at, backupCodesLeft: rows[0].codes_left })
})

// POST /api/me/two-step/setup — a fresh key and its QR code. Nothing changes at sign-in until it is confirmed.
router.post('/setup', async (req, res) => {
  const current = await query('SELECT totp_enabled_at FROM users WHERE id = $1', [req.user.id])
  if (current.rows[0].totp_enabled_at) throw new ApiError(409, 'Two-step login is already on.', 'two_step_on')
  const secret = newSecret()
  await query('UPDATE users SET totp_secret = $1, totp_last_step = NULL WHERE id = $2', [encryptSecret(secret), req.user.id])
  const link = setupLink(req.user.email, secret)
  const svg = await QRCode.toString(link, { type: 'svg', margin: 1, width: 220, errorCorrectionLevel: 'M' })
  res.set('Cache-Control', 'no-store')
  res.json({
    // Shown in groups of four for typing by hand when the camera cannot be used
    key: secret.match(/.{1,4}/g).join(' '),
    qr: `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`,
  })
})

// POST /api/me/two-step/enable { code } — the first code from the app switches it on and gives the backup codes
router.post('/enable', async (req, res) => {
  const { code } = codeSchema.parse(req.body)
  const { rows } = await query('SELECT totp_secret, totp_enabled_at, totp_last_step FROM users WHERE id = $1', [req.user.id])
  const user = rows[0]
  if (user.totp_enabled_at) throw new ApiError(409, 'Two-step login is already on.', 'two_step_on')
  if (!user.totp_secret) throw new ApiError(400, 'Please start the setup again.', 'two_step_not_started')
  if (!(await checkAppCode(req.user.id, decryptSecret(user.totp_secret), code.replace(/\s/g, ''), user.totp_last_step))) {
    throw new ApiError(400, 'That code is not right. Check that the time on your phone is correct and try the next code.', 'two_step_wrong')
  }
  await query('UPDATE users SET totp_enabled_at = now(), totp_failures = 0, totp_locked_until = NULL WHERE id = $1', [req.user.id])
  res.set('Cache-Control', 'no-store')
  res.json({ enabled: true, backupCodes: await makeBackupCodes(req.user.id) })
})

// POST /api/me/two-step/disable { password, code } — both are needed to switch it off
router.post('/disable', async (req, res) => {
  const data = codeSchema.extend({ password: z.string().min(1, 'Please enter your password') }).parse(req.body)
  const { rows } = await query('SELECT password_hash, totp_enabled_at FROM users WHERE id = $1', [req.user.id])
  if (!rows[0].totp_enabled_at) throw new ApiError(409, 'Two-step login is not on.', 'two_step_off')
  if (!(await bcrypt.compare(data.password, rows[0].password_hash))) {
    throw new ApiError(400, 'That password is not right.', 'wrong_password')
  }
  await checkSecondStep(req.user.id, data.code)
  await turnOff(req.user.id)
  res.json({ enabled: false })
})

export default router
