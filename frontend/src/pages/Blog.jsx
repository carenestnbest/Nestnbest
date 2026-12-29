import React, { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import api from '../lib/api'
import { BLOG_CATEGORIES, toView } from '../lib/blog'

const CATEGORIES = ['All', ...BLOG_CATEGORIES]
import {
  ArrowRight,
  Search,
  Calendar,
  Clock,
  User,
  ArrowUpRight,
  Mail,
  Send,
} from 'lucide-react'

const NAVY = '#193C06'
const BLUE = '#1E88E5'

const CategoryPill = ({ label, active, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className="flex-shrink-0 px-4 py-2.5 rounded-lg text-sm font-semibold border transition-all duration-200"
    style={{
      color: active ? '#fff' : NAVY,
      backgroundColor: active ? BLUE : '#fff',
      borderColor: active ? BLUE : '#E2E8F0',
    }}
  >
    {label}
  </button>
)

const CategoryBadge = ({ label }) => (
  <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold" style={{ backgroundColor: 'rgba(30,136,229,0.1)', color: BLUE }}>
    {label}
  </span>
)

const BlogCard = ({ post }) => (
  <Link to={`/blog/${post.slug}`} className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden hover:shadow-lg hover:-translate-y-1 transition-all duration-300 group flex flex-col">
    <div className="relative h-48 overflow-hidden">
      <img
        src={post.thumb}
        alt=""
        loading="lazy"
        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
      />
      <div className="absolute top-3 left-3">
        <CategoryBadge label={post.category} />
      </div>
    </div>
    <div className="p-5 flex flex-col flex-1">
      <h3 className="font-bold text-base leading-snug mb-2 group-hover:text-[#1E88E5] transition-colors duration-200" style={{ color: NAVY }}>
        {post.title}
      </h3>
      <p className="text-slate-500 text-sm leading-relaxed mb-4 flex-1">{post.excerpt}</p>

      <div className="flex items-center justify-between pt-3 border-t border-slate-100">
        <div className="flex items-center gap-1.5 text-xs text-slate-400">
          <User size={13} />
          {post.author}
        </div>
        <div className="flex items-center gap-3 text-xs text-slate-400">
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
    </div>
  </Link>
)

const ChevronDivider = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
    <path d="M9 6l6 6-6 6" />
  </svg>
)

const Blog = () => {
  const [activeCategory, setActiveCategory] = useState('All')
  const [query, setQuery] = useState('')

  const [data, setData] = useState(null) // null while the first answer is on its way
  const [posts, setPosts] = useState([])
  const [page, setPage] = useState(1)
  const [failed, setFailed] = useState(false)

  // Ask again shortly after the category or the search words change
  useEffect(() => {
    let live = true
    const timer = setTimeout(() => {
      const params = new URLSearchParams({ page: '1' })
      if (activeCategory !== 'All') params.set('category', activeCategory)
      if (query.trim()) params.set('search', query.trim())
      api.get(`/blog?${params}`)
        .then((res) => {
          if (!live) return
          setData(res)
          setPosts(res.posts.map(toView))
          setPage(1)
          setFailed(false)
        })
        .catch(() => live && setFailed(true))
    }, query ? 300 : 0)
    return () => { live = false; clearTimeout(timer) }
  }, [activeCategory, query])

  const loadMore = async () => {
    const params = new URLSearchParams({ page: String(page + 1) })
    if (activeCategory !== 'All') params.set('category', activeCategory)
    if (query.trim()) params.set('search', query.trim())
    const res = await api.get(`/blog?${params}`)
    setPosts((old) => [...old, ...res.posts.map(toView)])
    setPage(page + 1)
  }

  const filtering = activeCategory !== 'All' || query.trim() !== ''
  const FEATURED_POST = data?.featured ? toView(data.featured) : null
  // The featured article is already shown large at the top
  const filteredPosts = filtering || !FEATURED_POST ? posts : posts.filter((p) => p.slug !== FEATURED_POST.slug)
  const empty = data && !filtering && data.total === 0

  return (
    <div className="w-full bg-white pt-20">
      {/* ---- Hero ---- */}
      <div className="relative w-full h-[300px] sm:h-[360px] overflow-hidden">
        <img
          src="https://images.unsplash.com/photo-1497366811353-6870744d04b2?w=1600&h=700&fit=crop"
          alt="Nestnbest blog"
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div className="absolute inset-0" style={{ background: `linear-gradient(120deg, rgba(25,60,6,0.92), rgba(25,60,6,0.55))` }} />

        <div className="relative z-10 h-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col justify-center">
          <div className="flex items-center gap-2 text-sm text-white/70 mb-4">
            <span>Home</span>
            <ChevronDivider />
            <span className="text-white font-medium">Blog</span>
          </div>
          <h1 className="text-3xl sm:text-5xl font-bold text-white max-w-xl leading-tight">
            Insights for smarter property decisions.
          </h1>
          <p className="text-white/85 text-base sm:text-lg mt-4 max-w-xl leading-relaxed">
            Market trends, buying guides, legal know-how, and lifestyle ideas — straight from our research and real estate experts.
          </p>
        </div>
      </div>

      {/* ---- Featured post — overlaps hero edge ---- */}
      <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {FEATURED_POST && (
        <Link to={`/blog/${FEATURED_POST.slug}`} className="block bg-white rounded-2xl shadow-xl border border-slate-100 -translate-y-10 overflow-hidden group">
          <div className="grid grid-cols-1 lg:grid-cols-2">
            <div className="relative h-64 lg:h-full overflow-hidden">
              <img
                src={FEATURED_POST.image}
                alt={FEATURED_POST.title}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
              />
              <div className="absolute top-4 left-4">
                <span className="px-3 py-1 rounded-full text-xs font-bold text-white" style={{ backgroundColor: BLUE }}>
                  Featured
                </span>
              </div>
            </div>
            <div className="p-6 sm:p-10 flex flex-col justify-center">
              <CategoryBadge label={FEATURED_POST.category} />
              <h2 className="text-2xl sm:text-3xl font-bold mt-4 mb-3 leading-snug group-hover:text-[#1E88E5] transition-colors duration-200" style={{ color: NAVY }}>
                {FEATURED_POST.title}
              </h2>
              <p className="text-slate-500 leading-relaxed mb-6">{FEATURED_POST.excerpt}</p>

              <div className="flex items-center gap-4 text-sm text-slate-400 mb-6">
                <span className="flex items-center gap-1.5">
                  <User size={14} />
                  {FEATURED_POST.author}
                </span>
                <span className="flex items-center gap-1.5">
                  <Calendar size={14} />
                  {FEATURED_POST.date}
                </span>
                <span className="flex items-center gap-1.5">
                  <Clock size={14} />
                  {FEATURED_POST.readTime}
                </span>
              </div>

              <span className="inline-flex items-center gap-2 font-semibold text-sm w-fit" style={{ color: BLUE }}>
                Read Full Article
                <ArrowRight size={16} className="group-hover:translate-x-1 transition-transform duration-200" />
              </span>
            </div>
          </div>
        </Link>
        )}
      </div>

      {/* ---- Search + category filters ---- */}
      <div className={`max-w-8xl mx-auto px-4 sm:px-6 lg:px-8 pb-4 ${FEATURED_POST ? 'mt-4' : 'mt-10'}`}>
        <div className="flex flex-col sm:flex-row gap-3 mb-8">
          <div className="flex items-center gap-2.5 flex-1 bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 focus-within:border-[#1E88E5] transition-colors duration-200">
            <Search size={17} className="text-slate-400 flex-shrink-0" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search articles..."
              className="flex-1 min-w-0 bg-transparent text-sm text-slate-700 placeholder-slate-400 focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-2 overflow-x-auto scrollbar-hide">
            {CATEGORIES.map((cat) => (
              <CategoryPill key={cat} label={cat} active={activeCategory === cat} onClick={() => setActiveCategory(cat)} />
            ))}
          </div>
        </div>

        {/* ---- Article grid ---- */}
        {failed ? (
          <div className="text-center py-16 text-slate-500 text-sm">The articles could not be loaded. Please refresh the page.</div>
        ) : !data ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 pb-8" aria-label="Loading articles">
            {[1, 2, 3].map((n) => <div key={n} className="h-80 rounded-2xl bg-slate-100 animate-pulse" />)}
          </div>
        ) : empty ? (
          <div className="text-center py-16">
            <h2 className="text-xl font-bold mb-2" style={{ color: NAVY }}>Articles are coming soon</h2>
            <p className="text-slate-500 text-sm">Our team is writing guides for buyers, tenants and owners in Noida and Greater Noida.</p>
          </div>
        ) : filteredPosts.length > 0 ? (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 pb-8">
              {filteredPosts.map((post) => (
                <BlogCard key={post.slug} post={post} />
              ))}
            </div>
            {posts.length < data.total && (
              <div className="text-center pb-8">
                <button onClick={loadMore} className="px-6 py-3 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors">
                  Show more articles
                </button>
              </div>
            )}
          </>
        ) : filtering ? (
          <div className="text-center py-16 text-slate-400 text-sm">
            No articles match your search. Try a different keyword or category.
          </div>
        ) : null}

        <div className="pb-16" />
      </div>

 
      <style>{`
        .scrollbar-hide::-webkit-scrollbar { display: none; }
        .scrollbar-hide { -ms-overflow-style: none; scrollbar-width: none; }
      `}</style>
    </div>
  )
}

export default Blog