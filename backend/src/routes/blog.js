// Blog articles — SRS module M10.
// Visitors read published articles; admins and moderators write them in the admin panel.
import { Router } from 'express'
import multer from 'multer'
import { z } from 'zod'
import config from '../config.js'
import { query } from '../db/pool.js'
import { ApiError } from '../middleware/errors.js'
import { requireAuth, requireRole } from '../middleware/auth.js'
import { saveBlogImage, deleteBlogFolder } from '../services/storage.js'

export const BLOG_CATEGORIES = ['Buying Guide', 'Renting', 'Market Trends', 'Legal & Finance', 'Investment', 'Lifestyle']
const PAGE_SIZE = 12

const readMinutes = (body) => Math.max(1, Math.round(body.trim().split(/\s+/).length / 200))

// What a card on the blog page shows
const toCard = (row) => ({
  id: row.id,
  slug: row.slug,
  title: row.title,
  excerpt: row.excerpt,
  category: row.category,
  author: row.author_name,
  image: row.cover_url,
  thumb: row.cover_thumb_url,
  featured: row.featured,
  status: row.status,
  publishedAt: row.published_at,
  updatedAt: row.updated_at,
  readMinutes: readMinutes(row.body),
})
const toPost = (row) => ({ ...toCard(row), body: row.body })

// "5 Things to Check Before You Buy!" -> "5-things-to-check-before-you-buy"
const slugify = (title) =>
  title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80).replace(/-+$/, '') || 'article'

// Adds -2, -3... when another article already has the address
const freeSlug = async (title, exceptId = null) => {
  const base = slugify(title)
  for (let n = 1; n < 200; n += 1) {
    const slug = n === 1 ? base : `${base}-${n}`
    const taken = await query('SELECT 1 FROM blog_posts WHERE slug = $1 AND id IS DISTINCT FROM $2', [slug, exceptId])
    if (!taken.rows[0]) return slug
  }
  throw new ApiError(400, 'Please choose a different title.', 'slug_taken')
}

// ---------------------------------------------------------------------------
// Public
// ---------------------------------------------------------------------------
const router = Router()

// GET /api/blog?category=&search=&page= — published articles, newest first
router.get('/', async (req, res) => {
  const { category, search, page } = z
    .object({
      category: z.string().trim().max(40).default(''),
      search: z.string().trim().max(100).default(''),
      page: z.coerce.number().int().min(1).max(1000).default(1),
    })
    .parse(req.query)

  const where = ["status = 'published'"]
  const params = []
  if (category && category !== 'All') {
    params.push(category)
    where.push(`category = $${params.length}`)
  }
  if (search) {
    params.push(`%${search.replace(/[\\%_]/g, '\\$&')}%`)
    where.push(`(title ILIKE $${params.length} OR excerpt ILIKE $${params.length})`)
  }
  const whereSql = where.join(' AND ')
  const total = await query(`SELECT count(*)::int AS count FROM blog_posts WHERE ${whereSql}`, params)
  const { rows } = await query(
    `SELECT * FROM blog_posts WHERE ${whereSql} ORDER BY published_at DESC, id LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`,
    params,
  )
  // The article shown large at the top: the newest one marked "featured"
  const featured = await query("SELECT * FROM blog_posts WHERE status = 'published' AND featured ORDER BY published_at DESC LIMIT 1")
  res.json({
    posts: rows.map(toCard),
    featured: featured.rows[0] ? toCard(featured.rows[0]) : null,
    categories: BLOG_CATEGORIES,
    total: total.rows[0].count,
    page,
    pageSize: PAGE_SIZE,
  })
})

// GET /api/blog/:slug — one published article and three more to read
router.get('/:slug', async (req, res) => {
  const { rows } = await query("SELECT * FROM blog_posts WHERE slug = $1 AND status = 'published'", [String(req.params.slug).slice(0, 120)])
  const post = rows[0]
  if (!post) throw new ApiError(404, 'Article not found.', 'not_found')
  const related = await query(
    `SELECT * FROM blog_posts WHERE status = 'published' AND id <> $1
     ORDER BY (category = $2) DESC, published_at DESC LIMIT 3`,
    [post.id, post.category],
  )
  res.json({ post: toPost(post), related: related.rows.map(toCard) })
})

export default router

// ---------------------------------------------------------------------------
// Admin panel: /api/admin/blog
// ---------------------------------------------------------------------------
export const adminBlogRouter = Router()
adminBlogRouter.use(requireAuth, requireRole('admin', 'moderator'))

const postSchema = z.object({
  title: z.string().trim().min(5, 'Please enter a title of at least 5 characters').max(150, 'Please keep the title under 150 characters'),
  excerpt: z.string().trim().min(20, 'Please write a short summary of at least 20 characters').max(300, 'Please keep the summary under 300 characters'),
  category: z.enum(BLOG_CATEGORIES, { message: 'Please choose a category' }),
  author: z.string().trim().min(2, 'Please enter the author name').max(80),
  body: z.string().trim().min(100, 'The article is too short. Please write at least 100 characters.').max(50_000, 'The article is too long.'),
  featured: z.boolean().default(false),
})

const findPost = async (id) => {
  if (!z.uuid().safeParse(id).success) throw new ApiError(404, 'Article not found.', 'not_found')
  const { rows } = await query('SELECT * FROM blog_posts WHERE id = $1', [id])
  if (!rows[0]) throw new ApiError(404, 'Article not found.', 'not_found')
  return rows[0]
}

// GET /api/admin/blog — every article, drafts included
adminBlogRouter.get('/', async (req, res) => {
  const { rows } = await query('SELECT * FROM blog_posts ORDER BY updated_at DESC LIMIT 500')
  res.json({ posts: rows.map(toCard), categories: BLOG_CATEGORIES })
})

// GET /api/admin/blog/:id — one article with its text, for the editor
adminBlogRouter.get('/:id', async (req, res) => {
  res.json({ post: toPost(await findPost(req.params.id)) })
})

// POST /api/admin/blog — a new draft
adminBlogRouter.post('/', async (req, res) => {
  const data = postSchema.parse(req.body)
  const slug = await freeSlug(data.title)
  const { rows } = await query(
    `INSERT INTO blog_posts (slug, title, excerpt, category, author_name, body, featured, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
    [slug, data.title, data.excerpt, data.category, data.author, data.body, data.featured, req.user.id],
  )
  res.status(201).json({ post: toPost(rows[0]) })
})

// PATCH /api/admin/blog/:id — save changes. The address stays the same once the article has been published.
adminBlogRouter.patch('/:id', async (req, res) => {
  const before = await findPost(req.params.id)
  const data = postSchema.parse(req.body)
  const slug = before.published_at ? before.slug : await freeSlug(data.title, before.id)
  const { rows } = await query(
    `UPDATE blog_posts SET slug = $1, title = $2, excerpt = $3, category = $4, author_name = $5, body = $6, featured = $7, updated_at = now()
     WHERE id = $8 RETURNING *`,
    [slug, data.title, data.excerpt, data.category, data.author, data.body, data.featured, before.id],
  )
  res.json({ post: toPost(rows[0]) })
})

// Publishing, unpublishing and deleting are written to the admin activity log
const logBlog = (req, action, post) =>
  query("INSERT INTO admin_actions (admin_id, action, target_type, target_id, note) VALUES ($1, $2, 'blog', $3, $4)", [req.user.id, action, post.id, post.title])

// POST /api/admin/blog/:id/status  { status: 'published' | 'draft' }
adminBlogRouter.post('/:id/status', async (req, res) => {
  const before = await findPost(req.params.id)
  const { status } = z.object({ status: z.enum(['published', 'draft']) }).parse(req.body)
  if (status === 'published' && !before.cover_url) {
    throw new ApiError(400, 'Please add a cover photo before publishing.', 'cover_required')
  }
  const { rows } = await query(
    `UPDATE blog_posts SET status = $1, published_at = CASE WHEN $1 = 'published' THEN coalesce(published_at, now()) ELSE published_at END,
            updated_at = now() WHERE id = $2 RETURNING *`,
    [status, before.id],
  )
  if (status !== before.status) await logBlog(req, status === 'published' ? 'blog.publish' : 'blog.unpublish', before)
  res.json({ post: toPost(rows[0]) })
})

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: config.maxImageSizeMb * 1024 * 1024, files: 1 } })
const uploadCover = (req, res, next) => {
  upload.single('image')(req, res, (err) => {
    if (!err) return next()
    if (err.code === 'LIMIT_FILE_SIZE') return next(new ApiError(400, `The photo must be ${config.maxImageSizeMb} MB or smaller.`, 'file_too_large'))
    next(new ApiError(400, 'The upload could not be read. Please try again.', 'upload_failed'))
  })
}

// POST /api/admin/blog/:id/cover — multipart form: image (one file). Replaces the old cover.
adminBlogRouter.post('/:id/cover', uploadCover, async (req, res) => {
  const before = await findPost(req.params.id)
  if (!req.file) throw new ApiError(400, 'Please choose a photo.', 'no_files')
  await deleteBlogFolder(before.id)
  const saved = await saveBlogImage(before.id, req.file.buffer)
  if (!saved) {
    await query('UPDATE blog_posts SET cover_url = NULL, cover_thumb_url = NULL WHERE id = $1', [before.id])
    throw new ApiError(400, 'That file is not a JPG, PNG or WebP photo.', 'bad_image')
  }
  const { rows } = await query(
    'UPDATE blog_posts SET cover_url = $1, cover_thumb_url = $2, updated_at = now() WHERE id = $3 RETURNING *',
    [saved.url, saved.thumbUrl, before.id],
  )
  res.json({ post: toPost(rows[0]) })
})

// DELETE /api/admin/blog/:id — admins only
adminBlogRouter.delete('/:id', requireRole('admin'), async (req, res) => {
  const before = await findPost(req.params.id)
  await query('DELETE FROM blog_posts WHERE id = $1', [before.id])
  await deleteBlogFolder(before.id)
  await logBlog(req, 'blog.delete', before)
  res.json({ ok: true })
})
