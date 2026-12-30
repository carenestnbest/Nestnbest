// How complete a listing is, from the point of view of a buyer deciding whether to enquire.
// Returns { score: 0-100, label, tips: [what to add, most valuable first] }.

const HOMES = ['residential', 'pg']

// Each check: points it is worth, points earned, and what to tell the owner when points are missing
const checks = (p) => {
  const photos = p.images?.length || 0
  const words = (p.description || '').trim().length
  const amenities = Array.isArray(p.amenities) ? p.amenities.length : 0
  const home = HOMES.includes(p.category)
  const built = p.category !== 'land'

  return [
    {
      worth: 30,
      earned: photos >= 5 ? 30 : photos >= 3 ? 20 : photos >= 1 ? 10 : 0,
      tip: photos === 0 ? 'Add photos. Listings without photos get very few enquiries.' : `Add more photos. You have ${photos}; five or more works best.`,
    },
    {
      worth: 20,
      earned: words >= 200 ? 20 : words >= 80 ? 10 : 0,
      tip: words === 0 ? 'Write a description: what is nearby, the condition of the property, why someone would like it.' : 'Make the description longer. Three or four sentences is a good length.',
    },
    { worth: 10, earned: p.superArea || p.builtUpArea ? 10 : 0, tip: 'Add the area of the property.' },
    home && { worth: 10, earned: p.bedrooms && p.bathrooms ? 10 : p.bedrooms || p.bathrooms ? 5 : 0, tip: 'Add the number of bedrooms and bathrooms.' },
    home && { worth: 5, earned: p.furnishing ? 5 : 0, tip: 'Say whether it is furnished, semi-furnished or unfurnished.' },
    built && { worth: 5, earned: p.floorNumber || p.totalFloors ? 5 : 0, tip: 'Add the floor number and the total floors.' },
    built && { worth: 10, earned: amenities >= 3 ? 10 : amenities >= 1 ? 5 : 0, tip: amenities === 0 ? 'Choose the amenities: parking, lift, power backup and so on.' : 'Choose a few more amenities.' },
    { worth: 5, earned: p.locality ? 5 : 0, tip: 'Add the locality or sector.' },
    { worth: 5, earned: p.facing || p.possession || p.constructionStatus ? 5 : 0, tip: 'Add the facing direction or when it is ready to move in.' },
  ].filter(Boolean)
}

export const listingQuality = (p) => {
  const list = checks(p)
  const possible = list.reduce((sum, c) => sum + c.worth, 0)
  const earned = list.reduce((sum, c) => sum + c.earned, 0)
  const score = Math.round((earned / possible) * 100)
  return {
    score,
    label: score >= 85 ? 'Excellent' : score >= 65 ? 'Good' : score >= 40 ? 'Needs more detail' : 'Very little detail',
    // Good, amber or red, for the bar
    tone: score >= 65 ? 'good' : score >= 40 ? 'fair' : 'poor',
    // The checks that lose the most points come first
    tips: list.filter((c) => c.earned < c.worth).sort((a, b) => (b.worth - b.earned) - (a.worth - a.earned)).map((c) => c.tip),
  }
}
