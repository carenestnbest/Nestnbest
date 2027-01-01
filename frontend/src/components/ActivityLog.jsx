import React, { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import api from '../lib/api'

const NAVY = '#193C06'

// What each recorded action means, in plain words
const LABELS = {
  'property.approve': ['Approved a listing', 'good'],
  'property.reject': ['Rejected a listing', 'bad'],
  'property.take_down': ['Took a listing down', 'bad'],
  'property.delete': ['Deleted a listing', 'bad'],
  'property.edit': ['Edited a listing', 'plain'],
  'property.verify': ['Gave a listing the Verified badge', 'good'],
  'property.unverify': ['Removed the Verified badge from a listing', 'plain'],
  'property.feature': ['Featured a listing', 'good'],
  'property.unfeature': ['Removed a listing from featured', 'plain'],
  'project.approve': ['Approved a project', 'good'],
  'project.reject': ['Rejected a project', 'bad'],
  'project.take_down': ['Took a project down', 'bad'],
  'user.suspend': ['Suspended a user', 'bad'],
  'user.activate': ['Reactivated a user', 'good'],
  'user.role': ['Changed a user’s role', 'plain'],
  'user.delete': ['Deleted a user', 'bad'],
  'requirement.delete': ['Deleted a buyer requirement', 'bad'],
  'announcement.on': ['Put an announcement on the website', 'plain'],
  'announcement.off': ['Switched the announcement off', 'plain'],
  'settings.update': ['Changed the site settings', 'plain'],
  'email.update': ['Changed the wording of an email', 'plain'],
  'email.reset': ['Put back the original wording of an email', 'plain'],
  'review.hide': ['Hid a review', 'bad'],
  'review.show': ['Put a review back', 'plain'],
  'user.two_step_off': ['Turned off a user’s two-step login', 'plain'],
  'blog.publish': ['Published an article', 'good'],
  'blog.unpublish': ['Unpublished an article', 'plain'],
  'blog.delete': ['Deleted an article', 'bad'],
  'export.users': ['Downloaded the users list', 'plain'],
  'export.properties': ['Downloaded the listings list', 'plain'],
}
const TONES = { good: 'bg-emerald-100 text-emerald-700', bad: 'bg-red-100 text-red-700', plain: 'bg-slate-100 text-slate-600' }
const GROUPS = [
  { id: 'all', label: 'All' },
  { id: 'listings', label: 'Listings' },
  { id: 'projects', label: 'Projects' },
  { id: 'users', label: 'Users' },
  { id: 'blog', label: 'Blog' },
  { id: 'downloads', label: 'Downloads' },
]
const GONE = { property: 'A listing that has since been deleted', project: 'A project that has since been deleted', user: 'A user who has since been deleted', blog: 'An article that has since been deleted' }

const when = (iso) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })

// Admin panel → Activity: who did what, newest first.
const ActivityLog = () => {
  const [group, setGroup] = useState('all')
  const [page, setPage] = useState(1)
  const [data, setData] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let live = true
    setError('')
    api.get(`/admin/activity?group=${group}&page=${page}`)
      .then((res) => live && setData(res))
      .catch((err) => live && setError(err.message))
    return () => { live = false }
  }, [group, page])

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1

  return (
    <>
      <div className="mb-6">
        <h1 className="text-2xl sm:text-3xl font-bold" style={{ color: NAVY }}>Activity</h1>
        <p className="text-slate-500 mt-1">What your team did in the admin panel, newest first</p>
      </div>

      <div className="flex flex-wrap gap-2 mb-6">
        {GROUPS.map((g) => (
          <button
            key={g.id}
            onClick={() => { setGroup(g.id); setPage(1) }}
            aria-pressed={group === g.id}
            className="px-4 py-2.5 rounded-xl text-sm font-semibold transition-all duration-200"
            style={{ backgroundColor: group === g.id ? NAVY : '#fff', color: group === g.id ? '#fff' : '#334155', border: `1px solid ${group === g.id ? NAVY : '#E2E8F0'}` }}
          >
            {g.label}
          </button>
        ))}
      </div>

      {error && <p className="mb-4 px-4 py-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">{error}</p>}

      {!data ? (
        <div className="h-40 rounded-2xl bg-slate-100 animate-pulse" />
      ) : data.actions.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-10 text-center">
          <h3 className="text-xl font-semibold text-slate-600 mb-2">Nothing here yet</h3>
          <p className="text-slate-400">Approvals, rejections, deletions, role changes and downloads appear here as they happen.</p>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm divide-y divide-slate-100">
          {data.actions.map((a) => {
            const [label, tone] = LABELS[a.action] || [a.action, 'plain']
            const isDownload = a.action.startsWith('export.')
            return (
              <div key={a.id} className="p-4 sm:flex sm:items-start sm:gap-4">
                <span className={`inline-block px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap ${TONES[tone]}`}>{label}</span>
                <div className="min-w-0 flex-1 mt-2 sm:mt-0">
                  {!isDownload && (
                    <p className={`text-sm break-words ${a.targetName ? 'font-semibold text-slate-800' : 'italic text-slate-500'}`}>
                      {a.targetName || GONE[a.targetType] || ''}
                    </p>
                  )}
                  {a.note && a.note !== a.targetName && <p className="text-sm text-slate-600 break-words">{isDownload ? a.note : `Note: ${a.note}`}</p>}
                  <p className="text-xs text-slate-400 mt-1">
                    {a.by ? `${a.by.name} (${a.by.role})` : 'A staff member who has since been deleted'} · {when(a.at)}
                  </p>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {data && pages > 1 && (
        <div className="flex items-center justify-between mt-6">
          <button disabled={page <= 1} onClick={() => setPage(page - 1)} className="inline-flex items-center gap-1 px-4 py-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40">
            <ChevronLeft size={16} /> Newer
          </button>
          <span className="text-sm text-slate-500">Page {page} of {pages}</span>
          <button disabled={page >= pages} onClick={() => setPage(page + 1)} className="inline-flex items-center gap-1 px-4 py-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40">
            Older <ChevronRight size={16} />
          </button>
        </div>
      )}
    </>
  )
}

export default ActivityLog
