import React from 'react'
import { Download } from 'lucide-react'
import { downloadUrl } from '../lib/api'

// A link that downloads a file for Excel from the API.
const DownloadButton = ({ path, children = 'Download for Excel' }) => (
  <a
    href={downloadUrl(path)}
    download
    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
  >
    <Download size={16} />
    {children}
  </a>
)

export default DownloadButton
