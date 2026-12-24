import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import { BLOG_CATEGORIES as CATEGORIES, FEATURED_POST, BLOG_POSTS } from '../data/blog'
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
        src={post.image}
        alt={post.title}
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

  const filteredPosts = BLOG_POSTS.filter((post) => {
    const matchesCategory = activeCategory === 'All' || post.category === activeCategory
    const matchesQuery =
      post.title.toLowerCase().includes(query.toLowerCase()) ||
      post.excerpt.toLowerCase().includes(query.toLowerCase())
    return matchesCategory && matchesQuery
  })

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
      </div>

      {/* ---- Search + category filters ---- */}
      <div className="max-w-8xl mx-auto px-4 sm:px-6 lg:px-8 mt-4 pb-4">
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
        {filteredPosts.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 pb-8">
            {filteredPosts.map((post) => (
              <BlogCard key={post.slug} post={post} />
            ))}
          </div>
        ) : (
          <div className="text-center py-16 text-slate-400 text-sm">
            No articles match your search. Try a different keyword or category.
          </div>
        )}

        {/* ---- Pagination ---- */}
        {filteredPosts.length > 0 && (
          <div className="flex items-center justify-center gap-2 pb-16">
            {[1, 2, 3].map((page) => (
              <button
                key={page}
                className="w-10 h-10 rounded-lg text-sm font-semibold border transition-colors duration-200"
                style={{
                  color: page === 1 ? '#fff' : NAVY,
                  backgroundColor: page === 1 ? BLUE : '#fff',
                  borderColor: page === 1 ? BLUE : '#E2E8F0',
                }}
              >
                {page}
              </button>
            ))}
            <button className="flex items-center gap-1.5 px-4 h-10 rounded-lg text-sm font-semibold border border-slate-200 text-slate-600 hover:bg-slate-50 transition-colors duration-200">
              Next
              <ArrowRight size={14} />
            </button>
          </div>
        )}
      </div>

 
      <style>{`
        .scrollbar-hide::-webkit-scrollbar { display: none; }
        .scrollbar-hide { -ms-overflow-style: none; scrollbar-width: none; }
      `}</style>
    </div>
  )
}

export default Blog