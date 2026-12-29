// Integration tests for the blog. Uses TEST_DATABASE_URL.
import { test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import sharp from 'sharp'

process.env.NODE_ENV = 'test'
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/nestnbest_test'
process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-123'
process.env.UPLOAD_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'nnb-blog-'))

const { default: app } = await import('../src/app.js')
const { default: pool } = await import('../src/db/pool.js')
const { migrate } = await import('../src/db/migrate.js')

let server
let base
let counter = 0

const client = () => {
  let cookie = ''
  const call = async (method, path, body) => {
    const form = body instanceof FormData
    const res = await fetch(base + path, {
      method,
      headers: { ...(body && !form ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) },
      body: form ? body : body ? JSON.stringify(body) : undefined,
    })
    const setCookie = res.headers.get('set-cookie')
    if (setCookie) cookie = setCookie.split(';')[0]
    return { status: res.status, body: await res.json() }
  }
  return call
}
const signUp = async (role) => {
  counter += 1
  const api = client()
  const res = await api('POST', '/auth/register', {
    firstName: 'Test', lastName: 'Kumar', email: `blog${counter}@example.com`, countryCode: '+91',
    phone: `93${String(10000000 + counter)}`, password: 'correct-horse-9', role: 'owner',
  })
  assert.equal(res.status, 201)
  if (role !== 'owner') await pool.query('UPDATE users SET role = $1 WHERE id = $2', [role, res.body.user.id])
  return api
}
const article = (extra = {}) => ({
  title: '5 Things to Check Before You Buy a Flat in Noida!',
  excerpt: 'A short checklist for first-time buyers in Noida and Greater Noida.',
  category: 'Buying Guide',
  author: 'Nestnbest Team',
  body: '## Start with the papers\n\nAsk for the RERA number and the approved plan before you pay anything.\n\n- Check the title\n- Check the dues\n\nThen visit the site twice.',
  ...extra,
})
const photo = async () => {
  const buffer = await sharp({ create: { width: 800, height: 500, channels: 3, background: '#336699' } }).jpeg().toBuffer()
  const form = new FormData()
  form.append('image', new Blob([buffer], { type: 'image/jpeg' }), 'cover.jpg')
  return form
}

before(async () => {
  await migrate()
  server = app.listen(0)
  base = `http://127.0.0.1:${server.address().port}/api`
})
after(async () => {
  server.close()
  await pool.end()
  fs.rmSync(process.env.UPLOAD_DIR, { recursive: true, force: true })
})
beforeEach(async () => {
  await pool.query('TRUNCATE users, blog_posts CASCADE')
})

test('an article is a draft until it has a cover and is published', async () => {
  const admin = await signUp('admin')
  const visitor = client()

  const created = await admin('POST', '/admin/blog', article())
  assert.equal(created.status, 201)
  const { id, slug } = created.body.post
  assert.equal(slug, '5-things-to-check-before-you-buy-a-flat-in-noida')
  assert.equal(created.body.post.status, 'draft')

  assert.equal((await visitor('GET', '/blog')).body.posts.length, 0)
  assert.equal((await visitor('GET', `/blog/${slug}`)).status, 404)

  const early = await admin('POST', `/admin/blog/${id}/status`, { status: 'published' })
  assert.equal(early.status, 400)
  assert.equal(early.body.error.code, 'cover_required')

  const cover = await admin('POST', `/admin/blog/${id}/cover`, await photo())
  assert.equal(cover.status, 200)
  assert.match(cover.body.post.image, /^\/uploads\/blog\/.+\.jpg$/)
  assert.equal(fs.existsSync(path.join(process.env.UPLOAD_DIR, cover.body.post.image.replace('/uploads/', ''))), true)

  assert.equal((await admin('POST', `/admin/blog/${id}/status`, { status: 'published' })).status, 200)
  const list = await visitor('GET', '/blog')
  assert.equal(list.body.posts.length, 1)
  assert.equal(list.body.posts[0].body, undefined) // cards do not carry the whole text
  const page = await visitor('GET', `/blog/${slug}`)
  assert.equal(page.status, 200)
  assert.equal(page.body.post.body.startsWith('## Start with the papers'), true)
  assert.equal(page.body.post.readMinutes, 1)

  // Editing the title later keeps the address people may have shared
  const edited = await admin('PATCH', `/admin/blog/${id}`, article({ title: 'A completely different title' }))
  assert.equal(edited.body.post.slug, slug)

  assert.equal((await admin('POST', `/admin/blog/${id}/status`, { status: 'draft' })).status, 200)
  assert.equal((await visitor('GET', `/blog/${slug}`)).status, 404)
})

test('filters, featured article, related articles and unique addresses', async () => {
  const admin = await signUp('admin')
  const make = async (extra) => {
    const { body } = await admin('POST', '/admin/blog', article(extra))
    await admin('POST', `/admin/blog/${body.post.id}/cover`, await photo())
    await admin('POST', `/admin/blog/${body.post.id}/status`, { status: 'published' })
    return body.post
  }
  const a = await make({})
  const b = await make({}) // same title
  const c = await make({ title: 'Renting in Greater Noida', category: 'Renting', featured: true })
  assert.equal(b.slug, `${a.slug}-2`)

  const visitor = client()
  const all = await visitor('GET', '/blog')
  assert.equal(all.body.total, 3)
  assert.equal(all.body.featured.slug, c.slug)
  assert.deepEqual((await visitor('GET', '/blog?category=Renting')).body.posts.map((p) => p.slug), [c.slug])
  assert.deepEqual((await visitor('GET', '/blog?search=greater+noida+renting')).body.posts.length, 0)
  assert.equal((await visitor('GET', '/blog?search=Renting')).body.posts.length, 1)
  const page = await visitor('GET', `/blog/${a.slug}`)
  assert.deepEqual(page.body.related.map((p) => p.slug), [b.slug, c.slug])
})

test('only staff write articles; bad input and bad files are refused', async () => {
  const owner = await signUp('owner')
  const moderator = await signUp('moderator')
  const admin = await signUp('admin')

  assert.equal((await client()('POST', '/admin/blog', article())).status, 401)
  assert.equal((await owner('POST', '/admin/blog', article())).status, 403)
  assert.equal((await owner('GET', '/admin/blog')).status, 403)

  const short = await moderator('POST', '/admin/blog', article({ body: 'too short' }))
  assert.equal(short.status, 400)
  assert.equal((await moderator('POST', '/admin/blog', article({ category: 'Gossip' }))).status, 400)

  const created = await moderator('POST', '/admin/blog', article())
  assert.equal(created.status, 201)
  const { id } = created.body.post

  const fake = new FormData()
  fake.append('image', new Blob(['<script>alert(1)</script>'], { type: 'image/jpeg' }), 'cover.jpg')
  assert.equal((await moderator('POST', `/admin/blog/${id}/cover`, fake)).body.error.code, 'bad_image')

  assert.equal((await moderator('DELETE', `/admin/blog/${id}`)).status, 403)
  assert.equal((await admin('DELETE', `/admin/blog/${id}`)).status, 200)
  assert.equal((await admin('GET', `/admin/blog/${id}`)).status, 404)
})
