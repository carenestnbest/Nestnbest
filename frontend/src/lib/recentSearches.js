// The visitor's last few searches, kept in this browser only (F2.11). Nothing is sent to the server.
const KEY = 'nnb_recent_searches'
const LIMIT = 6

export const readRecentSearches = () => {
  try {
    const list = JSON.parse(window.localStorage.getItem(KEY) || '[]')
    return Array.isArray(list) ? list.filter((s) => s && typeof s.query === 'string' && typeof s.name === 'string').slice(0, LIMIT) : []
  } catch {
    return []
  }
}

const write = (list) => {
  try { window.localStorage.setItem(KEY, JSON.stringify(list)) } catch { /* private mode: nothing is remembered */ }
  return list
}

// Newest first; the same search again moves to the front instead of appearing twice
export const rememberSearch = (query, name) => write([{ query, name }, ...readRecentSearches().filter((s) => s.query !== query)].slice(0, LIMIT))

export const clearRecentSearches = () => write([])
