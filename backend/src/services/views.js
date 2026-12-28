// Counts a visitor once per listing every 30 minutes, so refreshing the page does not add views.
// Kept in memory: a server restart only means someone may be counted again.
const WINDOW_MS = 30 * 60 * 1000
const seen = new Map()

export const isNewView = (propertyId, visitor) => {
  const key = `${propertyId}|${visitor}`
  const now = Date.now()
  if (now - (seen.get(key) || 0) < WINDOW_MS) return false
  if (seen.size > 50_000) {
    for (const [k, time] of seen) if (now - time > WINDOW_MS) seen.delete(k)
    if (seen.size > 50_000) seen.clear()
  }
  seen.set(key, now)
  return true
}
