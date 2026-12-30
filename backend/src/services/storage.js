// Cleans and saves uploaded images on the server's disk under backend/uploads.
// To move to cloud storage later (S3, Cloudinary...), only this file changes.
import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import config from '../config.js'

export const UPLOAD_ROOT = config.uploadDir
  ? path.resolve(config.uploadDir)
  : path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'uploads')

// The real file type is read from the first bytes of the file,
// not from the file name or the type the browser claims.
const detectImageType = (buffer) => {
  if (buffer.length < 12) return null
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpg'
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png'
  if (buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP') return 'webp'
  return null
}

const LARGE = { size: 1920, quality: 82 } // listing page and full-screen gallery
const SMALL = { size: 640, quality: 76 } // cards on the home, search and account pages

// Every photo is redrawn before it is kept:
//  - the hidden data cameras add (GPS position, phone model, date) is left out
//  - it is turned the way the camera was held, shrunk if larger than needed, and saved as JPG
// Returns null when the file is not a real JPG, PNG or WebP image.
export const processImage = async (buffer) => {
  if (!detectImageType(buffer)) return null
  try {
    const draw = ({ size, quality }) =>
      sharp(buffer, { failOn: 'error' })
        .rotate()
        .resize({ width: size, height: size, fit: 'inside', withoutEnlargement: true })
        .flatten({ background: '#ffffff' }) // see-through areas become white
        .jpeg({ quality, mozjpeg: true })
        .toBuffer()
    const [large, small] = await Promise.all([draw(LARGE), draw(SMALL)])
    return { large, small }
  } catch {
    return null
  }
}

// Saves both sizes and returns their public addresses, or null when the file is not a usable image.
export const savePropertyImage = async (propertyId, buffer) => {
  const image = await processImage(buffer)
  if (!image) return null
  const name = crypto.randomBytes(16).toString('hex')
  const dir = path.join(UPLOAD_ROOT, 'properties', propertyId)
  await fs.mkdir(dir, { recursive: true })
  await Promise.all([
    fs.writeFile(path.join(dir, `${name}.jpg`), image.large),
    fs.writeFile(path.join(dir, `${name}-s.jpg`), image.small),
  ])
  const base = `/uploads/properties/${propertyId}/${name}`
  return { url: `${base}.jpg`, thumbUrl: `${base}-s.jpg` }
}

// The cover photo of a blog article, in the same two sizes
export const saveBlogImage = async (postId, buffer) => {
  const image = await processImage(buffer)
  if (!image) return null
  const name = crypto.randomBytes(16).toString('hex')
  const dir = path.join(UPLOAD_ROOT, 'blog', postId)
  await fs.mkdir(dir, { recursive: true })
  await Promise.all([
    fs.writeFile(path.join(dir, `${name}.jpg`), image.large),
    fs.writeFile(path.join(dir, `${name}-s.jpg`), image.small),
  ])
  const base = `/uploads/blog/${postId}/${name}`
  return { url: `${base}.jpg`, thumbUrl: `${base}-s.jpg` }
}

// A lister's logo: one small picture, replacing the one before
export const saveUserLogo = async (userId, buffer) => {
  const image = await processImage(buffer)
  if (!image) return null
  const dir = path.join(UPLOAD_ROOT, 'logos', userId)
  await fs.rm(dir, { recursive: true, force: true })
  await fs.mkdir(dir, { recursive: true })
  const name = crypto.randomBytes(16).toString('hex')
  await fs.writeFile(path.join(dir, `${name}.jpg`), image.small)
  return `/uploads/logos/${userId}/${name}.jpg`
}
export const deleteUserLogo = async (userId) => {
  await fs.rm(path.join(UPLOAD_ROOT, 'logos', userId), { recursive: true, force: true })
}

export const deleteBlogFolder = async (postId) => {
  await fs.rm(path.join(UPLOAD_ROOT, 'blog', postId), { recursive: true, force: true })
}

export const toDiskPath = (url) => {
  const resolved = path.resolve(UPLOAD_ROOT, url.replace(/^\/uploads\//, ''))
  // Never touch anything outside the uploads folder
  return resolved.startsWith(UPLOAD_ROOT + path.sep) ? resolved : null
}

export const deleteFile = async (url) => {
  const diskPath = url ? toDiskPath(url) : null
  if (diskPath) await fs.rm(diskPath, { force: true })
}

export const deletePropertyFolder = async (propertyId) => {
  await fs.rm(path.join(UPLOAD_ROOT, 'properties', propertyId), { recursive: true, force: true })
}
