// Integration tests for robots.txt, the sitemap and link previews. Uses TEST_DATABASE_URL.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'

process.env.NODE_ENV = 'test'
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/nestnbest_test'
process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-123'
process.env.APP_URL = 'https://www.example.test'
// A tiny stand-in for the built website
const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'nnb-dist-'))
fs.mkdirSync(path.join(dist, 'assets'))
fs.writeFileSync(path.join(dist, 'index.html'), '<html><head><!--seo--><title>Old</title><!--/seo--></head><body><div id="root"></div></body></html>')
fs.writeFileSync(path.join(dist, 'assets', 'app-abc123.js'), 'console.log(1)')
process.env.FRONTEND_DIST = dist

const { default: app } = await import('../src/app.js')
const { default: pool } = await import('../src/db/pool.js')
const { migrate } = await import('../src/db/migrate.js')
const { testOutbox } = await import('../src/services/notifier.js')
const { expireListings } = await import('../src/services/expiry.js')

let server
let base

before(async () => {
  await migrate({ log: () => {} })
  server = app.listen(0)
  base = `http://localhost:${server.address().port}/api`
})

after(async () => {
  server.close()
  await pool.end()
})

beforeEach(async () => {
  await pool.query('TRUNCATE users, otp_codes, password_resets, properties, property_images, admin_actions, leads, property_reports CASCADE')
  await pool.query(`DELETE FROM cities WHERE lower(name) NOT IN ('noida', 'greater noida', 'ghaziabad', 'delhi', 'gurgaon', 'faridabad')`)
  await pool.query(`UPDATE cities SET active = true`)
  await pool.query(`DELETE FROM localities WHERE name LIKE 'Test %'`)
  testOutbox.length = 0
})

const makeClient = () => {
  let cookie = ''
  return async (method, path, body) => {
    const res = await fetch(base + path, {
      method,
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    })
    const setCookie = res.headers.get('set-cookie')
    if (setCookie) cookie = setCookie.split(';')[0]
    const text = await res.text()
    let json = null
    try { json = JSON.parse(text) } catch { /* a page, not JSON */ }
    return { status: res.status, body: json, text, headers: res.headers }
  }
}

let counter = 0
// Staff roles cannot be chosen at sign-up, so staff are created as buyers and promoted in the database
const signUp = async (role) => {
  counter += 1
  const staff = ['admin', 'moderator', 'support'].includes(role)
  const api = makeClient()
  const res = await api('POST', '/auth/register', {
    firstName: 'Test', lastName: role, email: `${role}${counter}@example.com`,
    countryCode: '+91', phone: `97${String(10000000 + counter)}`, password: 'correct-horse-9',
    role: staff ? 'buyer' : role,
  })
  assert.equal(res.status, 201)
  if (staff) await pool.query('UPDATE users SET role = $1 WHERE id = $2', [role, res.body.user.id])
  return { api, user: res.body.user }
}

const listing = {
  listingFor: 'sale', category: 'residential', subType: 'Villas', pincode: '122001',
  city: 'Gurgaon', locality: 'Sector 65', bedrooms: '4', price: '2.5', priceUnit: 'Crore', superArea: '3200',
}
const post = async (owner, changes = {}) => (await owner.api('POST', '/properties', { ...listing, ...changes })).body.property

const live = async (owner, changes) => {
  const p = await post(owner, changes)
  await pool.query(`UPDATE properties SET status = 'live', published_at = now() WHERE id = $1`, [p.id])
  return p
}
// Pages live at the site root, not under /api
const page = (pathname) => makeClient()('GET', `/..${pathname}`)

test('robots.txt keeps private areas out of search engines and points to the sitemap', async () => {
  const res = await page('/robots.txt')
  assert.equal(res.status, 200)
  assert.match(res.text, /Disallow: \/admin/)
  assert.match(res.text, /Disallow: \/api\//)
  assert.match(res.text, /Sitemap: https:\/\/www\.example\.test\/sitemap\.xml/)
})

test('the sitemap lists fixed pages and live listings only', async () => {
  const owner = await signUp('owner')
  const shown = await live(owner, { title: '3 BHK Villa & Garden' })
  const hidden = await post(owner, { title: 'Waiting for review' })
  const res = await page('/sitemap.xml')
  assert.equal(res.status, 200)
  assert.match(res.headers.get('content-type'), /xml/)
  assert.ok(res.text.includes('<loc>https://www.example.test/</loc>'))
  assert.ok(res.text.includes(`<loc>https://www.example.test/property/3-bhk-villa-garden-${shown.id}</loc>`))
  assert.equal(res.text.includes(hidden.id), false)
})

test('a listing page carries its own title, price and structured data for link previews', async () => {
  const owner = await signUp('owner')
  const p = await live(owner, { title: 'Villa "Sunrise" <script>alert(1)</script>', description: 'Bright </script><b>corner</b> villa' })
  const res = await page(`/property/villa-sunrise-${p.id}`)
  assert.equal(res.status, 200)
  assert.match(res.headers.get('content-type'), /html/)
  assert.ok(res.text.includes('<div id="root"></div>')) // still the website
  assert.equal(res.text.includes('<title>Old</title>'), false)
  assert.ok(res.text.includes('₹2.50 Crore | Nestnbest</title>'), 'price in the title')
  assert.match(res.text, /4 BHK Villas for sale in Sector 65, Gurgaon/)
  assert.ok(res.text.includes(`<link rel="canonical" href="https://www.example.test/property/villa-sunrise-script-alert-1-script-${p.id}" />`))
  assert.ok(res.text.includes('"@type":"RealEstateListing"'))
  // Text typed by an owner can never become markup or close the data block
  assert.equal(res.text.includes('<script>alert(1)</script>'), false)
  assert.equal(res.text.includes('</script><b>'), false)
  assert.equal(res.text.includes('contactPhone'), false)
})

test('a listing that is not live answers 404 and is not indexed', async () => {
  const owner = await signUp('owner')
  const p = await post(owner)
  for (const pathname of [`/property/x-${p.id}`, '/property/x-00000000-0000-4000-8000-000000000000']) {
    const res = await page(pathname)
    assert.equal(res.status, 404, pathname)
    assert.match(res.text, /noindex/)
    assert.ok(res.text.includes('<div id="root"></div>'))
  }
})

test('other pages get the website, private ones marked noindex, and the API still answers in JSON', async () => {
  const home = await page('/')
  assert.equal(home.status, 200)
  assert.match(home.text, /<title>Nestnbest/)
  assert.equal(home.text.includes('noindex'), false)
  assert.match(home.headers.get('content-security-policy'), /script-src 'self'/)
  assert.match((await page('/admin')).text, /noindex/)
  assert.match((await page('/filter')).text, /og:image" content="https:\/\/www\.example\.test\/og-image\.jpg/)

  const asset = await page('/assets/app-abc123.js')
  assert.equal(asset.status, 200)
  assert.match(asset.headers.get('cache-control'), /immutable/)
  assert.equal((await page('/assets/missing.js')).status, 404)

  const api = await makeClient()('GET', '/nothing-here')
  assert.equal(api.status, 404)
  assert.match(api.body.error.message, /Route not found/)
})

test('an address with no page answers 404 with the website, so visitors see "not found" and Google drops it', async () => {
  const missing = await page('/no-such-page')
  assert.equal(missing.status, 404)
  assert.match(missing.text, /<title>Page not found \| Nestnbest/)
  assert.match(missing.text, /noindex/)
  assert.match(missing.text, /<div id="root">/) // still the website, which draws its own "not found" screen
  assert.equal((await page('/about/extra')).status, 404)

  // Every real page still answers 200, with or without a trailing slash
  for (const real of ['/about', '/about/', '/help', '/insight', '/blog', '/projects', '/compare', '/privacy', '/terms', '/cookies', '/career', '/contact', '/auth', '/dashboard', '/account', '/post-property', '/reset-password']) {
    assert.equal((await page(real)).status, 200, real)
  }

  // A profile page exists only for a builder or consultant
  const builder = await signUp('builder')
  const owner = await signUp('owner')
  assert.equal((await page(`/lister/${builder.user.id}`)).status, 200)
  assert.equal((await page(`/lister/${owner.user.id}`)).status, 404)
  assert.equal((await page('/lister/00000000-0000-4000-8000-000000000000')).status, 404)
})
