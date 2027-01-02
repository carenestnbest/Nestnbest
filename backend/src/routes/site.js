// What search engines and link previews need: robots.txt, sitemap.xml, and (once the website
// has been built with "npm run build") the website itself, with the right title, description
// and picture written into each page. WhatsApp and Facebook do not run JavaScript, so a shared
// listing link shows the property's photo and price only because the server writes them here.
import fs from 'node:fs'
import path from 'node:path'
import express, { Router } from 'express'
import config from '../config.js'
import { query } from '../db/pool.js'
import { loadImages, toPublicProperty } from './properties.js'
import { areaKindPath, areaPath, areaPathsWithListings, areaSummary, findArea, findAreaKind } from './areas.js'
import { buildSearch } from '../services/propertySearch.js'
import { findLister } from './listers.js'
import { ratingOf } from './reviews.js'

const router = Router()
const site = config.appUrl.replace(/\/$/, '')

const DETAIL_PATHS = { residential: 'property', commercial: 'commercial', industrial: 'industrial', land: 'land', pg: 'pg' }
const slugOf = (title) => title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80)
// Same address the website builds in frontend/src/lib/search.js (propertyLink)
export const listingPath = (p) => `/${DETAIL_PATHS[p.category] || 'property'}/${slugOf(p.title) ? `${slugOf(p.title)}-` : ''}${p.id}`

// Same address the website builds in frontend/src/lib/search.js (projectLink)
export const projectPath = (p) => `/project/${slugOf(p.name) ? `${slugOf(p.name)}-` : ''}${p.id}`

const xml = (text) => String(text).replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c])
const attr = (text) => String(text).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c])

// GET /robots.txt — private areas are kept out of search engines
router.get('/robots.txt', (req, res) => {
  res.type('text/plain').send(
    ['User-agent: *', 'Allow: /', ...['/api/', '/admin', '/dashboard', '/account', '/post-property', '/auth', '/reset-password'].map((p) => `Disallow: ${p}`), '', `Sitemap: ${site}/sitemap.xml`, ''].join('\n'),
  )
})

const STATIC_PAGES = ['/', '/projects', '/filter?type=buy', '/filter?type=rent', '/filter?type=commercial', '/filter?type=land', '/filter?type=pg', '/about', '/contact', '/blog', '/insight', '/help', '/checklist', '/career', '/privacy', '/terms']

// GET /sitemap.xml — the fixed pages and every live listing
router.get('/sitemap.xml', async (req, res) => {
  const { rows } = await query(
    `SELECT p.id, p.title, p.category, p.updated_at FROM properties p JOIN users u ON u.id = p.owner_id
     WHERE p.status = 'live' AND u.status = 'active' ORDER BY p.published_at DESC LIMIT 45000`,
  )
  const projects = await query(
    `SELECT p.id, p.name, p.updated_at FROM projects p JOIN users u ON u.id = p.owner_id
     WHERE p.status = 'live' AND u.status = 'active' ORDER BY p.published_at DESC LIMIT 4000`,
  )
  const articles = await query("SELECT slug, updated_at FROM blog_posts WHERE status = 'published' ORDER BY published_at DESC LIMIT 1000")
  // Area pages: each city and each locality that has at least one live listing
  const areaUrls = await areaPathsWithListings()
  const urls = [
    ...STATIC_PAGES.map((page) => `<url><loc>${xml(site + page)}</loc></url>`),
    ...areaUrls.map((path) => `<url><loc>${xml(site + path)}</loc></url>`),
    ...articles.rows.map((a) => `<url><loc>${xml(site + '/blog/' + a.slug)}</loc><lastmod>${a.updated_at.toISOString().slice(0, 10)}</lastmod></url>`),
    ...projects.rows.map((p) => `<url><loc>${xml(site + projectPath(p))}</loc><lastmod>${p.updated_at.toISOString().slice(0, 10)}</lastmod></url>`),
    ...rows.map((p) => `<url><loc>${xml(site + listingPath(p))}</loc><lastmod>${p.updated_at.toISOString().slice(0, 10)}</lastmod></url>`),
  ]
  res.type('application/xml').set('Cache-Control', 'public, max-age=3600')
    .send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`)
})

/* ---------- The built website ---------- */

const DEFAULT_TITLE = 'Nestnbest — Buy, Rent & Sell Property in Noida and Greater Noida'
const DEFAULT_DESCRIPTION = 'Find flats, villas, plots, commercial and industrial property and PG / co-living in Noida and Greater Noida. Contact owners directly and post your property for free.'

const headTags = ({ title = DEFAULT_TITLE, description = DEFAULT_DESCRIPTION, image = `${site}/og-image.jpg`, url, noindex, jsonLd }) => [
  `<title>${attr(title)}</title>`,
  `<meta name="description" content="${attr(description)}" />`,
  `<meta property="og:title" content="${attr(title)}" />`,
  `<meta property="og:description" content="${attr(description)}" />`,
  `<meta property="og:image" content="${attr(image)}" />`,
  `<meta property="og:url" content="${attr(url)}" />`,
  `<link rel="canonical" href="${attr(url)}" />`,
  noindex ? '<meta name="robots" content="noindex, nofollow" />' : '',
  // "<" is escaped so listing text can never close the script tag
  jsonLd ? `<script type="application/ld+json" data-seo="jsonld">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>` : '',
].filter(Boolean).join('\n    ')

/* ---------- Structured data: facts in a form search engines read directly ---------- */

// "Home > Noida > Sector 62 > this page", shown by Google above the result instead of a long address
const breadcrumbs = (steps) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: steps.map(([name, url], index) => ({ '@type': 'ListItem', position: index + 1, name, item: url })),
})
const placeSteps = (city, locality) => [
  ['Home', `${site}/`],
  ...(city ? [[city, site + areaPath(city)]] : []),
  ...(city && locality ? [[locality, site + areaPath(city, locality)]] : []),
]
const COMPANY = { '@type': 'Organization', name: 'Nestnbest', url: `${site}/`, logo: `${site}/icon-512.png` }
// The front page: who runs the site
const homeJsonLd = [
  { '@context': 'https://schema.org', ...COMPANY },
  { '@context': 'https://schema.org', '@type': 'WebSite', name: 'Nestnbest', url: `${site}/` },
]
// The Help page's questions and answers, written by the website build (frontend/vite.config.js)
const helpJsonLd = () => {
  try {
    const items = JSON.parse(fs.readFileSync(path.join(config.frontendDist, 'help-faq.json'), 'utf8'))
    if (!Array.isArray(items) || !items.length) return undefined
    return {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      // {days} and {photos} in an answer are the numbers set in Admin → Settings
      mainEntity: items.map(({ q, a }) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a.replaceAll('{days}', config.listingDays).replaceAll('{photos}', config.maxImagesPerProperty) } })),
    }
  } catch {
    return undefined // an older build without the file: the page still works, only without this extra
  }
}

// Title, description, photo and structured data for one live listing; null when it cannot be shown
export const listingMeta = async (id) => {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null
  const { rows } = await query(
    `SELECT p.* FROM properties p JOIN users u ON u.id = p.owner_id WHERE p.id = $1 AND p.status = 'live' AND u.status = 'active'`,
    [id],
  )
  if (!rows[0]) return null
  const images = await loadImages([id])
  const p = toPublicProperty(rows[0], images.get(id))
  const area = p.builtUpArea || p.superArea
  const kind = [p.bedrooms && `${p.bedrooms} BHK`, p.subType].filter(Boolean).join(' ') || 'Property'
  const purpose = p.listingFor === 'rent' ? 'for rent' : 'for sale'
  const url = site + listingPath(p)
  const photos = p.images.map((i) => site + i.url)
  return {
    title: `${p.title} - ${p.priceDisplay} | Nestnbest`,
    description: `${kind} ${purpose} in ${p.location}${area ? `, ${Number(area).toLocaleString('en-IN')} ${p.areaUnit}` : ''}. Price ${p.priceDisplay}. See photos and details and contact the lister directly on Nestnbest.`,
    image: photos[0],
    url,
    jsonLd: [{
      '@context': 'https://schema.org',
      '@type': 'RealEstateListing',
      name: p.title,
      url,
      datePosted: p.publishedAt,
      ...(photos.length ? { image: photos.slice(0, 6) } : {}),
      ...(p.description ? { description: p.description.slice(0, 500) } : {}),
      offers: { '@type': 'Offer', price: p.priceAmount, priceCurrency: 'INR', availability: 'https://schema.org/InStock' },
      contentLocation: {
        '@type': 'Place',
        address: { '@type': 'PostalAddress', addressLocality: p.city || undefined, streetAddress: p.locality || undefined, postalCode: p.pincode || undefined, addressCountry: 'IN' },
      },
    }, breadcrumbs([...placeSteps(p.city, p.locality), [p.title, url]])],
  }
}

// Title, description and photo for one live project; null when it cannot be shown
export const projectMeta = async (id) => {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null
  const { rows } = await query(
    `SELECT p.id, p.name, p.builder_name, p.locality, p.city, p.unit_types, p.stage,
            (SELECT url FROM project_images i WHERE i.project_id = p.id ORDER BY sort_order, created_at LIMIT 1) AS cover
     FROM projects p JOIN users u ON u.id = p.owner_id WHERE p.id = $1 AND p.status = 'live' AND u.status = 'active'`,
    [id],
  )
  const p = rows[0]
  if (!p) return null
  const place = [p.locality, p.city].filter(Boolean).join(', ')
  return {
    title: `${p.name} by ${p.builder_name}, ${place} | Nestnbest`,
    description: `${p.name} is a ${p.stage.toLowerCase()} project by ${p.builder_name} in ${place}${p.unit_types ? ` with ${p.unit_types}` : ''}. See photos, prices, amenities and available units on Nestnbest.`,
    image: p.cover ? site + p.cover : undefined,
    url: site + projectPath(p),
    jsonLd: [{
      '@context': 'https://schema.org',
      '@type': 'Place',
      name: p.name,
      url: site + projectPath(p),
      ...(p.cover ? { image: site + p.cover } : {}),
      address: { '@type': 'PostalAddress', addressLocality: p.city || undefined, streetAddress: p.locality || undefined, addressCountry: 'IN' },
    }, breadcrumbs([['Home', `${site}/`], ['New projects', `${site}/projects`], [p.name, site + projectPath(p)]])],
  }
}

// Title and description for a city or locality page; null when there is no such place
export const areaMeta = async (citySlug, localitySlug, kindSlug = null) => {
  const area = await findArea(citySlug, localitySlug)
  if (!area) return null
  // A narrower page, e.g. "2 BHK for Rent in Sector 62, Noida"
  if (kindSlug) {
    const kind = findAreaKind(kindSlug)
    if (!kind) return null
    const place = area.locality ? `${area.locality}, ${area.city.name}` : area.city.name
    const search = buildSearch({ city: area.city.name, ...(area.locality ? { locality: area.locality } : {}), ...kind.search })
    const count = (await query(`SELECT count(*)::int AS count ${search.from}`, search.params)).rows[0].count
    const url = site + areaKindPath(area.city.name, area.locality, kind)
    return {
      title: `${kind.label} in ${place} | Nestnbest`,
      description: count > 0
        ? `${count} ${kind.words} in ${place}. See photos, prices and details, and contact the lister directly on Nestnbest.`
        : `Looking for ${kind.words} in ${place}? Save a search on Nestnbest and we will tell you when something is listed.`,
      url,
      noindex: count === 0,
      jsonLd: breadcrumbs([...placeSteps(area.city.name, area.locality), [kind.label, url]]),
    }
  }
  const { total, counts } = await areaSummary(area)
  const name = area.locality ? `${area.locality}, ${area.city.name}` : area.city.name
  const parts = [[counts.buy, 'for sale'], [counts.rent, 'for rent'], [counts.commercial, 'commercial'], [counts.land, 'plots']].filter(([n]) => n > 0).map(([n, label]) => `${n} ${label}`)
  return {
    title: `Property in ${name}: Flats, Houses and Plots for Sale and Rent | Nestnbest`,
    description: total > 0
      ? `${total} ${total === 1 ? 'property' : 'properties'} in ${name}${parts.length ? ` (${parts.join(', ')})` : ''}. See photos, prices and details, and contact owners directly on Nestnbest.`
      : `Looking for property in ${name}? Save a search on Nestnbest and we will tell you when something is listed.`,
    url: site + areaPath(area.city.name, area.locality),
    // An empty page is not worth showing on Google
    noindex: total === 0,
    jsonLd: breadcrumbs(placeSteps(area.city.name, area.locality)),
  }
}

// Every address the website has a page for (the ones with an id in them are matched separately).
// Keep in step with the routes in frontend/src/App.jsx.
const PAGES = new Set([
  '/', '/about', '/contact', '/career', '/blog', '/filter', '/auth', '/reset-password', '/insight', '/help', '/checklist', '/dashboard',
  '/post-property', '/projects', '/compare', '/saved', '/account', '/admin', '/privacy', '/terms', '/cookies', '/unsubscribe',
])
const LISTER = /^\/lister\/([0-9a-f-]{36})\/?$/i
// A shortlist shared by a private link: the page opens, but it is never listed by search engines
const SHARED = /^\/shortlist\/[0-9a-f]{32}\/?$/

const AREA = /^\/property-in\/([a-z0-9-]{1,80})(?:\/([a-z0-9-]{1,80}))?(?:\/for\/([a-z0-9-]{1,60}))?\/?$/
// Title, summary and cover photo for one published article; null when it cannot be shown
export const articleMeta = async (slug) => {
  const { rows } = await query(
    "SELECT slug, title, excerpt, cover_url, author_name, published_at, updated_at FROM blog_posts WHERE slug = $1 AND status = 'published'",
    [slug],
  )
  const a = rows[0]
  if (!a) return null
  const url = `${site}/blog/${a.slug}`
  const image = a.cover_url ? site + a.cover_url : undefined
  return {
    title: `${a.title} | Nestnbest`,
    description: a.excerpt,
    image,
    url,
    jsonLd: [{
      '@context': 'https://schema.org',
      '@type': 'BlogPosting',
      headline: a.title.slice(0, 110),
      ...(a.excerpt ? { description: a.excerpt } : {}),
      ...(image ? { image: [image] } : {}),
      ...(a.published_at ? { datePublished: a.published_at.toISOString() } : {}),
      dateModified: a.updated_at.toISOString(),
      author: { '@type': 'Person', name: a.author_name },
      publisher: COMPANY,
      mainEntityOfPage: url,
    }, breadcrumbs([['Home', `${site}/`], ['Blog', `${site}/blog`], [a.title, url]])],
  }
}

// Name, logo and rating of one builder or consultant; null when there is no such profile
export const listerMeta = async (id) => {
  const lister = await findLister(id)
  if (!lister) return null
  const person = `${lister.first_name} ${lister.last_name}`.trim()
  const name = lister.company_name || person
  const role = lister.role === 'builder' ? 'Builder' : 'Property consultant'
  const url = `${site}/lister/${lister.id}`
  const rating = await ratingOf(lister.id)
  return {
    title: `${name}: ${role} on Nestnbest | Nestnbest`,
    description: (lister.about || `See the properties and projects listed by ${name} on Nestnbest, and what buyers say about them.`).slice(0, 200),
    image: lister.logo_url ? site + lister.logo_url : undefined,
    url,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'RealEstateAgent',
      name,
      url,
      ...(lister.logo_url ? { image: site + lister.logo_url } : {}),
      ...(lister.about ? { description: lister.about.slice(0, 500) } : {}),
      ...(rating.count ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: rating.average, reviewCount: rating.count, bestRating: 5, worstRating: 1 } } : {}),
    },
  }
}

const ARTICLE = /^\/blog\/([a-z0-9-]{1,120})\/?$/
const PROJECT = /^\/project\/(?:.*-)?([0-9a-f-]{36})\/?$/i
const PRIVATE = /^\/(admin|dashboard|account|saved|compare|post-property|auth|reset-password|unsubscribe)(\/|$)/
const LISTING = /^\/(property|land|commercial|industrial|pg|listing)\/(?:.*-)?([0-9a-f-]{36})\/?$/i

// The website is one page that draws every screen, so these addresses all get index.html
const indexFile = path.join(config.frontendDist, 'index.html')
export const hasWebsite = fs.existsSync(indexFile)

if (hasWebsite) {
  const template = fs.readFileSync(indexFile, 'utf8')
  const page = (tags) => template.replace(/<!--seo-->[\s\S]*<!--\/seo-->/, tags)

  // Files with a fingerprint in their name never change, so browsers may keep them for a year
  router.use('/assets', express.static(path.join(config.frontendDist, 'assets'), { immutable: true, maxAge: '365d', index: false }))
  router.use(express.static(config.frontendDist, { index: false, maxAge: '1h' }))

  router.get(/^(?!\/(api|uploads)(\/|$)).*/, async (req, res, next) => {
    if (path.extname(req.path)) return next() // a missing file is a 404, not the website
    const url = site + req.path
    let tags
    let status = 200
    const listing = LISTING.exec(req.path)
    const project = PROJECT.exec(req.path)
    const areaMatch = AREA.exec(req.path)
    const article = ARTICLE.exec(req.path)
    const lister = LISTER.exec(req.path)
    if (areaMatch) {
      const meta = await areaMeta(areaMatch[1], areaMatch[2] || null, areaMatch[3] || null)
      if (meta) tags = headTags(meta)
      else {
        status = 404
        tags = headTags({ title: 'Place not found | Nestnbest', url, noindex: true })
      }
    } else if (article) {
      const meta = await articleMeta(article[1])
      if (meta) tags = headTags(meta)
      else {
        status = 404
        tags = headTags({ title: 'Article not found | Nestnbest', url, noindex: true })
      }
    } else if (project) {
      const meta = await projectMeta(project[1])
      if (meta) tags = headTags(meta)
      else {
        status = 404
        tags = headTags({ title: 'Project not found | Nestnbest', url, noindex: true })
      }
    } else if (listing) {
      const meta = await listingMeta(listing[2])
      if (meta) tags = headTags(meta)
      else {
        status = 404
        tags = headTags({ title: 'Property not found | Nestnbest', url, noindex: true })
      }
    } else if (lister) {
      const meta = await listerMeta(lister[1])
      if (meta) tags = headTags(meta)
      else {
        status = 404
        tags = headTags({ title: 'Profile not found | Nestnbest', url, noindex: true })
      }
    } else if (SHARED.test(req.path)) {
      tags = headTags({ title: 'A shared shortlist | Nestnbest', url, noindex: true })
    } else if (!PAGES.has(req.path.replace(/\/+$/, '') || '/')) {
      // No such page: the website shows its "not found" screen, and search engines are told so
      status = 404
      tags = headTags({ title: 'Page not found | Nestnbest', url, noindex: true })
    } else {
      const here = req.path.replace(/\/+$/, '') || '/'
      tags = headTags({ url, noindex: PRIVATE.test(req.path), jsonLd: here === '/' ? homeJsonLd : here === '/help' ? helpJsonLd() : undefined })
    }
    res.status(status).type('html').set('Cache-Control', 'no-cache').send(page(tags))
  })
}

export default router
