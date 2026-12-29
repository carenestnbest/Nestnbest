// Helpers for blog articles that come from the API.
import { fileUrl } from './api'

export const BLOG_CATEGORIES = ['Buying Guide', 'Renting', 'Market Trends', 'Legal & Finance', 'Investment', 'Lifestyle']

const formatDate = (iso) => (iso ? new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '')

// Turns the article text the team types into sections the page can draw.
//   ## A heading        -> starts a new section
//   - a point           -> a bullet point
//   (an empty line)     -> a new paragraph
export const parseBody = (body = '') => {
  const sections = []
  let current = null
  const open = (heading = '') => {
    current = { heading, blocks: [] }
    sections.push(current)
  }
  body.replace(/\r\n/g, '\n').split(/\n\s*\n/).forEach((chunk) => {
    const lines = chunk.split('\n').map((l) => l.trim()).filter(Boolean)
    let text = []
    let points = []
    const flush = () => {
      if (text.length) (current || (open(), current)).blocks.push({ type: 'paragraph', text: text.join(' ') })
      if (points.length) (current || (open(), current)).blocks.push({ type: 'points', points })
      text = []
      points = []
    }
    lines.forEach((line) => {
      if (/^#{1,3}\s+/.test(line)) {
        flush()
        open(line.replace(/^#{1,3}\s+/, ''))
      } else if (/^[-*•]\s+/.test(line)) {
        if (text.length) flush()
        points.push(line.replace(/^[-*•]\s+/, ''))
      } else {
        if (points.length) flush()
        text.push(line)
      }
    })
    flush()
  })
  return sections.filter((s) => s.heading || s.blocks.length)
}

// What the blog pages show for one article
export const toView = (post) => ({
  ...post,
  image: fileUrl(post.image),
  thumb: fileUrl(post.thumb || post.image),
  date: formatDate(post.publishedAt || post.updatedAt),
  readTime: `${post.readMinutes} min read`,
  content: post.body ? parseBody(post.body) : [],
})
