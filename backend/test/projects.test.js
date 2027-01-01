// Integration tests for builder projects. Uses TEST_DATABASE_URL.
import { test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'

process.env.NODE_ENV = 'test'
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/nestnbest_test'
process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-123'

const { default: app } = await import('../src/app.js')
const { default: pool } = await import('../src/db/pool.js')
const { migrate } = await import('../src/db/migrate.js')
const { testOutbox } = await import('../src/services/notifier.js')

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
  await pool.query('TRUNCATE users, otp_codes, password_resets, properties, property_images, admin_actions, leads, property_reports, projects, project_images CASCADE')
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
    return { status: res.status, body: await res.json() }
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

const project = {
  name: 'Green Meadows', builderName: 'Sunrise Developers', city: 'Noida', locality: 'Sector 150', stage: 'Under Construction',
  possession: 'December 2027', reraId: 'UPRERAPRJ123456', totalTowers: 6, totalUnits: 480, landArea: '5 acres',
  unitTypes: '2, 3 and 4 BHK', priceMin: 6500000, priceMax: 14000000, amenities: ['Gym', 'Swimming Pool'], description: 'A calm township by the expressway.',
}
const approve = (admin, id) => admin.api('POST', `/admin/projects/${id}/decision`, { action: 'approve' })

test('only builders, consultants and admins create projects, and input is checked', async () => {
  assert.equal((await makeClient()('POST', '/projects', project)).status, 401)
  for (const role of ['buyer', 'owner']) assert.equal((await (await signUp(role)).api('POST', '/projects', project)).status, 403, role)
  const builder = await signUp('builder')
  assert.equal((await builder.api('POST', '/projects', { ...project, name: 'A' })).status, 400)
  assert.equal((await builder.api('POST', '/projects', { ...project, stage: 'Soon' })).status, 400)
  assert.equal((await builder.api('POST', '/projects', { ...project, priceMin: 9000000, priceMax: 5000000 })).status, 400)
  const made = await builder.api('POST', '/projects', { ...project, status: 'live', ownerId: 'x' })
  assert.equal(made.status, 201)
  assert.equal(made.body.project.status, 'in_review') // cannot publish itself
  assert.equal(made.body.project.priceDisplay, '₹65 Lakh - ₹1.4 Cr')
  assert.equal((await (await signUp('consultant')).api('POST', '/projects', project)).status, 201)
})

test('a project is hidden until the team approves it, then shown with its live listings', async () => {
  const builder = await signUp('builder')
  const admin = await signUp('admin')
  const id = (await builder.api('POST', '/projects', project)).body.project.id
  const visitor = makeClient()

  assert.equal((await visitor('GET', `/projects/${id}`)).status, 404)
  assert.equal((await visitor('GET', '/projects')).body.total, 0)
  assert.equal((await builder.api('GET', `/projects/${id}`)).status, 200) // the lister can preview it
  assert.equal((await admin.api('GET', '/admin/stats')).body.projects.inReview, 1)
  const queue = (await admin.api('GET', '/admin/projects')).body
  assert.equal(queue.projects[0].name, 'Green Meadows')
  assert.equal(queue.projects[0].owner.email, builder.user.email)

  // Attach two of the builder's listings; one is live
  const a = await post(builder, { title: '2 BHK in Green Meadows', price: '65', priceUnit: 'Lakh' })
  const b = await post(builder, { title: '3 BHK in Green Meadows', price: '95', priceUnit: 'Lakh' })
  const stranger = await post(await signUp('owner'), { title: 'Someone else' })
  await pool.query(`UPDATE properties SET status = 'live', published_at = now() WHERE id = $1`, [a.id])
  const attached = await builder.api('PUT', `/projects/${id}/listings`, { propertyIds: [a.id, b.id, stranger.id] })
  assert.deepEqual(attached.body.propertyIds.sort(), [a.id, b.id].sort()) // not another person's listing

  assert.equal((await builder.api('POST', `/admin/projects/${id}/decision`, { action: 'approve' })).status, 403)
  assert.equal((await approve(admin, id)).body.project.status, 'live')
  assert.equal((await approve(admin, id)).status, 409)

  const list = (await visitor('GET', '/projects?city=noida')).body
  assert.equal(list.total, 1)
  assert.equal(list.projects[0].listingCount, 1)
  assert.equal('ownerId' in list.projects[0], false)
  const page = (await visitor('GET', `/projects/${id}`)).body
  assert.equal(page.project.builderName, 'Sunrise Developers')
  assert.deepEqual(page.listings.map((l) => l.title), ['2 BHK in Green Meadows']) // only the live one
  assert.equal((await visitor('GET', `/properties/${a.id}`)).body.property.project.name, 'Green Meadows')

  // Filters, and detaching
  assert.equal((await visitor('GET', '/projects?city=Pune')).body.total, 0)
  assert.equal((await visitor('GET', '/projects?q=sunrise&stage=Under Construction')).body.total, 1)
  assert.equal((await visitor('GET', '/projects?stage=Ready to Move')).body.total, 0)
  assert.deepEqual((await builder.api('PUT', `/projects/${id}/listings`, { propertyIds: [b.id] })).body.propertyIds, [b.id])
  assert.deepEqual((await visitor('GET', `/projects/${id}`)).body.listings, [])
})

test('editing sends a project back to review; rejecting and taking down need a reason', async () => {
  const builder = await signUp('builder')
  const other = await signUp('builder')
  const mod = await signUp('moderator')
  const id = (await builder.api('POST', '/projects', project)).body.project.id

  assert.equal((await mod.api('POST', `/admin/projects/${id}/decision`, { action: 'reject' })).status, 400)
  const rejected = await mod.api('POST', `/admin/projects/${id}/decision`, { action: 'reject', reason: 'RERA number does not match' })
  assert.equal(rejected.body.project.status, 'rejected')
  assert.equal((await builder.api('GET', '/projects/mine')).body.projects[0].rejectionReason, 'RERA number does not match')
  assert.ok(testOutbox.some((m) => m.to === builder.user.email && m.text.includes('RERA number does not match')))

  assert.equal((await other.api('PUT', `/projects/${id}`, project)).status, 404) // not theirs
  const edited = await builder.api('PUT', `/projects/${id}`, { ...project, reraId: 'UPRERAPRJ654321' })
  assert.deepEqual([edited.body.project.status, edited.body.project.rejectionReason], ['in_review', null])
  await approve(mod, id)
  assert.equal((await builder.api('PUT', `/projects/${id}`, { ...project, name: 'Green Meadows Phase 2' })).body.project.status, 'in_review')
  await approve(mod, id)

  const down = await mod.api('POST', `/admin/projects/${id}/decision`, { action: 'take_down', reason: 'Bookings have closed' })
  assert.equal(down.body.project.status, 'rejected')
  assert.equal((await makeClient()('GET', `/projects/${id}`)).status, 404)
})

test('project photos are cleaned like listing photos, and deleting a project keeps its listings', async () => {
  const { default: sharp } = await import('sharp')
  const builder = await signUp('builder')
  const id = (await builder.api('POST', '/projects', project)).body.project.id
  const listing = await post(builder, { title: 'A flat' })
  await builder.api('PUT', `/projects/${id}/listings`, { propertyIds: [listing.id] })

  const photo = await sharp({ create: { width: 2400, height: 1600, channels: 3, background: '#7a9e7e' } })
    .withExif({ IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '28/1 34/1 0/1' } }).jpeg().toBuffer()
  const form = new FormData()
  form.append('images', new Blob([photo], { type: 'image/jpeg' }), 'tower.jpg')
  const cookie = (await fetch(`${base}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: builder.user.email, password: 'correct-horse-9' }) })).headers.get('set-cookie').split(';')[0]
  const up = await fetch(`${base}/projects/${id}/images`, { method: 'POST', headers: { Cookie: cookie }, body: form })
  assert.equal(up.status, 201)
  const image = (await up.json()).images[0]
  const saved = await sharp(Buffer.from(await (await fetch(base.replace('/api', '') + image.url)).arrayBuffer())).metadata()
  assert.deepEqual([saved.width, saved.exif], [1920, undefined])
  assert.equal((await builder.api('GET', '/projects/mine')).body.projects[0].coverThumb, image.thumbUrl)

  assert.equal((await builder.api('DELETE', `/projects/${id}/images/${image.id}`)).status, 200)
  assert.equal((await fetch(base.replace('/api', '') + image.url)).status, 404)
  assert.equal((await builder.api('DELETE', `/projects/${id}`)).status, 200)
  const kept = await pool.query('SELECT project_id FROM properties WHERE id = $1', [listing.id])
  assert.equal(kept.rows[0].project_id, null)
})

test('a buyer enquires about a project and it reaches the builder\'s leads', async () => {
  const builder = await signUp('builder')
  const admin = await signUp('admin')
  const id = (await builder.api('POST', '/projects', project)).body.project.id
  const buyer = await signUp('buyer')
  const ask = (who, body = { message: 'Please share the price list' }) => who.api('POST', `/projects/${id}/enquiries`, body)

  assert.equal((await makeClient()('POST', `/projects/${id}/enquiries`, { message: 'Please share the price list' })).status, 401)
  assert.equal((await ask(buyer)).status, 404) // not public yet
  await approve(admin, id)
  assert.equal((await ask(builder)).status, 400) // own project
  assert.equal((await ask(buyer, { message: 'Hi' })).status, 400)
  assert.deepEqual((await buyer.api('GET', `/projects/${id}/enquiry`)).body, { enquiredAt: null, message: null })

  testOutbox.length = 0
  assert.equal((await ask(buyer)).status, 201)
  await new Promise((resolve) => setTimeout(resolve, 100)) // the email goes out just after the answer
  assert.ok(testOutbox.some((m) => m.to === builder.user.email && m.subject.includes('Green Meadows')))
  // Asking again changes the same lead
  assert.equal((await ask(buyer, { message: 'Is a 3 BHK available?' })).status, 200)
  assert.equal((await buyer.api('GET', `/projects/${id}/enquiry`)).body.message, 'Is a 3 BHK available?')

  const leads = (await builder.api('GET', '/leads')).body.leads
  assert.equal(leads.length, 1)
  assert.equal(leads[0].property, null)
  assert.deepEqual([leads[0].project.id, leads[0].project.name, leads[0].propertyTitle], [id, 'Green Meadows', 'Green Meadows'])
  assert.equal(leads[0].message, 'Is a 3 BHK available?')
  assert.equal(leads[0].buyer.email, buyer.user.email)

  // The buyer sees it under their enquiries, linked to the project
  const mine = (await buyer.api('GET', '/me/enquiries')).body.enquiries
  assert.equal(mine.length, 1)
  assert.deepEqual([mine[0].project.id, mine[0].available, mine[0].property], [id, true, null])

  // If the project is deleted the lead stays, by name
  await builder.api('DELETE', `/projects/${id}`)
  const kept = (await builder.api('GET', '/leads')).body.leads[0]
  assert.deepEqual([kept.project, kept.propertyTitle], [null, 'Green Meadows'])
})

test('a project lists its unit types with size and price, and its payment plan', async () => {
  const builder = await signUp('builder')
  const admin = await signUp('admin')
  const made = await builder.api('POST', '/projects', {
    ...project,
    units: [
      { name: '2 BHK', area: '950', price: 6500000 },
      { name: ' 3 BHK ', area: 1400, price: '9800000' },
      { name: 'Penthouse', area: '', price: '' },
      { name: '', area: 500, price: 100 }, // an empty row from the form
    ],
    paymentPlan: '10% on booking, 80% linked to construction, 10% on possession.',
  })
  assert.equal(made.status, 201, JSON.stringify(made.body))
  assert.deepEqual(made.body.project.units, [
    { name: '2 BHK', area: 950, price: 6500000, priceDisplay: '₹65 Lakh' },
    { name: '3 BHK', area: 1400, price: 9800000, priceDisplay: '₹98 Lakh' },
    { name: 'Penthouse', area: null, price: null, priceDisplay: 'Price on request' },
  ])
  const id = made.body.project.id
  await admin.api('POST', `/admin/projects/${id}/decision`, { action: 'approve' })
  const shown = (await makeClient()('GET', `/projects/${id}`)).body.project
  assert.equal(shown.units.length, 3)
  assert.equal(shown.paymentPlan, '10% on booking, 80% linked to construction, 10% on possession.')

  // Saving again replaces the list; a project without units is fine; a nonsense price is refused
  const edited = await builder.api('PUT', `/projects/${id}`, { ...project, units: [{ name: '4 BHK', area: 2100, price: 21000000 }] })
  assert.deepEqual(edited.body.project.units.map((u) => [u.name, u.priceDisplay]), [['4 BHK', '₹2.1 Cr']])
  assert.equal(edited.body.project.paymentPlan, null)
  assert.deepEqual((await builder.api('POST', '/projects', project)).body.project.units, [])
  assert.equal((await builder.api('POST', '/projects', { ...project, units: [{ name: '2 BHK', price: -5 }] })).status, 400)
})

test('construction updates: the builder posts dated notes with progress and a photo; the public sees them newest first', async () => {
  const { default: sharp } = await import('sharp')
  const builder = await signUp('builder')
  const other = await signUp('builder')
  const admin = await signUp('admin')
  const id = (await builder.api('POST', '/projects', project)).body.project.id
  await admin.api('POST', `/admin/projects/${id}/decision`, { action: 'approve' })

  const login = async (who) => (await fetch(`${base}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: who.user.email, password: 'correct-horse-9' }) })).headers.get('set-cookie').split(';')[0]
  const send = async (cookie, fields, photo) => {
    const form = new FormData()
    Object.entries(fields).forEach(([k, v]) => form.append(k, v))
    if (photo) form.append('images', new Blob([photo], { type: 'image/jpeg' }), 'site.jpg')
    const res = await fetch(`${base}/projects/${id}/updates`, { method: 'POST', headers: { Cookie: cookie }, body: form })
    return { status: res.status, body: await res.json() }
  }
  const mine = await login(builder)

  // Only the project's own builder posts; the note is needed and progress is a percentage
  assert.equal((await send(await login(other), { note: 'Tower A reached the 5th floor' })).status, 404)
  assert.equal((await send(mine, { note: 'ok' })).status, 400)
  assert.equal((await send(mine, { note: 'Tower A reached the 5th floor', progress: '140' })).status, 400)

  const first = await send(mine, { note: 'Foundation work is complete.', progress: '15' })
  assert.equal(first.status, 201, JSON.stringify(first.body))
  assert.equal(first.body.update.progress, 15)
  assert.equal(first.body.update.image, null)
  const photo = await sharp({ create: { width: 1600, height: 1000, channels: 3, background: '#7a9e7e' } }).jpeg().toBuffer()
  const second = await send(mine, { note: 'Tower A reached the 5th floor.', progress: '' }, photo)
  assert.equal(second.status, 201, JSON.stringify(second.body))
  assert.equal(second.body.update.progress, null)
  assert.match(second.body.update.image, /^\/uploads\/properties\/.+\.jpg$/)

  const shown = (await makeClient()('GET', `/projects/${id}`)).body.updates
  assert.deepEqual(shown.map((u) => u.note), ['Tower A reached the 5th floor.', 'Foundation work is complete.'])
  assert.ok(shown[0].at)

  // Another builder cannot delete it; the team and the owner can
  assert.equal((await other.api('DELETE', `/projects/${id}/updates/${shown[0].id}`)).status, 404)
  assert.equal((await admin.api('DELETE', `/projects/${id}/updates/${shown[0].id}`)).status, 200)
  assert.equal((await builder.api('DELETE', `/projects/${id}/updates/${shown[1].id}`)).status, 200)
  assert.deepEqual((await makeClient()('GET', `/projects/${id}`)).body.updates, [])
})

test('brochure: a PDF kept out of public reach, given after sign-in, and each download is a lead', async () => {
  const builder = await signUp('builder')
  const other = await signUp('builder')
  const admin = await signUp('admin')
  const buyer = await signUp('buyer')
  const id = (await builder.api('POST', '/projects', project)).body.project.id
  await admin.api('POST', `/admin/projects/${id}/decision`, { action: 'approve' })
  const login = async (who) => (await fetch(`${base}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: who.user.email, password: 'correct-horse-9' }) })).headers.get('set-cookie').split(';')[0]
  const upload = async (cookie, bytes, name = 'file.pdf') => {
    const form = new FormData()
    form.append('brochure', new Blob([bytes], { type: 'application/pdf' }), name)
    const res = await fetch(`${base}/projects/${id}/brochure`, { method: 'POST', headers: { Cookie: cookie }, body: form })
    return { status: res.status, body: await res.json() }
  }
  const pdf = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n')
  const mine = await login(builder)

  assert.equal((await makeClient()('GET', `/projects/${id}`)).body.project.hasBrochure, false)
  // Only the project's builder uploads, and only a real PDF whatever the file is called
  assert.equal((await upload(await login(other), pdf)).status, 404)
  assert.equal((await upload(mine, Buffer.from('<html><script>alert(1)</script></html>'), 'brochure.pdf')).body.error.code, 'invalid_file')
  const up = await upload(mine, pdf, '../../evil name.pdf')
  assert.equal(up.status, 201, JSON.stringify(up.body))
  assert.equal(up.body.brochureName, 'Green-Meadows-brochure.pdf')

  // The public sees that there is one, but gets no address for it and cannot fetch it without signing in
  const shown = (await makeClient()('GET', `/projects/${id}`)).body.project
  assert.equal(shown.hasBrochure, true)
  assert.equal(JSON.stringify(shown).includes('.pdf"') && !JSON.stringify(shown).includes('Green-Meadows-brochure.pdf'), false)
  assert.equal(JSON.stringify(shown).includes('brochure_file'), false)
  assert.equal((await fetch(`${base}/projects/${id}/brochure`)).status, 401)

  // A signed-in buyer downloads it: the file arrives as a download and the builder gets a lead
  const got = await fetch(`${base}/projects/${id}/brochure`, { headers: { Cookie: await login(buyer) } })
  assert.equal(got.status, 200)
  assert.match(got.headers.get('content-disposition'), /attachment; filename="?Green-Meadows-brochure\.pdf"?/)
  assert.equal(Buffer.from(await got.arrayBuffer()).equals(pdf), true)
  let leads = (await builder.api('GET', '/leads')).body.leads
  assert.equal(leads.length, 1)
  assert.ok(leads[0].brochureAt)
  assert.equal(leads[0].project.name, 'Green Meadows')
  // A second download is the same lead; the builder's own download is not a lead
  await fetch(`${base}/projects/${id}/brochure`, { headers: { Cookie: await login(buyer) } })
  assert.equal((await fetch(`${base}/projects/${id}/brochure`, { headers: { Cookie: mine } })).status, 200)
  assert.equal((await builder.api('GET', '/leads')).body.leads.length, 1)

  // A blocked person gets nothing; after removal nobody does
  await builder.api('POST', `/leads/${leads[0].id}/block`)
  assert.equal((await fetch(`${base}/projects/${id}/brochure`, { headers: { Cookie: await login(buyer) } })).status, 403)
  await builder.api('DELETE', `/leads/${leads[0].id}/block`)
  assert.equal((await builder.api('DELETE', `/projects/${id}/brochure`)).body.hasBrochure, false)
  assert.equal((await fetch(`${base}/projects/${id}/brochure`, { headers: { Cookie: await login(buyer) } })).status, 404)
})
