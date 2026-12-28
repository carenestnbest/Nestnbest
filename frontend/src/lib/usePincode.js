// Looks up an Indian PIN code for a form: gives the city, district and state to fill in,
// and that PIN code's areas as locality suggestions.
//
//   const pin = usePincode((found) => setForm((f) => ({ ...f, city: found.city || f.city })))
//   <input onChange={(e) => { ...; pin.check(e.target.value) }} />
//   {pin.note && <p>{pin.note.text}</p>}        // note.kind is 'busy', 'ok' or 'warn'
import { useState, useRef } from 'react'
import api from './api'

export const usePincode = (onFound) => {
  const [note, setNote] = useState(null)
  const [localities, setLocalities] = useState([])
  const latest = useRef('')

  const check = async (value) => {
    const pin = String(value).trim()
    latest.current = pin
    if (!/^[1-9][0-9]{5}$/.test(pin)) {
      setNote(null)
      return
    }
    setNote({ kind: 'busy', text: 'Looking up this PIN code...' })
    try {
      const found = await api.get(`/meta/pincode/${pin}`)
      if (latest.current !== pin) return // the person has typed another PIN code since
      setLocalities(found.localities || [])
      onFound(found)
      setNote(found.city
        ? { kind: 'ok', text: `Filled in from the PIN code: ${found.city}, ${found.state}. Change it if it is not right.` }
        : { kind: 'warn', text: `This PIN code is in ${found.district}, ${found.state}. Please type the city.` })
    } catch (err) {
      if (latest.current !== pin) return
      setLocalities([])
      setNote({ kind: 'warn', text: err.message })
    }
  }

  return { check, note, localities }
}
