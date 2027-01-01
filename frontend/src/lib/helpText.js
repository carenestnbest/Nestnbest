// The Help answers quote two numbers an admin can change in Admin → Settings: how many days a
// listing stays live, and how many photos a listing can have. In src/data/helpTopics.json they are
// written as {days} and {photos}; here they are filled in with the real values.
import { useEffect, useState } from 'react'
import api from './api'

const USUAL = { days: 60, photos: 20 }
let loaded = null

export const fillHelp = (text, limits = USUAL) => text.replaceAll('{days}', limits.days).replaceAll('{photos}', limits.photos)

// The current numbers: the usual ones at first, the real ones as soon as the server has answered
export const useHelpLimits = () => {
  const [limits, setLimits] = useState(loaded || USUAL)
  useEffect(() => {
    if (loaded) return undefined
    let live = true
    api.get('/meta/limits')
      .then((data) => { if (Number(data.days) > 0 && Number(data.photos) > 0) { loaded = { days: data.days, photos: data.photos }; if (live) setLimits(loaded) } })
      .catch(() => {})
    return () => { live = false }
  }, [])
  return limits
}
