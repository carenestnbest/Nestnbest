import crypto from 'node:crypto'
import jwt from 'jsonwebtoken'
import config from '../config.js'

export const signSession = (user) =>
  jwt.sign({ sub: user.id, role: user.role }, config.jwtSecret, { expiresIn: `${config.jwtExpiresDays}d` })

export const verifySession = (token) => jwt.verify(token, config.jwtSecret)

export const sessionCookieOptions = () => ({
  httpOnly: true, // JavaScript in the browser cannot read it
  secure: config.isProduction,
  // "none" is only accepted by browsers together with "secure" (https)
  sameSite: config.cookieSameSite === 'none' && !config.isProduction ? 'lax' : config.cookieSameSite,
  maxAge: config.jwtExpiresDays * 24 * 60 * 60 * 1000,
  path: '/',
})

export const setSessionCookie = (res, user) => {
  res.cookie(config.cookieName, signSession(user), sessionCookieOptions())
}

export const clearSessionCookie = (res) => {
  const { maxAge, ...options } = sessionCookieOptions()
  res.clearCookie(config.cookieName, options)
}

export const randomToken = () => crypto.randomBytes(32).toString('hex')

export const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex')
