import React, { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { Building2, Plus, Pencil, Trash2, ExternalLink, AlertCircle, CheckCircle2, ImageOff, ArrowLeft, X, Upload, HardHat } from 'lucide-react'
import { ProjectUpdatesManager } from './ProjectUpdates'
import api, { fileUrl } from '../lib/api'
import { projectLink } from '../lib/search'
import { useLocations } from '../lib/locations'
import { usePincode } from '../lib/usePincode'

const NAVY = '#193C06'
const BLUE = '#1E88E5'
const STAGES = ['New Launch', 'Under Construction', 'Ready to Move']
const AMENITIES = [
  'Gym', 'Swimming Pool', 'Club House', 'Lift/Elevator', 'Power Backup', '24/7 Security', 'CCTV', 'Park/Garden',
  "Children's Play Area", 'Jogging Track', 'Sports Courts', 'Community Hall', 'Covered Parking', 'Visitor Parking',
  'Rainwater Harvesting', 'Shopping Complex',
]
const STATUS = {
  in_review: { label: 'In review', className: 'bg-amber-100 text-amber-700' },
  live: { label: 'Live', className: 'bg-emerald-100 text-emerald-700' },
  rejected: { label: 'Not approved', className: 'bg-red-100 text-red-700' },
}
const MAX_PHOTOS = 12
const FIELD = 'w-full px-4 py-3 rounded-xl border border-slate-200 bg-white text-sm text-slate-700 outline-none focus:border-[#1E88E5] focus:ring-2 focus:ring-[#1E88E5]/20'
const LABEL = 'block text-xs font-semibold text-slate-500 mb-1.5'

// Prices are typed as "65 Lakh" or "1.4 Crore" and stored in rupees
const UNITS = { Lakh: 100_000, Crore: 10_000_000 }
const splitPrice = (rupees) => {
  if (!rupees) return { value: '', unit: 'Lakh' }
  const unit = rupees >= UNITS.Crore ? 'Crore' : 'Lakh'
  return { value: String(Number((rupees / UNITS[unit]).toFixed(2))), unit }
}
const joinPrice = ({ value, unit }) => (value === '' ? null : Math.round(Number(value) * UNITS[unit]))

const EMPTY = {
  name: '', builderName: '', description: '', city: '', locality: '', address: '', pincode: '', stage: 'Under Construction',
  possession: '', reraId: '', totalTowers: '', totalUnits: '', landArea: '', unitTypes: '', amenities: [],
}

const Field = ({ label, required, children }) => (
  <div>
    <label className={LABEL}>{label}{required && <span className="text-red-500"> *</span>}{children}</label>
  </div>
)

const ProjectForm = ({ project, listings, onDone, onCancel }) => {
  const { popularCities, localitiesOf } = useLocations()
  const [form, setForm] = useState(() => (project ? { ...EMPTY, ...Object.fromEntries(Object.keys(EMPTY).map((k) => [k, project[k] ?? EMPTY[k]])) } : EMPTY))
  // Unit types with size and price: one row each, with an empty row ready to fill in
  const [units, setUnits] = useState(() => [...(project?.units || []).map((u) => ({ name: u.name, area: u.area ?? '', price: u.price ?? '' })), { name: '', area: '', price: '' }])
  const setUnit = (index, field, value) => setUnits((rows) => rows.map((row, i) => (i === index ? { ...row, [field]: value } : row)))
  const [paymentPlan, setPaymentPlan] = useState(project?.paymentPlan || '')
  // A newly chosen brochure file, or a request to remove the one already uploaded
  const [brochure, setBrochure] = useState({ file: null, remove: false })
  const chooseBrochure = (event) => {
    const file = event.target.files[0]
    event.target.value = ''
    if (!file) return
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) return setError('The brochure must be a PDF file.')
    if (file.size > 10 * 1024 * 1024) return setError('The brochure must be 10 MB or smaller.')
    setError('')
    setBrochure({ file, remove: false })
  }
  const [priceMin, setPriceMin] = useState(() => splitPrice(project?.priceMin))
  const [priceMax, setPriceMax] = useState(() => splitPrice(project?.priceMax))
  const [attached, setAttached] = useState(() => listings.filter((l) => project && l.projectId === project.id).map((l) => l.id))
  const [photos, setPhotos] = useState(project?.images || []) // already saved
  const [newPhotos, setNewPhotos] = useState([]) // chosen now, uploaded on save
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }))
  // Typing the PIN code fills in the city; the lister can still change it
  const pin = usePincode((found) => setForm((f) => ({ ...f, city: found.city || f.city })))
  const toggleAmenity = (name) => setForm((f) => ({ ...f, amenities: f.amenities.includes(name) ? f.amenities.filter((a) => a !== name) : [...f.amenities, name] }))
  const choosePhotos = (e) => {
    const room = MAX_PHOTOS - photos.length - newPhotos.length
    const files = [...e.target.files].slice(0, Math.max(0, room))
    setNewPhotos((current) => [...current, ...files.map((file) => ({ file, preview: URL.createObjectURL(file) }))])
    e.target.value = ''
  }
  const removeSaved = async (photo) => {
    setError('')
    try {
      await api.delete(`/projects/${project.id}/images/${photo.id}`)
      setPhotos((current) => current.filter((p) => p.id !== photo.id))
    } catch (err) {
      setError(err.message)
    }
  }

  const save = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const body = {
        ...form, priceMin: joinPrice(priceMin), priceMax: joinPrice(priceMax), totalTowers: form.totalTowers || null, totalUnits: form.totalUnits || null,
        units: units.filter((u) => u.name.trim()).map((u) => ({ name: u.name, area: u.area || null, price: u.price || null })),
        paymentPlan,
      }
      const saved = project ? (await api.put(`/projects/${project.id}`, body)).project : (await api.post('/projects', body)).project
      await api.put(`/projects/${saved.id}/listings`, { propertyIds: attached })
      if (newPhotos.length > 0) {
        const data = new FormData()
        newPhotos.forEach(({ file }) => data.append('images', file))
        await api.post(`/projects/${saved.id}/images`, data)
      }
      // The brochure: a new file replaces the old one; "Remove" takes it away
      if (brochure.file) {
        const data = new FormData()
        data.append('brochure', brochure.file)
        await api.post(`/projects/${saved.id}/brochure`, data)
      } else if (brochure.remove && project?.hasBrochure) {
        await api.delete(`/projects/${saved.id}/brochure`)
      }
      onDone(project ? 'Your changes were saved. The project is in review and will be live again once our team approves it.' : 'Your project was sent for review. It will be public once our team approves it.')
    } catch (err) {
      setError(err.message)
      setBusy(false)
      window.scrollTo(0, 0)
    }
  }

  const priceInput = (label, state, setState) => (
    <div>
      <span className={LABEL}>{label}</span>
      <div className="flex gap-2">
        <input type="number" min="0" step="0.01" value={state.value} onChange={(e) => setState({ ...state, value: e.target.value })} aria-label={label} placeholder="E.g., 65" className={`${FIELD} min-w-0`} />
        <select value={state.unit} onChange={(e) => setState({ ...state, unit: e.target.value })} aria-label={`${label} unit`} className={`${FIELD.replace('w-full ', '')} w-28 flex-shrink-0`}>
          <option>Lakh</option>
          <option>Crore</option>
        </select>
      </div>
    </div>
  )

  return (
    <form onSubmit={save} className="space-y-6">
      <button type="button" onClick={onCancel} className="flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-slate-900">
        <ArrowLeft size={16} />
        Back to my projects
      </button>
      <h1 className="text-2xl sm:text-3xl font-bold" style={{ color: NAVY }}>{project ? 'Edit project' : 'New project'}</h1>

      {project?.status === 'live' && (
        <div className="flex items-start gap-3 px-5 py-4 rounded-2xl border border-amber-200 bg-amber-50 text-amber-800 text-sm font-medium">
          <AlertCircle size={18} className="flex-shrink-0 mt-0.5" />
          This project is live. After you save changes it is hidden until our team approves it again.
        </div>
      )}
      {error && (
        <div role="alert" className="flex items-start gap-3 px-5 py-4 rounded-2xl border border-red-200 bg-red-50 text-red-700 text-sm font-medium">
          <AlertCircle size={18} className="flex-shrink-0 mt-0.5" />
          {error}
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 sm:p-6 space-y-4">
        <h2 className="font-bold" style={{ color: NAVY }}>Project</h2>
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Project name" required><input className={`${FIELD} mt-1.5`} value={form.name} onChange={set('name')} required minLength={3} maxLength={120} placeholder="E.g., Green Meadows" /></Field>
          <Field label="Builder or developer" required><input className={`${FIELD} mt-1.5`} value={form.builderName} onChange={set('builderName')} required minLength={2} maxLength={120} placeholder="E.g., Sunrise Developers" /></Field>
          <Field label="Stage" required>
            <select className={`${FIELD} mt-1.5`} value={form.stage} onChange={set('stage')}>{STAGES.map((s) => <option key={s}>{s}</option>)}</select>
          </Field>
          <Field label="Possession"><input className={`${FIELD} mt-1.5`} value={form.possession} onChange={set('possession')} maxLength={60} placeholder="E.g., December 2027" /></Field>
          <Field label="RERA number"><input className={`${FIELD} mt-1.5`} value={form.reraId} onChange={set('reraId')} maxLength={60} placeholder="E.g., UPRERAPRJ123456" /></Field>
          <Field label="Unit types"><input className={`${FIELD} mt-1.5`} value={form.unitTypes} onChange={set('unitTypes')} maxLength={120} placeholder="E.g., 2, 3 and 4 BHK" /></Field>
          <Field label="Towers"><input type="number" min="0" className={`${FIELD} mt-1.5`} value={form.totalTowers ?? ''} onChange={set('totalTowers')} placeholder="E.g., 6" /></Field>
          <Field label="Total units"><input type="number" min="0" className={`${FIELD} mt-1.5`} value={form.totalUnits ?? ''} onChange={set('totalUnits')} placeholder="E.g., 480" /></Field>
          <Field label="Land area"><input className={`${FIELD} mt-1.5`} value={form.landArea} onChange={set('landArea')} maxLength={60} placeholder="E.g., 5 acres" /></Field>
        </div>
        <div className="grid sm:grid-cols-2 gap-4">
          {priceInput('Starting price', priceMin, setPriceMin)}
          {priceInput('Highest price', priceMax, setPriceMax)}
        </div>
        <Field label="About the project"><textarea className={`${FIELD} mt-1.5`} rows={5} value={form.description} onChange={set('description')} maxLength={4000} placeholder="Location advantages, design, what makes it different" /></Field>
      </div>

      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 sm:p-6">
        <h3 className="font-bold" style={{ color: NAVY }}>Unit types and prices</h3>
        <p className="text-sm text-slate-500 mt-1 mb-4">One row for each kind of unit, for example 2 BHK, 950 sq.ft, 6500000. Leave the price empty to show "Price on request".</p>
        <div className="space-y-3">
          {units.map((unit, index) => (
            <div key={index} className="grid grid-cols-2 sm:grid-cols-[1fr_9rem_11rem_auto] gap-2 items-center">
              <input className={`${FIELD} col-span-2 sm:col-span-1`} value={unit.name} onChange={(e) => setUnit(index, 'name', e.target.value)} maxLength={40} placeholder="Unit type, e.g. 2 BHK" aria-label={`Unit type ${index + 1}`} />
              <input type="number" min="0" className={FIELD} value={unit.area} onChange={(e) => setUnit(index, 'area', e.target.value)} placeholder="Size (sq.ft)" aria-label={`Size of unit type ${index + 1} in square feet`} />
              <input type="number" min="0" className={FIELD} value={unit.price} onChange={(e) => setUnit(index, 'price', e.target.value)} placeholder="Price in ₹" aria-label={`Price of unit type ${index + 1} in rupees`} />
              <button type="button" onClick={() => setUnits((rows) => (rows.length > 1 ? rows.filter((_, i) => i !== index) : [{ name: '', area: '', price: '' }]))}
                className="col-span-2 sm:col-span-1 justify-self-start px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50" aria-label={`Remove unit type ${index + 1}`}>Remove</button>
            </div>
          ))}
        </div>
        {units.length < 30 && (
          <button type="button" onClick={() => setUnits((rows) => [...rows, { name: '', area: '', price: '' }])} className="mt-3 text-sm font-semibold text-[#1E88E5] hover:underline">+ Add another unit type</button>
        )}
        <div className="mt-5">
          <Field label="Payment plan">
            <textarea className={`${FIELD} mt-1.5`} rows={3} value={paymentPlan} onChange={(e) => setPaymentPlan(e.target.value)} maxLength={1500} placeholder="E.g., 10% on booking, 80% linked to construction stages, 10% on possession." />
          </Field>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 sm:p-6 space-y-4">
        <h2 className="font-bold" style={{ color: NAVY }}>Location</h2>
        <div className="grid sm:grid-cols-3 gap-4">
          <Field label="PIN code">
            <input
              className={`${FIELD} mt-1.5`}
              value={form.pincode}
              onChange={(e) => { set('pincode')(e); pin.check(e.target.value) }}
              inputMode="numeric"
              maxLength={6}
              pattern="[1-9][0-9]{5}"
              title="6-digit PIN code"
              placeholder="E.g., 201310"
            />
          </Field>
          <Field label="City" required>
            <input className={`${FIELD} mt-1.5`} list="project-cities" value={form.city} onChange={set('city')} required minLength={2} maxLength={60} placeholder="E.g., Noida" />
            <datalist id="project-cities">{popularCities.map((c) => <option key={c.name} value={c.name} />)}</datalist>
          </Field>
          <Field label="Locality">
            <input className={`${FIELD} mt-1.5`} list="project-localities" value={form.locality} onChange={set('locality')} maxLength={120} placeholder="E.g., Sector 150" />
            <datalist id="project-localities">{[...new Set([...pin.localities, ...localitiesOf(form.city)])].map((o) => <option key={o} value={o} />)}</datalist>
          </Field>
        </div>
        {pin.note && (
          <p role="status" className={`-mt-1 text-xs font-medium ${pin.note.kind === 'ok' ? 'text-emerald-700' : pin.note.kind === 'warn' ? 'text-amber-700' : 'text-slate-500'}`}>
            {pin.note.text}
          </p>
        )}
        <Field label="Address"><input className={`${FIELD} mt-1.5`} value={form.address} onChange={set('address')} maxLength={300} placeholder="Plot number, road, landmark" /></Field>
      </div>

      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 sm:p-6">
        <h2 className="font-bold mb-4" style={{ color: NAVY }}>Amenities</h2>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
          {AMENITIES.map((name) => (
            <label key={name} className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
              <input type="checkbox" checked={form.amenities.includes(name)} onChange={() => toggleAmenity(name)} className="w-4 h-4 accent-[#193C06]" />
              {name}
            </label>
          ))}
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 sm:p-6">
        <h2 className="font-bold" style={{ color: NAVY }}>Brochure</h2>
        <p className="text-sm text-slate-500 mt-1 mb-4">One PDF, up to 10 MB. Visitors sign in to download it, and each person who does appears in your Leads.</p>
        <div className="flex flex-wrap items-center gap-3">
          {brochure.file ? (
            <span className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-100 text-sm text-slate-700 max-w-full"><span className="truncate max-w-[14rem]">{brochure.file.name}</span> (new)</span>
          ) : project?.hasBrochure && !brochure.remove ? (
            <span className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-100 text-sm font-medium text-emerald-700"><CheckCircle2 size={14} /> A brochure is uploaded</span>
          ) : (
            <span className="text-sm text-slate-500">No brochure yet.</span>
          )}
          <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
            <Upload size={14} /> {project?.hasBrochure || brochure.file ? 'Choose another PDF' : 'Choose a PDF'}
            <input type="file" accept="application/pdf,.pdf" className="hidden" onChange={chooseBrochure} />
          </label>
          {(brochure.file || (project?.hasBrochure && !brochure.remove)) && (
            <button type="button" onClick={() => setBrochure({ file: null, remove: true })} className="text-sm font-semibold text-red-600 hover:underline">Remove</button>
          )}
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 sm:p-6">
        <h2 className="font-bold" style={{ color: NAVY }}>Photos</h2>
        <p className="text-sm text-slate-500 mt-1 mb-4">Up to {MAX_PHOTOS} photos: elevation, site, sample flat, amenities. The first one is the cover.</p>
        <div className="flex flex-wrap gap-3">
          {photos.map((photo) => (
            <div key={photo.id} className="relative w-28 h-24 rounded-xl overflow-hidden bg-slate-100">
              <img src={fileUrl(photo.thumbUrl || photo.url)} alt="" className="w-full h-full object-cover" />
              <button type="button" onClick={() => removeSaved(photo)} aria-label="Remove photo" className="absolute top-1 right-1 w-6 h-6 rounded-full bg-white/95 shadow flex items-center justify-center text-slate-600 hover:text-red-600"><X size={13} /></button>
            </div>
          ))}
          {newPhotos.map((photo, i) => (
            <div key={photo.preview} className="relative w-28 h-24 rounded-xl overflow-hidden bg-slate-100 ring-2 ring-[#1E88E5]">
              <img src={photo.preview} alt="" className="w-full h-full object-cover" />
              <button type="button" onClick={() => setNewPhotos((current) => current.filter((_, n) => n !== i))} aria-label="Remove photo" className="absolute top-1 right-1 w-6 h-6 rounded-full bg-white/95 shadow flex items-center justify-center text-slate-600 hover:text-red-600"><X size={13} /></button>
            </div>
          ))}
          {photos.length + newPhotos.length < MAX_PHOTOS && (
            <label className="w-28 h-24 rounded-xl border-2 border-dashed border-slate-300 flex flex-col items-center justify-center gap-1 text-xs font-semibold text-slate-500 cursor-pointer hover:border-[#1E88E5] hover:text-[#1E88E5]">
              <Upload size={18} />
              Add photos
              <input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={choosePhotos} className="hidden" />
            </label>
          )}
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 sm:p-6">
        <h2 className="font-bold" style={{ color: NAVY }}>Units in this project</h2>
        <p className="text-sm text-slate-500 mt-1 mb-4">Tick the listings of yours that belong to this project. Live ones are shown on the project page.</p>
        {listings.length === 0 ? (
          <p className="text-sm text-slate-500">You have no listings yet. <Link to="/post-property" className="font-semibold underline" style={{ color: BLUE }}>Post a property</Link>, then come back and tick it here.</p>
        ) : (
          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {listings.map((l) => {
              const elsewhere = l.projectId && l.projectId !== project?.id
              return (
                <label key={l.id} className="flex items-center gap-3 px-4 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-700 cursor-pointer">
                  <input type="checkbox" checked={attached.includes(l.id)} onChange={() => setAttached((current) => (current.includes(l.id) ? current.filter((x) => x !== l.id) : [...current, l.id]))} className="w-4 h-4 accent-[#193C06] flex-shrink-0" />
                  <span className="min-w-0 flex-1 truncate">{l.title}</span>
                  {elsewhere && <span className="text-[11px] text-amber-700 whitespace-nowrap">in another project</span>}
                  <span className="text-[11px] font-semibold text-slate-400 capitalize whitespace-nowrap">{l.status.replace('_', ' ')}</span>
                </label>
              )
            })}
          </div>
        )}
      </div>

      <div className="flex flex-wrap justify-end gap-3">
        <button type="button" onClick={onCancel} disabled={busy} className="px-6 py-3 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50">Cancel</button>
        <button type="submit" disabled={busy} className="px-6 py-3 rounded-xl text-white text-sm font-semibold disabled:opacity-60" style={{ backgroundColor: NAVY }}>
          {busy ? 'Saving...' : project ? 'Save changes' : 'Send for review'}
        </button>
      </div>
    </form>
  )
}

// The lister's own projects, on the dashboard
const ProjectsManager = () => {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [editing, setEditing] = useState(null) // null = list, 'new' = empty form, or a project
  const [updatesFor, setUpdatesFor] = useState(null) // the project whose construction updates are open
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let cancelled = false
    api
      .get('/projects/mine')
      .then((res) => { if (!cancelled) { setData(res); setError('') } })
      .catch((err) => { if (!cancelled) setError(err.message) })
    return () => { cancelled = true }
  }, [reload])

  const remove = async (project) => {
    if (!window.confirm(`Delete the project "${project.name}"? Its listings stay; they just no longer belong to a project.`)) return
    try {
      await api.delete(`/projects/${project.id}`)
      setNotice('The project was deleted.')
      setReload((n) => n + 1)
    } catch (err) {
      setError(err.message)
    }
  }

  if (editing && data) {
    return (
      <ProjectForm
        key={editing === 'new' ? 'new' : editing.id}
        project={editing === 'new' ? null : editing}
        listings={data.listings}
        onCancel={() => setEditing(null)}
        onDone={(message) => { setEditing(null); setNotice(message); setReload((n) => n + 1); window.scrollTo(0, 0) }}
      />
    )
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold" style={{ color: NAVY }}>Projects</h1>
          <p className="text-slate-500 mt-1">A page for each of your projects, with its units grouped together</p>
        </div>
        <button onClick={() => { setNotice(''); setEditing('new') }} className="flex items-center gap-2 px-5 py-3 rounded-xl text-white text-sm font-semibold" style={{ backgroundColor: NAVY }}>
          <Plus size={16} />
          New project
        </button>
      </div>

      {notice && (
        <div role="status" className="flex items-center gap-2 px-5 py-4 mb-6 rounded-2xl border border-emerald-200 bg-emerald-50 text-emerald-800 text-sm font-medium">
          <CheckCircle2 size={16} className="flex-shrink-0" />
          {notice}
        </div>
      )}
      {error && (
        <div role="alert" className="flex items-start gap-2 px-5 py-4 mb-6 rounded-2xl border border-red-200 bg-red-50 text-red-700 text-sm font-medium">
          <AlertCircle size={16} className="flex-shrink-0 mt-0.5" />
          {error}
        </div>
      )}
      {!data && !error && <div className="h-40 rounded-2xl bg-slate-100 animate-pulse" />}

      <div className="space-y-4">
        {data?.projects.map((p) => (
          <div key={p.id} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 sm:p-5 flex flex-col sm:flex-row gap-4">
            <div className="w-full sm:w-44 h-36 sm:h-28 rounded-xl overflow-hidden bg-slate-100 flex-shrink-0 flex items-center justify-center text-slate-400">
              {p.coverThumb ? <img src={fileUrl(p.coverThumb)} alt={p.name} className="w-full h-full object-cover" /> : <ImageOff size={24} />}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-bold text-lg break-words" style={{ color: NAVY }}>{p.name}</h3>
                <span className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${STATUS[p.status].className}`}>{STATUS[p.status].label}</span>
              </div>
              <p className="text-sm text-slate-500 mt-0.5">{[p.builderName, p.location, p.priceDisplay].filter(Boolean).join(' · ')}</p>
              <p className="text-sm text-slate-500 mt-0.5">{p.listingCount} live {p.listingCount === 1 ? 'unit' : 'units'} · {p.images.length} {p.images.length === 1 ? 'photo' : 'photos'}</p>
              {p.status === 'rejected' && p.rejectionReason && (
                <p className="mt-2 px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700"><span className="font-semibold">Not approved:</span> {p.rejectionReason}</p>
              )}
              <div className="flex flex-wrap gap-2 mt-3">
                <Link to={projectLink(p)} className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                  <ExternalLink size={14} />
                  {p.status === 'live' ? 'View page' : 'Preview'}
                </Link>
                <button onClick={() => { setNotice(''); setEditing(p) }} className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                  <Pencil size={14} />
                  Edit
                </button>
                <button onClick={() => setUpdatesFor((open) => (open === p.id ? null : p.id))} aria-expanded={updatesFor === p.id} className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                  <HardHat size={14} />
                  Construction updates
                </button>
                <button onClick={() => remove(p)} className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-red-200 text-sm font-semibold text-red-600 hover:bg-red-50">
                  <Trash2 size={14} />
                  Delete
                </button>
              </div>
              {updatesFor === p.id && <ProjectUpdatesManager projectId={p.id} live={p.status === 'live'} />}
            </div>
          </div>
        ))}
      </div>

      {data && data.projects.length === 0 && (
        <div className="text-center py-16 bg-white rounded-2xl border border-slate-100 shadow-sm px-6">
          <Building2 size={56} className="mx-auto text-slate-300 mb-4" />
          <h3 className="text-xl font-semibold text-slate-600 mb-2">No projects yet</h3>
          <p className="text-slate-400 max-w-md mx-auto">Create a page for your project, add photos and tick the units that belong to it. Buyers find it under New Projects.</p>
        </div>
      )}
    </div>
  )
}

export default ProjectsManager
