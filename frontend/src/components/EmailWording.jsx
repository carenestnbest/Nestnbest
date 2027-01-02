import React, { useEffect, useRef, useState } from 'react'
import { CheckCircle2, AlertCircle, ChevronLeft, ChevronRight } from 'lucide-react'
import api from '../lib/api'

const NAVY = '#193C06'
const BLUE = '#1E88E5'
const input = 'w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#1E88E5]'
const when = (iso) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
// The order of the headings in the list
const GROUP_ORDER = ['Listings', 'Leads and messages', 'Visits', 'Alerts and requests', 'Reviews', 'Account', 'Other']
// The wording with made-up values in place of the words in curly brackets
const filled = (template, text) => text.replace(/\{([a-zA-Z]+)\}/g, (whole, word) => template.sample[word] ?? whole)

// Admin → Emails: change the wording of the main emails without a developer
const EmailWording = () => {
  const [templates, setTemplates] = useState(null)
  const [openKey, setOpenKey] = useState(null)
  const [form, setForm] = useState({ subject: '', body: '' })
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const bodyBox = useRef(null)

  useEffect(() => {
    api.get('/admin/email-templates').then((data) => setTemplates(data.templates)).catch((err) => setError(err.message))
  }, [])

  const template = templates?.find((t) => t.key === openKey) || null
  const open = (t) => {
    setOpenKey(t.key)
    setForm({ subject: t.subject, body: t.body })
    setError('')
    setFieldErrors({})
    setNotice('')
  }
  const set = (key, value) => {
    setForm((f) => ({ ...f, [key]: value }))
    setFieldErrors((e) => ({ ...e, [key]: undefined }))
    setNotice('')
  }
  const put = (t) => setTemplates((list) => list.map((item) => (item.key === t.key ? t : item)))

  // Puts {word} where the cursor is in the email text
  const insert = (word) => {
    const box = bodyBox.current
    const at = box ? box.selectionStart : form.body.length
    const end = box ? box.selectionEnd : form.body.length
    set('body', `${form.body.slice(0, at)}{${word}}${form.body.slice(end)}`)
    if (box) requestAnimationFrame(() => { box.focus(); box.setSelectionRange(at + word.length + 2, at + word.length + 2) })
  }

  const run = async (work) => {
    setBusy(true)
    setError('')
    setFieldErrors({})
    setNotice('')
    try {
      const data = await work()
      put(data.template)
      setForm({ subject: data.template.subject, body: data.template.body })
      setNotice(data.message)
    } catch (err) {
      setError(err.message)
      setFieldErrors(Object.fromEntries((err.fields || []).map((f) => [f.field, f.message])))
    } finally {
      setBusy(false)
    }
  }
  const save = (event) => {
    event.preventDefault()
    run(() => api.put(`/admin/email-templates/${template.key}`, form))
  }
  const reset = () => {
    if (window.confirm('Go back to the original wording of this email?')) run(() => api.delete(`/admin/email-templates/${template.key}`))
  }

  const changed = template && (form.subject !== template.subject || form.body !== template.body)

  return (
    <>
      <div className="mb-6">
        <h1 className="text-2xl sm:text-3xl font-bold" style={{ color: NAVY }}>Emails</h1>
        <p className="text-slate-500 mt-1">Change the wording of the main emails the website sends. Words in curly brackets, like {'{name}'}, are filled in for each person.</p>
      </div>

      {error && !Object.values(fieldErrors).some(Boolean) && (
        <div className="mb-4 flex items-start gap-2 rounded-xl bg-red-50 border border-red-100 text-red-700 text-sm px-4 py-3"><AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />{error}</div>
      )}
      {notice && (
        <div className="mb-4 flex items-start gap-2 rounded-xl bg-emerald-50 border border-emerald-100 text-emerald-700 text-sm px-4 py-3"><CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />{notice}</div>
      )}

      {!templates ? (
        !error && <p className="text-slate-500 text-sm">Loading…</p>
      ) : !template ? (
        <div className="max-w-3xl space-y-6">
          {[...new Set(templates.map((t) => t.group))].sort((a, b) => GROUP_ORDER.indexOf(a) - GROUP_ORDER.indexOf(b)).map((group) => (
        <section key={group}>
        <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500 mb-2">{group}</h2>
        <ul className="bg-white rounded-2xl border border-slate-100 shadow-sm divide-y divide-slate-100">
          {templates.filter((t) => t.group === group).map((t) => (
            <li key={t.key}>
              <button type="button" onClick={() => open(t)} className="w-full flex items-center gap-3 px-5 py-4 text-left hover:bg-slate-50">
                <span className="flex-1 min-w-0">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-800">{t.name}</span>
                    {t.changed && <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-xs font-semibold">Changed</span>}
                  </span>
                  <span className="block text-sm text-slate-500 mt-0.5">{t.when}</span>
                </span>
                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
              </button>
            </li>
          ))}
        </ul>
        </section>
          ))}
        </div>
      ) : (
        <div className="max-w-5xl">
          <button type="button" onClick={() => { setOpenKey(null); setNotice(''); setError('') }} className="inline-flex items-center gap-1 text-sm font-semibold mb-4 hover:underline" style={{ color: BLUE }}>
            <ChevronLeft className="w-4 h-4" />All emails
          </button>
          <div className="grid lg:grid-cols-2 gap-6 items-start">
            <form onSubmit={save} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 sm:p-6 space-y-5">
              <div>
                <h2 className="text-lg font-bold" style={{ color: NAVY }}>{template.name}</h2>
                <p className="text-sm text-slate-500 mt-0.5">{template.when}</p>
              </div>
              <div>
                <label htmlFor="mail-subject" className="block text-sm font-semibold text-slate-700 mb-1.5">Subject</label>
                <input id="mail-subject" maxLength={150} value={form.subject} onChange={(e) => set('subject', e.target.value)} className={input} />
                {fieldErrors.subject && <p className="text-xs text-red-600 mt-1">{fieldErrors.subject}</p>}
              </div>
              <div>
                <label htmlFor="mail-body" className="block text-sm font-semibold text-slate-700 mb-1.5">Email</label>
                <textarea id="mail-body" ref={bodyBox} rows={12} maxLength={2000} value={form.body} onChange={(e) => set('body', e.target.value)} className={`${input} leading-relaxed`} />
                {fieldErrors.body && <p className="text-xs text-red-600 mt-1">{fieldErrors.body}</p>}
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-700 mb-1.5">Words you can use</p>
                <ul className="space-y-1.5">
                  {template.fields.map((f) => (
                    <li key={f.word} className="flex flex-wrap items-center gap-2 text-sm">
                      <button type="button" onClick={() => insert(f.word)} title="Put it in the email" className="px-2 py-0.5 rounded-lg bg-slate-100 hover:bg-slate-200 font-mono text-xs text-slate-800">{`{${f.word}}`}</button>
                      <span className="text-slate-500">{f.meaning}{f.required && <span className="text-amber-700 font-medium"> (must stay in the email)</span>}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <button type="submit" disabled={busy || !changed} className="px-6 py-2.5 rounded-xl text-white text-sm font-semibold disabled:opacity-50" style={{ backgroundColor: NAVY }}>
                  {busy ? 'Saving…' : 'Save wording'}
                </button>
                {template.changed && <button type="button" onClick={reset} disabled={busy} className="text-sm font-semibold text-slate-600 hover:underline">Back to the original wording</button>}
              </div>
              {template.updatedAt && <p className="text-xs text-slate-400">Last changed {when(template.updatedAt)}</p>}
            </form>

            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 sm:p-6">
              <p className="text-sm font-semibold text-slate-700">Preview</p>
              <p className="text-xs text-slate-500 mt-0.5 mb-4">With made-up details, as the person will read it.</p>
              <p className="text-xs text-slate-400">Subject</p>
              <p className="font-semibold text-slate-800 break-words">{filled(template, form.subject) || '(no subject)'}</p>
              <p className="text-xs text-slate-400 mt-4">Email</p>
              <p className="text-sm text-slate-700 whitespace-pre-wrap break-words leading-relaxed">{filled(template, form.body)}</p>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

export default EmailWording
