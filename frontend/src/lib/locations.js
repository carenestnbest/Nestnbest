// Cities and localities offered around the site. The admin panel manages them
// (Admin → Cities); the lists below are used until the server answers, or if it cannot be reached.
import { useSyncExternalStore } from 'react'
import api from './api'

const FALLBACK_LOCALITIES = {
  Noida: [
    'Sector 18', 'Sector 50', 'Sector 62', 'Sector 74', 'Sector 75', 'Sector 76', 'Sector 78', 'Sector 93',
    'Sector 100', 'Sector 104', 'Sector 107', 'Sector 121', 'Sector 128', 'Sector 137', 'Sector 143', 'Sector 150',
  ],
  'Greater Noida': [
    'Noida Extension', 'Techzone 4', 'Pari Chowk', 'Knowledge Park', 'Alpha 1', 'Alpha 2', 'Beta 1', 'Beta 2',
    'Gamma 1', 'Delta 1', 'Omicron', 'Zeta 1', 'Chi Phi', 'Yamuna Expressway',
  ],
}

const build = (cities) => ({
  cities,
  // Cities the site serves first
  launchCities: cities.filter((c) => c.launch).map((c) => c.name),
  popularCities: cities.map((c) => ({ name: c.name, state: c.state })),
  // Suggestions only: owners and visitors can type any other locality
  localities: [...new Set(cities.flatMap((c) => c.localities))],
  // Localities of one city; of every city when the city is not in the list
  localitiesOf: (city) => {
    const found = cities.find((c) => c.name.toLowerCase() === String(city || '').trim().toLowerCase())
    return found && found.localities.length > 0 ? found.localities : [...new Set(cities.flatMap((c) => c.localities))]
  },
})

let current = build(
  [['Noida', true], ['Greater Noida', true], ['Ghaziabad', false], ['Delhi', false], ['Gurgaon', false], ['Faridabad', false]]
    .map(([name, launch]) => ({ name, state: 'Delhi NCR', launch, localities: FALLBACK_LOCALITIES[name] || [] })),
)
const listeners = new Set()
let requested = false

// Fetches the lists once per visit; `force` reloads after the admin changes them
export const loadLocations = (force = false) => {
  if (requested && !force) return
  requested = true
  api
    .get('/meta/locations')
    .then((res) => {
      if (!res.cities?.length) return
      current = build(res.cities)
      listeners.forEach((listener) => listener())
    })
    .catch(() => {})
}

const subscribe = (listener) => {
  listeners.add(listener)
  loadLocations()
  return () => listeners.delete(listener)
}

// In components: const { popularCities, localities, launchCities, localitiesOf } = useLocations()
export const useLocations = () => useSyncExternalStore(subscribe, () => current)

// Outside components (plain functions)
export const getLocations = () => current
