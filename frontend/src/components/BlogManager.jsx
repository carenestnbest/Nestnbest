import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Plus, Pencil, Trash2, ExternalLink, ArrowLeft, ImagePlus, Star } from 'lucide-react'
import api, { fileUrl } from '../lib/api'
import { BLOG_CATEGORIES } from '../lib/blog'

const NAVY = '#193C06'
const BLUE = '#1E88E5'
const EMPTY = { title: '', excerpt: '', category: BLOG_CATEGORIES[0], author: 'Nestnbest Team', body: '', featured: false }
const inputClass = 'w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-800 focus:outline-none focus:border-[#1E88E5]'

const when = (iso) => (iso ? new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '')

const Field = ({ label, hint, error, children }) => (
  <label className="block">
    <span className="block text-sm font-semibold text-slate-700 mb-1.5">{label}</span>
    {children}
    {hint && !error && <span className="block text-xs text-slate-500 mt-1">{hint}</span>}
    {error && <span className="block text-xs text-red-600 mt-1">{error}</span>}
  </label>
)

// The form for one article. `post` is null for a new one.
const Editor = ({ post: initial, canDelete, onClose }) => {
  const [post, setPost] = useState(initial)
  const [form, setForm] = useState(initial ? { title: initial.title, excerpt: initial.excerpt, category: initial.category, author: initial.author, body: initial.body, featured: initial.featured } : EMPTY)
  const [errors, setErrors] = useState({})
  const [note, setNote] = useState(null) // { ok, text }
  const [busy, setBusy] = useState(false)
  const fileRef = useRef(null)
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }))

  const run = async (work, done) => {
    setBusy(true)
    setNote(null)
    setErrors({})
    try {
      await work()
      if (done) setNote({ ok: true, text: done })
    } catch (err) {
      // The API lists the problems as [{ field, message }]
      setErrors(Object.fromEntries((err.fields || []).map((f) => [f.field, f.message])))
      setNote({ ok: false, text: err.message })
    } finally {
      setBusy(false)
    }
  }

  // Saves the text; returns the saved article
  const saveText = async () => {
    const res = post ? await api.patch(`/admin/blog/${post.id}`, form) : await api.post('/admin/blog', form)
    setPost(res.post)
    return res.post
  }
  const save = () => run(saveText, 'Saved.')
  const publish = () => run(async () => {
    const saved = await saveText()
    const res = await api.post(`/admin/blog/${saved.id}/status`, { status: 'published' })
    setPost(res.post)
  }, 'Published. Visitors can read it now.')
  const unpublish = () => run(async () => {
    const res = await api.post(`/admin/blog/${post.id}/status`, { status: 'draft' })
    setPost(res.post)
  }, 'Moved back to drafts. Visitors can no longer see it.')
  const addCover = (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    run(async () => {
      // The article must exist before a photo can be attached to it
      const saved = post || await saveText()
      const data = new FormData()
      data.append('image', file)
      const res = await api.post(`/admin/blog/${saved.id}/cover`, data)
      setPost(res.post)
    }, 'Cover photo added.')
  }
  const remove = () => {
    if (!window.confirm('Delete this article for good? This cannot be undone.')) return
    run(async () => {
      await api.delete(`/admin/blog/${post.id}`)
      onClose()
    })
  }

  const published = post?.status === 'published'
  return (
    <div>
      <button onClick={onClose} className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-slate-900 mb-4">
        <ArrowLeft size={16} /> All articles
      </button>
      <div className="flex flex-wrap items-center gap-3 mb-6">
        <h1 className="text-2xl sm:text-3xl font-bold" style={{ color: NAVY }}>{post ? 'Edit article' : 'New article'}</h1>
        {post && (
          <span className={`px-3 py-1 rounded-full text-xs font-semibold ${published ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
            {published ? 'Published' : 'Draft'}
          </span>
        )}
        {published && (
          <a href={`/blog/${post.slug}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-sm font-semibold hover:underline" style={{ color: BLUE }}>
            Open the article <ExternalLink size={14} />
          </a>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-100 shadow-sm p-5 sm:p-6 space-y-5">
          <Field label="Title" error={errors.title}>
            <input className={inputClass} value={form.title} onChange={set('title')} maxLength={150} placeholder="5 things to check before you buy a flat in Noida" />
          </Field>
          <Field label="Short summary" hint="One or two sentences shown under the title and on Google." error={errors.excerpt}>
            <textarea className={inputClass} rows={2} value={form.excerpt} onChange={set('excerpt')} maxLength={300} />
          </Field>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Category" error={errors.category}>
              <select className={inputClass} value={form.category} onChange={set('category')}>
                {BLOG_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
              </select>
            </Field>
            <Field label="Author" error={errors.author}>
              <input className={inputClass} value={form.author} onChange={set('author')} maxLength={80} />
            </Field>
          </div>
          <Field label="Article" error={errors.body}>
            <textarea className={`${inputClass} font-mono leading-relaxed`} rows={18} value={form.body} onChange={set('body')} placeholder={'## Start with the papers\n\nAsk for the RERA number before you pay anything.\n\n- Check the title\n- Check the dues'} />
          </Field>
          <div className="rounded-xl bg-slate-50 border border-slate-100 px-4 py-3 text-xs text-slate-600 leading-relaxed">
            <b>How to write:</b> leave an empty line between paragraphs. Start a line with <code className="font-mono">## </code> to make it a heading,
            and with <code className="font-mono">- </code> to make it a bullet point.
          </div>
        </div>

        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
            <p className="text-sm font-semibold text-slate-700 mb-3">Cover photo</p>
            {post?.image ? (
              <img src={fileUrl(post.thumb || post.image)} alt="Cover" className="w-full h-40 object-cover rounded-xl mb-3" />
            ) : (
              <div className="w-full h-40 rounded-xl bg-slate-100 flex items-center justify-center text-xs text-slate-500 mb-3">No photo yet. One is needed to publish.</div>
            )}
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={addCover} />
            <button type="button" disabled={busy} onClick={() => fileRef.current.click()} className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60">
              <ImagePlus size={16} /> {post?.image ? 'Change photo' : 'Add photo'}
            </button>
            <p className="text-xs text-slate-500 mt-2">Use a photo your company owns or has permission to use.</p>
          </div>

          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 space-y-3">
            <label className="flex items-start gap-3 text-sm text-slate-700 cursor-pointer">
              <input type="checkbox" checked={form.featured} onChange={set('featured')} className="mt-1" />
              <span><b>Featured</b><br /><span className="text-xs text-slate-500">Shown large at the top of the Blog page.</span></span>
            </label>
            {note && (
              <p role="status" className={`px-3 py-2.5 rounded-lg text-sm font-medium border ${note.ok ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-red-50 border-red-200 text-red-700'}`}>{note.text}</p>
            )}
            <button type="button" disabled={busy} onClick={save} className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60">
              {published ? 'Save changes' : 'Save draft'}
            </button>
            {published ? (
              <button type="button" disabled={busy} onClick={unpublish} className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60">
                Unpublish
              </button>
            ) : (
              <button type="button" disabled={busy} onClick={publish} className="w-full px-4 py-2.5 rounded-xl text-white text-sm font-semibold hover:shadow-lg disabled:opacity-60" style={{ backgroundColor: NAVY }}>
                Publish
              </button>
            )}
            {post && canDelete && (
              <button type="button" disabled={busy} onClick={remove} className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-60">
                <Trash2 size={15} /> Delete article
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

// Admin panel → Blog: the list of articles and the editor.
const BlogManager = ({ canDelete }) => {
  const [posts, setPosts] = useState(null)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(undefined) // undefined: list, null: new article, object: that article

  const load = useCallback(() => {
    api.get('/admin/blog').then((res) => setPosts(res.posts)).catch((err) => setError(err.message))
  }, [])
  useEffect(() => { load() }, [load])

  const open = async (id) => {
    try {
      setEditing((await api.get(`/admin/blog/${id}`)).post)
      window.scrollTo(0, 0)
    } catch (err) {
      setError(err.message)
    }
  }

  if (editing !== undefined) {
    return <Editor key={editing?.id || 'new'} post={editing} canDelete={canDelete} onClose={() => { setEditing(undefined); load() }} />
  }

  return (
    <>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold" style={{ color: NAVY }}>Blog</h1>
          <p className="text-slate-500 mt-1">Write articles and publish them on the Blog page</p>
        </div>
        <button onClick={() => setEditing(null)} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-white text-sm font-semibold hover:shadow-lg" style={{ backgroundColor: NAVY }}>
          <Plus size={16} /> New article
        </button>
      </div>

      {error && <p className="mb-4 px-4 py-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">{error}</p>}

      {!posts ? (
        <div className="h-40 rounded-2xl bg-slate-100 animate-pulse" />
      ) : posts.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-10 text-center">
          <h3 className="text-xl font-semibold text-slate-600 mb-2">No articles yet</h3>
          <p className="text-slate-400">Until you publish one, the Blog page tells visitors that articles are coming soon.</p>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm divide-y divide-slate-100">
          {posts.map((p) => (
            <div key={p.id} className="flex items-center gap-4 p-4">
              {p.thumb ? (
                <img src={fileUrl(p.thumb)} alt="" className="w-20 h-14 object-cover rounded-lg flex-shrink-0" />
              ) : (
                <div className="w-20 h-14 rounded-lg bg-slate-100 flex-shrink-0" />
              )}
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-slate-800 truncate flex items-center gap-1.5">
                  {p.featured && <Star size={14} className="flex-shrink-0 text-amber-500" aria-label="Featured" />}
                  <span className="truncate">{p.title}</span>
                </p>
                <p className="text-xs text-slate-500 mt-0.5">
                  {p.category} · {p.author} · {p.status === 'published' ? `Published ${when(p.publishedAt)}` : `Last saved ${when(p.updatedAt)}`}
                </p>
              </div>
              <span className={`hidden sm:inline px-3 py-1 rounded-full text-xs font-semibold ${p.status === 'published' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                {p.status === 'published' ? 'Published' : 'Draft'}
              </span>
              <button onClick={() => open(p.id)} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                <Pencil size={14} /> Edit
              </button>
            </div>
          ))}
        </div>
      )}
    </>
  )
}

export default BlogManager
