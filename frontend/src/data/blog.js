// Blog data shared by the Blog listing page and the BlogDetail page.
// Replace with API data once the backend is ready.

export const BLOG_CATEGORIES = ['All', 'Buying Guide', 'Renting', 'Market Trends', 'Legal & Finance', 'Investment', 'Lifestyle']

const slugify = (title) =>
  title
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

// Placeholder article body used until real content comes from the CMS / API.
const DEFAULT_CONTENT = [
  {
    heading: 'Why this matters right now',
    paragraphs: [
      'Property decisions are among the largest financial commitments most families make, and the market around them keeps changing. Prices, interest rates, and new supply all move at different speeds across localities, so a rule of thumb that worked two years ago may no longer hold.',
      'The aim of this guide is to give you a clear, practical view of the topic so you can ask better questions before you commit money or sign an agreement.',
    ],
  },
  {
    heading: 'What to look at first',
    paragraphs: [
      'Start with the basics: your budget including all charges, the locality and its connectivity, and the track record of the builder or owner. These three decide most of the outcome.',
    ],
    points: [
      'Work out the total cost, not just the quoted price — include stamp duty, registration, maintenance and brokerage.',
      'Visit the locality at different times of day to judge traffic, noise and water supply.',
      'Check RERA registration and approvals before paying any booking amount.',
      'Compare at least three similar properties to understand the fair price range.',
    ],
  },
  {
    heading: 'Common mistakes to avoid',
    paragraphs: [
      'Most regrets come from rushing. Buyers and tenants often skip document checks, rely on verbal promises, or stretch their budget on the assumption that income will rise.',
      'Keep a written record of everything agreed, read the agreement in full, and take professional advice for the legal and loan paperwork.',
    ],
  },
  {
    heading: 'The bottom line',
    paragraphs: [
      'Take your time, verify every claim, and compare options side by side. A well-researched decision almost always beats a fast one — and our experts are available if you need a second opinion.',
    ],
  },
]

const RAW_POSTS = [
  {
    title: "How Delhi NCR's Real Estate Market Is Shifting in 2026",
    excerpt: "From micro-market price trends to the rise of gated townships, here's what buyers and investors need to know before making their next move.",
    category: 'Market Trends',
    author: 'Ananya Iyer',
    date: 'Aug 12, 2026',
    readTime: '8 min read',
    image: 'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?w=1000&h=650&fit=crop',
    featured: true,
  },
  {
    title: "First-Time Home Buyer? Here's Your Complete Checklist",
    excerpt: 'From budgeting to registry, a step-by-step guide to buying your first property without the guesswork.',
    category: 'Buying Guide',
    author: 'Rohan Kapoor',
    date: 'Aug 10, 2026',
    readTime: '6 min read',
    image: 'https://images.unsplash.com/photo-1560518883-ce09059eeffa?w=500&h=340&fit=crop',
  },
  {
    title: 'Renting vs. Buying: What Actually Makes Sense in 2026',
    excerpt: "A realistic breakdown of the numbers behind renting and buying in India's biggest cities.",
    category: 'Renting',
    author: 'Simran Kaur',
    date: 'Aug 7, 2026',
    readTime: '5 min read',
    image: 'https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?w=500&h=340&fit=crop',
  },
  {
    title: 'Understanding RERA: What Every Buyer Should Know',
    excerpt: 'RERA registration, timelines, and dispute resolution — a plain-English guide to your rights as a buyer.',
    category: 'Legal & Finance',
    author: 'Deepak Verma',
    date: 'Aug 5, 2026',
    readTime: '7 min read',
    image: 'https://images.unsplash.com/photo-1450101499163-c8848c66ca85?w=500&h=340&fit=crop',
  },
  {
    title: 'Top 5 Emerging Localities for Property Investment',
    excerpt: 'These under-the-radar sectors are seeing infrastructure upgrades that could drive strong appreciation.',
    category: 'Investment',
    author: 'Arjun Malhotra',
    date: 'Aug 2, 2026',
    readTime: '6 min read',
    image: 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?w=500&h=340&fit=crop',
  },
  {
    title: 'Home Loan Interest Rates: What Changed This Quarter',
    excerpt: 'A quick roundup of RBI policy shifts and what they mean for your EMI planning.',
    category: 'Legal & Finance',
    author: 'Meera Joshi',
    date: 'Jul 29, 2026',
    readTime: '4 min read',
    image: 'https://images.unsplash.com/photo-1554224155-6726b3ff858f?w=500&h=340&fit=crop',
  },
  {
    title: 'Designing a Balcony Garden for Small Apartments',
    excerpt: 'Simple, low-maintenance ideas to turn even a compact balcony into a green retreat.',
    category: 'Lifestyle',
    author: 'Priya Nair',
    date: 'Jul 25, 2026',
    readTime: '3 min read',
    image: 'https://images.unsplash.com/photo-1416879595882-3373a0480b5b?w=500&h=340&fit=crop',
  },
  {
    title: 'PG vs. Co-Living: Which One Fits Your Lifestyle?',
    excerpt: "A closer look at what's actually different between traditional PGs and modern co-living spaces.",
    category: 'Renting',
    author: 'Rahul Bhatia',
    date: 'Jul 21, 2026',
    readTime: '5 min read',
    image: 'https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?w=500&h=340&fit=crop',
  },
  {
    title: 'Commercial Real Estate: Is Office Space Bouncing Back?',
    excerpt: "Leasing data across major business hubs suggests a steady recovery — here's what's driving it.",
    category: 'Market Trends',
    author: 'Ananya Iyer',
    date: 'Jul 18, 2026',
    readTime: '6 min read',
    image: 'https://images.unsplash.com/photo-1497366216548-37526070297c?w=500&h=340&fit=crop',
  },
  {
    title: "A Buyer's Guide to Under-Construction vs. Ready-to-Move Homes",
    excerpt: 'Weighing the price advantage of under-construction projects against the certainty of a ready home.',
    category: 'Buying Guide',
    author: 'Rohan Kapoor',
    date: 'Jul 14, 2026',
    readTime: '7 min read',
    image: 'https://images.unsplash.com/photo-1523217582562-09d0def993a6?w=500&h=340&fit=crop',
  },
]

export const ALL_POSTS = RAW_POSTS.map((post) => ({
  ...post,
  slug: slugify(post.title),
  content: post.content || DEFAULT_CONTENT,
}))

export const FEATURED_POST = ALL_POSTS.find((post) => post.featured)
export const BLOG_POSTS = ALL_POSTS.filter((post) => !post.featured)

export const getPostBySlug = (slug) => ALL_POSTS.find((post) => post.slug === slug)

export const getRelatedPosts = (post, limit = 3) => {
  const sameCategory = ALL_POSTS.filter((p) => p.slug !== post.slug && p.category === post.category)
  const others = ALL_POSTS.filter((p) => p.slug !== post.slug && p.category !== post.category)
  return [...sameCategory, ...others].slice(0, limit)
}
