import React from 'react'
import { RefreshCw, Home } from 'lucide-react'

const NAVY = '#193C06'

// After the site is updated, a page opened earlier may ask for a file that no longer exists
const isOldVersion = (error) => /dynamically imported module|Importing a module script failed|Loading chunk|error loading dynamically/i.test(String(error?.message || error))

// Shows a friendly message instead of an empty white page when something on a page breaks.
// App.jsx gives it key={location.pathname}, so moving to another page clears the message.
class ErrorBoundary extends React.Component {
  state = { error: null }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    // Stays in the browser's console, for whoever looks into the problem
    console.error('A page stopped working:', error, info?.componentStack)
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children
    const updated = isOldVersion(error)
    return (
      <div className="w-full min-h-screen bg-slate-50 pt-20 flex items-center" role="alert">
        <div className="max-w-xl mx-auto px-4 sm:px-6 py-16 text-center">
          <h1 className="text-2xl sm:text-3xl font-bold" style={{ color: NAVY }}>
            {updated ? 'Nestnbest was just updated' : 'Something went wrong on this page'}
          </h1>
          <p className="text-slate-500 leading-relaxed mt-3">
            {updated
              ? 'Please reload the page to get the newest version.'
              : 'Sorry about that. Reloading the page usually fixes it. If it keeps happening, please tell us from the Contact page.'}
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 mt-8">
            <button onClick={() => window.location.reload()} className="inline-flex items-center gap-2 px-6 py-3 rounded-lg text-white text-sm font-semibold" style={{ backgroundColor: NAVY }}>
              <RefreshCw size={15} /> Reload the page
            </button>
            {!updated && (
              <a href="/" className="inline-flex items-center gap-2 px-6 py-3 rounded-lg border border-slate-200 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50">
                <Home size={15} /> Go to Home
              </a>
            )}
          </div>
        </div>
      </div>
    )
  }
}

export default ErrorBoundary
