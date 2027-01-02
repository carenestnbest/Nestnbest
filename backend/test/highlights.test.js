// The highlight chips on a property page (F3.4): checks the rules in frontend/src/lib/highlights.js
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { highlightsOf as h } from '../../frontend/src/lib/highlights.js'

test("highlight chips come only from what the lister filled in or wrote", () => {
  const t = (description, more = {}) => h({ description, ...more }, 40)
  assert.deepEqual(h(null), [])
  assert.deepEqual(t(''), [])
  assert.deepEqual(t('Spacious corner flat, park facing, near metro station.'), ['Corner unit', 'Park facing', 'Near metro'])
  assert.deepEqual(t('Only 5 minutes from Sector 62 metro. Facing the central park.'), ['Park facing', 'Near metro'])
  assert.deepEqual(t('Metro station is 500 m away... metro nearby'), ['Near metro'])
  assert.deepEqual(t('Walking distance to the Noida City Centre metro'), ['Near metro'])
  // denied or unrelated mentions give nothing
  assert.deepEqual(t('Not near the metro. No lift. Far from the main road market.'), [])
  assert.deepEqual(t('Metro cash and carry outlet in the city. Corner of my mind. Parking available.'), [])
  assert.deepEqual(t('This is not a corner plot'), [])
  assert.deepEqual(t('Gated society close to DPS school and next to Fortis hospital, on the main road'), ['On main road', 'Near school', 'Near hospital', 'Gated society'])
  // from the form's own fields
  assert.deepEqual(t('', { category: 'land', details: { cornerPlot: 'Yes', boundaryWall: 'Yes' } }), ['Corner plot', 'Boundary wall'])
  assert.deepEqual(t('', { details: { cornerPlot: 'No', boundaryWall: '' } }), [])
  assert.deepEqual(t('', { possession: 'Ready to Move', furnishing: 'Fully Furnished', facing: 'East', floorNumber: '12', totalFloors: '12', details: { parkingType: ['Covered Parking - Basement'], poojaRoom: true }, amenities: ['Lift/Elevator', 'Swimming Pool', 'Power Backup'], reraId: 'UPRERA1', priceNegotiable: true }),
    ['Ready to move', 'Fully furnished', 'East facing', 'Top floor', 'Covered parking', 'Pooja room', 'Swimming pool', 'Power backup', 'Lift', 'RERA registered', 'Price negotiable'])
  assert.deepEqual(t('', { floorNumber: '14', totalFloors: '20', facing: 'South', furnishing: 'Semi-Furnished', possession: 'Within 1 Year' }), ['High floor'])
  assert.deepEqual(t('', { listingFor: 'rent', details: { availableFrom: '2026-01-01' }, priceNegotiable: true }), ['Available now', 'Rent negotiable'])
  assert.deepEqual(t('', { listingFor: 'rent', details: { availableFrom: '2999-01-01' } }), [])
  assert.equal(h({ description: 'corner flat park facing near metro on main road near school near hospital near market near expressway gated society', possession: 'Ready to Move', reraId: 'x' }).length, 8)
})
