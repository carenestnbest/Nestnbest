// Saves uploaded images on the server's disk under backend/uploads.
// To move to cloud storage later (S3, Cloudinary...), only this file changes.
import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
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

// Returns the public URL of the saved image, or null when the file is not a JPG, PNG or WebP image.
export const savePropertyImage = async (propertyId, buffer) => {
  const extension = detectImageType(buffer)
  if (!extension) return null
  const fileName = `${crypto.randomBytes(16).toString('hex')}.${extension}`
  const dir = path.join(UPLOAD_ROOT, 'properties', propertyId)
  await fs.mkdir(dir, { recursive: true })
  await fs.writeFile(path.join(dir, fileName), buffer)
  return `/uploads/properties/${propertyId}/${fileName}`
}

const toDiskPath = (url) => {
  const resolved = path.resolve(UPLOAD_ROOT, url.replace(/^\/uploads\//, ''))
  // Never touch anything outside the uploads folder
  return resolved.startsWith(UPLOAD_ROOT + path.sep) ? resolved : null
}

export const deleteFile = async (url) => {
  const diskPath = toDiskPath(url)
  if (diskPath) await fs.rm(diskPath, { force: true })
}

export const deletePropertyFolder = async (propertyId) => {
  await fs.rm(path.join(UPLOAD_ROOT, 'properties', propertyId), { recursive: true, force: true })
}
