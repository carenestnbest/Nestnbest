import React, { useContext, useState } from 'react'
import { FileDown } from 'lucide-react'
import { downloadUrl } from '../lib/api'
import { useAuth } from '../context/AuthContext'
import { AppContext } from '../context/AppContext'

// "Download brochure" on a project page (F5.8). Visitors are asked to sign in first; the builder
// then sees them in Leads. The file is fetched here, so a refusal shows as a message, not a broken page.
const BrochureButton = ({ projectId, fileName, className = '' }) => {
  const { user } = useAuth()
  const { openSignup } = useContext(AppContext)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const download = async () => {
    if (!user) return openSignup()
    setBusy(true)
    setError('')
    try {
      const response = await fetch(downloadUrl(`/projects/${projectId}/brochure`), { credentials: 'include' })
      if (!response.ok) {
        const body = await response.json().catch(() => null)
        throw new Error(body?.error?.message || 'The brochure could not be downloaded. Please try again.')
      }
      const address = URL.createObjectURL(await response.blob())
      const link = document.createElement('a')
      link.href = address
      link.download = fileName || 'brochure.pdf'
      document.body.appendChild(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(address), 10_000)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="min-w-0">
      <button type="button" onClick={download} disabled={busy} className={className}>
        <FileDown size={16} />
        {busy ? 'Getting the brochure...' : 'Download brochure'}
      </button>
      {!user && <p className="text-xs text-slate-400 mt-1">You will be asked to sign in first.</p>}
      {error && <p role="alert" className="text-xs font-medium text-red-600 mt-1 max-w-xs">{error}</p>}
    </div>
  )
}

export default BrochureButton
