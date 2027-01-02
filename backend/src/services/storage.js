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

// The word "Nestnbest" drawn see-through across the middle of listing photos, so other sites and
// fake listers cannot pass them off as their own (F12.9). The middle, not a corner: a corner is cut
// off wherever the page crops a photo to fit a box, and is easy to trim away. It is a picture, not text, so it looks the
// same on every server whatever fonts are installed. Switch off with WATERMARK_PHOTOS=false.
const WATERMARK_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'watermark.png')
let watermarkSource
const watermarkFor = async (width, height) => {
  if (watermarkSource === undefined) watermarkSource = await fs.readFile(WATERMARK_FILE).catch(() => null)
  // Too small a photo has no room for it
  if (!watermarkSource || width < 500 || height < 300) return null
  const markWidth = Math.round(Math.min(width * 0.4, 700))
  const input = await sharp(watermarkSource).resize({ width: markWidth }).toBuffer({ resolveWithObject: true })
  return { input: input.data, left: Math.round((width - input.info.width) / 2), top: Math.round((height - input.info.height) / 2) }
}

// Every photo is redrawn before it is kept:
//  - the hidden data cameras add (GPS position, phone model, date) is left out
//  - it is turned the way the camera was held, shrunk if larger than needed, and saved as JPG
// Returns null when the file is not a real JPG, PNG or WebP image.
// With { watermark: true } the large copy also gets the site's name in a corner.
export const processImage = async (buffer, { watermark = false } = {}) => {
  if (!detectImageType(buffer)) return null
  try {
    const draw = ({ size, quality }) =>
      sharp(buffer, { failOn: 'error' })
        .rotate()
        .resize({ width: size, height: size, fit: 'inside', withoutEnlargement: true })
        .flatten({ background: '#ffffff' }) // see-through areas become white
        .jpeg({ quality, mozjpeg: true })
        .toBuffer()
    let [large, small] = await Promise.all([draw(LARGE), draw(SMALL)])
    if (watermark && config.watermarkPhotos) {
      const { width, height } = await sharp(large).metadata()
      const mark = await watermarkFor(width, height)
      if (mark) large = await sharp(large).composite([mark]).jpeg({ quality: LARGE.quality, mozjpeg: true }).toBuffer()
    }
    return { large, small }
  } catch {
    return null
  }
}

// Saves both sizes and returns their public addresses, or null when the file is not a usable image.
export const savePropertyImage = async (propertyId, buffer) => {
  const image = await processImage(buffer, { watermark: true })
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

// Files that must not be reachable by a plain web address (brochures given only after sign-in).
// They live beside the uploads folder, not inside it, so no web server setting can expose them by accident.
export const PRIVATE_ROOT = config.privateDir ? path.resolve(config.privateDir) : path.join(UPLOAD_ROOT, '..', 'private')

// Saves a project's brochure and returns its file name, or null when the file is not a PDF.
// The type is read from the file's first bytes, not from its name.
export const saveBrochure = async (projectId, buffer) => {
  if (buffer.length < 5 || buffer.subarray(0, 5).toString('latin1') !== '%PDF-') return null
  const dir = path.join(PRIVATE_ROOT, 'brochures', projectId)
  await fs.rm(dir, { recursive: true, force: true })
  await fs.mkdir(dir, { recursive: true })
  const name = `${crypto.randomBytes(16).toString('hex')}.pdf`
  await fs.writeFile(path.join(dir, name), buffer)
  return name
}
// Only a name this code made itself is ever opened: 32 hex letters and ".pdf"
export const brochurePath = (projectId, name) => (/^[0-9a-f]{32}\.pdf$/.test(name || '') ? path.join(PRIVATE_ROOT, 'brochures', projectId, name) : null)
export const deleteBrochure = async (projectId) => {
  await fs.rm(path.join(PRIVATE_ROOT, 'brochures', projectId), { recursive: true, force: true })
}

// Ownership papers of a listing: a PDF or a photo of the paper, kept private like brochures.
// Returns the stored file name and its type, or null when the file is neither.
export const saveDocument = async (propertyId, buffer) => {
  const type = buffer.length >= 5 && buffer.subarray(0, 5).toString('latin1') === '%PDF-' ? 'pdf' : detectImageType(buffer)
  if (!type) return null
  const dir = path.join(PRIVATE_ROOT, 'documents', propertyId)
  await fs.mkdir(dir, { recursive: true })
  const name = `${crypto.randomBytes(16).toString('hex')}.${type}`
  await fs.writeFile(path.join(dir, name), buffer)
  return { name, type }
}
export const documentPath = (propertyId, name) => (/^[0-9a-f]{32}\.(pdf|jpg|png|webp)$/.test(name || '') ? path.join(PRIVATE_ROOT, 'documents', propertyId, name) : null)
export const deleteDocument = async (propertyId, name) => {
  const file = documentPath(propertyId, name)
  if (file) await fs.rm(file, { force: true })
}

/* Photos sent in a conversation: private, redrawn like every photo (no camera data), never watermarked */
export const saveChatPhoto = async (leadId, buffer) => {
  const processed = await processImage(buffer)
  if (!processed) return null
  const dir = path.join(PRIVATE_ROOT, 'chats', leadId)
  await fs.mkdir(dir, { recursive: true })
  const name = `${crypto.randomBytes(16).toString('hex')}.jpg`
  await fs.writeFile(path.join(dir, name), processed.large)
  return name
}
export const chatPhotoPath = (leadId, name) => (/^[0-9a-f]{32}\.jpg$/.test(name || '') ? path.join(PRIVATE_ROOT, 'chats', leadId, name) : null)

export const deletePropertyFolder = async (propertyId) => {
  await fs.rm(path.join(UPLOAD_ROOT, 'properties', propertyId), { recursive: true, force: true })
  await fs.rm(path.join(PRIVATE_ROOT, 'documents', propertyId), { recursive: true, force: true })
}
