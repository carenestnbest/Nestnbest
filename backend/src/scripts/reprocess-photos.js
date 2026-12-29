// Cleans photos that were uploaded before photos were processed: removes the hidden camera data
// (GPS position and so on), shrinks large ones and makes the small copy used on cards.
//
//   npm run reprocess-photos
//
// Safe to run more than once: photos already done are skipped.
import fs from 'node:fs/promises'
import pool, { query } from '../db/pool.js'
import { deleteFile, processImage, toDiskPath } from '../services/storage.js'

const run = async () => {
  const { rows } = await query('SELECT id, url FROM property_images WHERE thumb_url IS NULL ORDER BY created_at')
  if (rows.length === 0) {
    console.log('All photos are already processed.')
    return 0
  }
  let done = 0
  let skipped = 0
  for (const row of rows) {
    const diskPath = toDiskPath(row.url)
    const original = diskPath ? await fs.readFile(diskPath).catch(() => null) : null
    const image = original ? await processImage(original) : null
    if (!image) {
      skipped += 1
      console.log(`Skipped (file missing or not a photo): ${row.url}`)
      continue
    }
    const base = row.url.replace(/\.[a-z]+$/i, '')
    const url = `${base}.jpg`
    const thumbUrl = `${base}-s.jpg`
    await fs.writeFile(toDiskPath(thumbUrl), image.small)
    await fs.writeFile(toDiskPath(url), image.large)
    await query('UPDATE property_images SET url = $1, thumb_url = $2 WHERE id = $3', [url, thumbUrl, row.id])
    if (url !== row.url) await deleteFile(row.url) // the old .png or .webp file
    done += 1
  }
  console.log(`Processed ${done} photo(s).${skipped ? ` Skipped ${skipped}.` : ''}`)
  return 0
}

run()
  .then((code) => pool.end().then(() => process.exit(code)))
  .catch((err) => {
    console.error(err.message)
    process.exit(1)
  })
