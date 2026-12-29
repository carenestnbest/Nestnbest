import React, { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Clock,
  User,
  Share2,
  CheckCircle2,
  Phone,
} from 'lucide-react'
import api from '../lib/api'
import { toView } from '../lib/blog'
import { setSeo } from '../lib/seo'

const NAVY = '#193C06'
const BLUE = '#1E88E5'

const CategoryBadge = ({ label }) => (
  <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold" style={{ backgroundColor: 'rgba(30,136,229,0.1)', color: BLUE }}>
    {label}
  </span>
)

const ChevronDivider = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
    <path d="M9 6l6 6-6 6" />
  </svg>
)

const RelatedCard = ({ post }) => (
  <Link
    to={`/blog/${post.slug}`}
    className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden hover:shadow-lg hover:-translate-y-1 transition-all duration-300 group flex flex-col"
  >
    <div className="relative h-40 overflow-hidden">
      <img src={post.thumb} alt="" loading="lazy" className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" />
      <div className="absolute top-3 left-3">
        <CategoryBadge label={post.category} />
      </div>
    </div>
    <div className="p-5 flex flex-col flex-1">
      <h3 className="font-bold text-base leading-snug mb-3 group-hover:text-[#1E88E5] transition-colors duration-200" style={{ color: NAVY }}>
        {post.title}
      </h3>
      <div className="flex items-center gap-3 text-xs text-slate-400 mt-auto pt-3 border-t border-slate-100">
        <span className="flex items-center gap-1">
          <Calendar size={12} />
          {post.date}
        </span>
        <span className="flex items-center gap-1">
          <Clock size={12} />
          {post.readTime}
        </span>
      </div>
    </div>
  </Link>
)

const BlogDetail = () => {
  const { slug } = useParams()
  // undefined while loading, null when there is no such article
  const [post, setPost] = useState(undefined)
  const [related, setRelated] = useState([])

  useEffect(() => {
    let live = true
    setPost(undefined)
    api.get(`/blog/${encodeURIComponent(slug)}`)
      .then((res) => {
        if (!live) return
        setPost(toView(res.post))
        setRelated(res.related.map(toView))
      })
      .catch(() => live && setPost(null))
    return () => { live = false }
  }, [slug])

  useEffect(() => {
    if (post) setSeo({ title: post.title, description: post.excerpt })
    else if (post === null) setSeo({ title: 'Article Not Found', noindex: true })
  }, [post])

  if (post === undefined) {
    return <div className="w-full min-h-screen bg-white pt-20"><div className="h-[320px] sm:h-[400px] bg-slate-100 animate-pulse" aria-label="Loading article" /></div>
  }

  if (!post) {
    return (
      <div className="w-full min-h-screen bg-slate-50 flex items-center justify-center pt-20">
        <div className="text-center">
          <h2 className="text-2xl font-bold text-slate-800 mb-4">Article Not Found</h2>
          <Link
            to="/blog"
            className="inline-block px-6 py-3 rounded-lg text-white font-semibold bg-[#193C06] hover:bg-[#0f2604] transition-colors"
          >
            Back to Blog
          </Link>
        </div>
      </div>
    )
  }

  const handleShare = () => {
    if (navigator.share) {
      navigator.share({ title: post.title, url: window.location.href }).catch(() => {})
    } else if (navigator.clipboard) {
      navigator.clipboard.writeText(window.location.href)
    }
  }

  return (
    <div className="w-full bg-white pt-20">
      {/* ---- Hero ---- */}
      <div className="relative w-full h-[320px] sm:h-[400px] overflow-hidden">
        <img src={post.image} alt={post.title} className="absolute inset-0 w-full h-full object-cover" />
        <div className="absolute inset-0" style={{ background: `linear-gradient(120deg, rgba(25,60,6,0.92), rgba(25,60,6,0.55))` }} />

        <div className="relative z-10 h-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col justify-center">
          <div className="flex items-center gap-2 text-sm text-white/70 mb-4">
            <Link to="/" className="hover:text-white transition-colors duration-150">Home</Link>
            <ChevronDivider />
            <Link to="/blog" className="hover:text-white transition-colors duration-150">Blog</Link>
            <ChevronDivider />
            <span className="text-white font-medium">{post.category}</span>
          </div>
          <h1 className="text-2xl sm:text-4xl font-bold text-white max-w-3xl leading-tight">{post.title}</h1>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-white/85 mt-5">
            <span className="flex items-center gap-1.5">
              <User size={14} />
              {post.author}
            </span>
            <span className="flex items-center gap-1.5">
              <Calendar size={14} />
              {post.date}
            </span>
            <span className="flex items-center gap-1.5">
              <Clock size={14} />
              {post.readTime}
            </span>
          </div>
        </div>
      </div>

      {/* ---- Article + sidebar ---- */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Article body */}
          <article className="lg:col-span-2">
            <div className="flex items-center justify-between gap-4 mb-6">
              <Link to="/blog" className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-[#1E88E5] transition-colors duration-200">
                <ArrowLeft size={15} />
                All articles
              </Link>
              <button
                type="button"
                onClick={handleShare}
                className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors duration-200"
              >
                <Share2 size={14} />
                Share
              </button>
            </div>

            <p className="text-lg text-slate-600 leading-relaxed pb-6 mb-8 border-b border-slate-100">{post.excerpt}</p>

            <div className="space-y-8">
              {post.content.map((section, i) => (
                <section key={i}>
                  {section.heading && <h2 className="text-xl sm:text-2xl font-bold mb-4" style={{ color: NAVY }}>{section.heading}</h2>}
                  <div className="space-y-4">
                    {section.blocks.map((block, n) => (block.type === 'paragraph' ? (
                      <p key={n} className="text-slate-600 leading-relaxed">{block.text}</p>
                    ) : (
                      <ul key={n} className="space-y-3">
                        {block.points.map((point, k) => (
                          <li key={k} className="flex items-start gap-3 px-4 py-3 rounded-xl bg-slate-50 border border-slate-100">
                            <CheckCircle2 size={17} className="flex-shrink-0 mt-0.5" style={{ color: BLUE }} />
                            <span className="text-sm text-slate-700 leading-relaxed">{point}</span>
                          </li>
                        ))}
                      </ul>
                    )))}
                  </div>
                </section>
              ))}
            </div>

            {/* Author */}
            <div className="flex items-center gap-4 mt-10 p-5 rounded-2xl bg-slate-50 border border-slate-100">
              <span className="w-12 h-12 rounded-full flex items-center justify-center flex-shrink-0" style={{ backgroundColor: 'rgba(25,60,6,0.08)' }}>
                <User size={20} style={{ color: NAVY }} />
              </span>
              <div>
                <p className="text-xs text-slate-400">Written by</p>
                <p className="font-bold text-base" style={{ color: NAVY }}>{post.author}</p>
                <p className="text-sm text-slate-500">Nestnbest research &amp; editorial team</p>
              </div>
            </div>
          </article>

          {/* Sidebar */}
          <aside className="lg:col-span-1">
            <div className="sticky top-24 space-y-6">
              <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6">
                <h3 className="font-bold text-base mb-4" style={{ color: NAVY }}>In this article</h3>
                <ol className="space-y-3">
                  {post.content.filter((section) => section.heading).map((section, i) => (
                    <li key={i} className="flex items-start gap-3 text-sm text-slate-600">
                      <span className="w-6 h-6 rounded-lg flex items-center justify-center flex-shrink-0 text-[11px] font-bold" style={{ backgroundColor: 'rgba(30,136,229,0.1)', color: BLUE }}>
                        {i + 1}
                      </span>
                      {section.heading}
                    </li>
                  ))}
                </ol>
              </div>

              <div className="rounded-2xl p-6" style={{ background: `linear-gradient(120deg, ${NAVY}, #2E5C10)` }}>
                <span className="w-11 h-11 rounded-xl flex items-center justify-center mb-4 bg-white/10">
                  <Phone size={20} className="text-white" />
                </span>
                <h3 className="text-white font-bold text-base mb-2">Need expert advice?</h3>
                <p className="text-white/80 text-sm leading-relaxed mb-5">
                  Talk to a Nestnbest property expert about buying, renting or investing.
                </p>
                <Link
                  to="/contact"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-white text-sm font-semibold transition-transform duration-200 hover:-translate-y-0.5"
                  style={{ color: NAVY }}
                >
                  Contact Us
                  <ArrowRight size={14} />
                </Link>
              </div>
            </div>
          </aside>
        </div>
      </div>

      {/* ---- Related articles ---- */}
      {related.length > 0 && (
        <div className="bg-slate-50 border-t border-slate-100">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
            <span className="text-xs font-bold tracking-wider uppercase" style={{ color: BLUE }}>Keep reading</span>
            <h2 className="text-xl sm:text-2xl font-bold mt-1 mb-6" style={{ color: NAVY }}>Related articles</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {related.map((p) => (
                <RelatedCard key={p.slug} post={p} />
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default BlogDetail
