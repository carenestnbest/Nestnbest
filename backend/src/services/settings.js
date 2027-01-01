import config from '../config.js'
import { query } from '../db/pool.js'

// The limits an admin can change from Admin → Settings. Each one lives on `config` under the same
// name, so the rest of the code keeps reading config.listingDays and so on.
export const SETTINGS = [
  { key: 'listingDays', type: 'number', min: 7, max: 365 },
  { key: 'listingsPerDay', type: 'number', min: 1, max: 200 },
  { key: 'contactsPerDay', type: 'number', min: 1, max: 200 },
  { key: 'maxImagesPerProperty', type: 'number', min: 3, max: 50 },
  { key: 'watermarkPhotos', type: 'boolean' },
  { key: 'emailsPerDay', type: 'number', min: 5, max: 200 },
  { key: 'quietHours', type: 'boolean' },
  { key: 'quietStart', type: 'number', min: 0, max: 23 },
  { key: 'quietEnd', type: 'number', min: 0, max: 23 },
]
// What the .env file (or the code) says, before anything is changed in the admin panel
const DEFAULTS = Object.fromEntries(SETTINGS.map((s) => [s.key, config[s.key]]))
export const settingDefaults = () => ({ ...DEFAULTS })

const valid = (setting, value) => setting.type === 'boolean'
  ? typeof value === 'boolean'
  : Number.isInteger(value) && value >= setting.min && value <= setting.max

// Read the saved settings and put them to work. Called when the server starts and after each save.
export const applySettings = async () => {
  const { rows } = await query('SELECT key, value FROM site_settings')
  const saved = Object.fromEntries(rows.map((r) => [r.key, r.value]))
  for (const setting of SETTINGS) {
    config[setting.key] = valid(setting, saved[setting.key]) ? saved[setting.key] : DEFAULTS[setting.key]
  }
  return currentSettings()
}

export const currentSettings = () => Object.fromEntries(SETTINGS.map((s) => [s.key, config[s.key]]))
