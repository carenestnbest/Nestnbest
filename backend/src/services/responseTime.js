// How quickly a lister deals with new leads, from the last 90 days.
import { query } from '../db/pool.js'

const DAYS = 90
// A lister's speed is shown to buyers only once there are this many answered leads to go by
export const PUBLIC_MIN = 3

// 50 -> "within an hour"; 2000 -> "within 2 days"
export const responseWords = (minutes) => {
  if (minutes === null || minutes === undefined) return null
  if (minutes <= 60) return 'within an hour'
  if (minutes <= 6 * 60) return 'within a few hours'
  if (minutes <= 24 * 60) return 'within a day'
  if (minutes <= 48 * 60) return 'within 2 days'
  return `in about ${Math.round(minutes / (24 * 60))} days`
}

export const responseOf = async (ownerId) => {
  const { rows } = await query(
    `SELECT count(*) FILTER (WHERE first_response_at IS NOT NULL)::int AS answered,
            (percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM first_response_at - created_at) / 60)
               FILTER (WHERE first_response_at IS NOT NULL))::float AS minutes,
            (SELECT count(*)::int FROM leads w WHERE w.owner_id = $1 AND w.status = 'new') AS waiting
     FROM leads WHERE owner_id = $1 AND created_at > now() - make_interval(days => $2)`,
    [ownerId, DAYS],
  )
  const { answered, waiting } = rows[0]
  const minutes = rows[0].minutes === null ? null : Math.max(1, Math.round(rows[0].minutes))
  return { answered, waiting, minutes, words: responseWords(minutes), days: DAYS }
}
