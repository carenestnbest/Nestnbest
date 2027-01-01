import React, { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Upload, CheckCircle2, AlertCircle, FileSpreadsheet } from 'lucide-react'
import api from '../lib/api'
import DownloadButton from './DownloadButton'

const NAVY = '#193C06'
const STEPS = [
  'Download the template and open it in Excel or Google Sheets.',
  'Fill one listing on each line. Keep the first line (the column names) as it is. You can delete the two example lines.',
  'Save it as "CSV (Comma delimited)" and choose that file here.',
  'We check every line and show you what is ready. The ready ones are added as drafts.',
  'Open each draft from "My Listings", add photos, and submit it for review.',
]

// Dashboard → Bulk upload: many listings from one spreadsheet file (builders and consultants)
const BulkUpload = ({ onAdded }) => {
  const [file, setFile] = useState(null)   // { name, csv }
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const picker = useRef(null)

  const send = async (csv, create) => {
    setBusy(true)
    setError('')
    try {
      const data = await api.post('/properties/bulk', { csv, create })
      setResult(data)
      if (data.created > 0) onAdded?.()
    } catch (err) {
      setResult(null)
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  const choose = async (event) => {
    const chosen = event.target.files?.[0]
    event.target.value = ''
    if (!chosen) return
    setResult(null)
    if (!/\.csv$/i.test(chosen.name)) {
      setFile(null)
      return setError('Please choose a file whose name ends with .csv. In Excel use File, Save As, and pick "CSV (Comma delimited)".')
    }
    if (chosen.size > 400_000) {
      setFile(null)
      return setError('The file is too big. Please upload at most 50 listings in one file.')
    }
    const csv = await chosen.text()
    setFile({ name: chosen.name, csv })
    send(csv, false)
  }
  const startOver = () => { setFile(null); setResult(null); setError('') }

  const problems = result?.rows.filter((r) => r.problems.length > 0) || []
  return (
    <div>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold" style={{ color: NAVY }}>Bulk upload</h1>
          <p className="text-slate-500 mt-1">Add up to 50 listings at once from a spreadsheet file.</p>
        </div>
        <DownloadButton path="/properties/bulk/template.csv">Download the template</DownloadButton>
      </div>

      <div className="grid lg:grid-cols-[1fr_20rem] gap-6 items-start">
        <div className="space-y-5 min-w-0">
          {error && (
            <div className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-100 text-red-700 text-sm px-4 py-3"><AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />{error}</div>
          )}

          {result?.created > 0 ? (
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6 text-center">
              <CheckCircle2 className="w-10 h-10 mx-auto text-emerald-600" />
              <h2 className="text-lg font-bold mt-3" style={{ color: NAVY }}>{result.created} {result.created === 1 ? 'listing was' : 'listings were'} added as drafts</h2>
              <p className="text-sm text-slate-500 mt-1">Buyers cannot see them yet. Open each one, add photos and submit it for review.</p>
              <div className="flex flex-wrap justify-center gap-3 mt-5">
                <Link to="/dashboard" className="px-5 py-2.5 rounded-xl text-white text-sm font-semibold" style={{ backgroundColor: NAVY }}>Go to My Listings</Link>
                <button type="button" onClick={startOver} className="px-5 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50">Upload another file</button>
              </div>
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 sm:p-6">
              <input ref={picker} type="file" accept=".csv,text/csv" onChange={choose} className="sr-only" id="bulk-file" />
              <div className="flex flex-wrap items-center gap-3">
                <button type="button" onClick={() => picker.current?.click()} disabled={busy}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-white text-sm font-semibold disabled:opacity-50" style={{ backgroundColor: NAVY }}>
                  <Upload size={16} />{file ? 'Choose another file' : 'Choose the CSV file'}
                </button>
                {file && <span className="inline-flex items-center gap-2 text-sm text-slate-600 min-w-0"><FileSpreadsheet size={16} className="text-slate-400 shrink-0" /><span className="truncate">{file.name}</span></span>}
                {busy && <span className="text-sm text-slate-500">Checking…</span>}
              </div>

              {result && (
                <div className="mt-5">
                  <p className="text-sm text-slate-700">
                    <span className="font-semibold text-emerald-700">{result.ready} ready</span>
                    {result.withProblems > 0 && <span>, <span className="font-semibold text-amber-700">{result.withProblems} with problems</span></span>}
                    <span className="text-slate-500"> out of {result.rows.length} {result.rows.length === 1 ? 'line' : 'lines'}.</span>
                  </p>
                  <div className="overflow-x-auto mt-3">
                    <table className="w-full text-sm text-left">
                      <thead>
                        <tr className="text-xs text-slate-400">
                          <th className="py-2 pr-3 font-medium whitespace-nowrap">Line in the file</th>
                          <th className="py-2 pr-3 font-medium">Listing</th>
                          <th className="py-2 font-medium">Result</th>
                        </tr>
                      </thead>
                      <tbody>
                        {result.rows.map((row) => (
                          <tr key={row.line} className="border-t border-slate-100 align-top">
                            <td className="py-2 pr-3 tabular-nums text-slate-500">{row.line}</td>
                            <td className="py-2 pr-3 text-slate-800 break-words">{row.title}</td>
                            <td className="py-2">
                              {row.problems.length === 0
                                ? <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700"><CheckCircle2 size={15} />Ready</span>
                                : <ul className="space-y-1 text-amber-800">{row.problems.map((p) => <li key={p} className="break-words">{p}</li>)}</ul>}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {problems.length > 0 && <p className="text-xs text-slate-500 mt-3">Correct the lines with problems in your file and choose it again, or add only the ready ones now.</p>}
                  {result.ready > 0 && (
                    <button type="button" onClick={() => send(file.csv, true)} disabled={busy}
                      className="mt-4 px-5 py-2.5 rounded-xl text-white text-sm font-semibold disabled:opacity-50" style={{ backgroundColor: NAVY }}>
                      {busy ? 'Adding…' : `Add ${result.ready} ready ${result.ready === 1 ? 'listing' : 'listings'} as ${result.ready === 1 ? 'a draft' : 'drafts'}`}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <aside className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
          <h2 className="font-bold mb-3" style={{ color: NAVY }}>How it works</h2>
          <ol className="space-y-2.5 text-sm text-slate-600 list-decimal list-inside">
            {STEPS.map((step) => <li key={step}>{step}</li>)}
          </ol>
        </aside>
      </div>
    </div>
  )
}

export default BulkUpload
