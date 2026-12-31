// Listing photos carry the site's name across the middle (F12.9)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'

process.env.NODE_ENV = 'test'
const { processImage } = await import('../src/services/storage.js')

const photo = (width, height) => sharp({ create: { width, height, channels: 3, background: '#3b6ea5' } }).jpeg().toBuffer()
// sharp measures the picture it was given, so a cut-out is saved first and measured on its own
const detailOf = async (cutOut) => Math.max(...(await sharp(cutOut).stats()).channels.map((c) => c.stdev))
// How much the middle of the photo, where the mark goes, varies. A plain photo has none; letters add some.
const middleDetail = async (buffer) => {
  const { width, height } = await sharp(buffer).metadata()
  const w = Math.round(width * 0.44)
  const h = Math.round(height * 0.16)
  return detailOf(await sharp(buffer).extract({ left: Math.round((width - w) / 2), top: Math.round((height - h) / 2), width: w, height: h }).png().toBuffer())
}
// The same for the top left corner, which must stay untouched
const farCornerDetail = async (buffer) => {
  return detailOf(await sharp(buffer).extract({ left: 0, top: 0, width: 300, height: 150 }).png().toBuffer())
}

test('the large copy of a listing photo gets the watermark; the small copy and other pictures do not', async () => {
  const original = await photo(1600, 1000)
  const plain = await processImage(original)
  const marked = await processImage(original, { watermark: true })

  assert.equal(marked.small.equals(plain.small), true)
  assert.equal(marked.large.equals(plain.large), false)
  // Same size as before, and only the middle changed
  const a = await sharp(plain.large).metadata()
  const b = await sharp(marked.large).metadata()
  assert.deepEqual([b.width, b.height], [a.width, a.height])
  assert.ok((await middleDetail(plain.large)) < 2)
  assert.ok((await middleDetail(marked.large)) > 15)
  assert.ok((await farCornerDetail(marked.large)) < 2)
})

test('a very small photo is left as it is, and a file that is not a photo is still refused', async () => {
  const small = await photo(320, 200)
  assert.equal((await processImage(small, { watermark: true })).large.equals((await processImage(small)).large), true)
  assert.equal(await processImage(Buffer.from('this is not a picture'), { watermark: true }), null)
})
