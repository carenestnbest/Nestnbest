// Finds the Help answer that best fits a question typed in plain words. No server and no outside
// service: it only compares words with the questions and answers in src/data/helpTopics.json.
import TOPICS from '../data/helpTopics.json'

// Words that say nothing about the subject
const SKIP = new Set(('a an the is are am was were be been do does did can could will would should may i me my we our you your it its this that these those of to in on at for from with by and or but not no yes ' +
  'how what when where which who why there here have has had get got want need please tell about any some if so as than then them they he she hi hello nestnbest site website').split(' '))
// Different words people use for the same thing
const SAME = {
  ad: 'listing', ads: 'listing', list: 'listing', advert: 'listing', property: 'listing', properties: 'listing', listings: 'listing', post: 'listing', posting: 'listing',
  pic: 'photo', pics: 'photo', picture: 'photo', pictures: 'photo', image: 'photo', images: 'photo', photos: 'photo',
  cost: 'free', charge: 'free', charges: 'free', fee: 'free', fees: 'free', paid: 'free', pay: 'free', money: 'free',
  remove: 'delete', deleting: 'delete', erase: 'delete', close: 'delete',
  tenant: 'rent', tenants: 'rent', renting: 'rent', rental: 'rent', buying: 'buy', buyer: 'buy', buyers: 'buy', purchase: 'buy',
  owner: 'lister', owners: 'lister', agent: 'lister', agents: 'lister', broker: 'lister', builder: 'lister', consultant: 'lister',
  phone: 'contact', number: 'contact', call: 'contact', whatsapp: 'contact', enquiry: 'contact', enquiries: 'contact', message: 'contact',
  login: 'password', signin: 'password', otp: 'code', verify: 'code', verification: 'code',
  fake: 'report', fraud: 'report', scam: 'report', wrong: 'report', cities: 'city', towns: 'city', area: 'city', areas: 'city',
  visits: 'visit', booking: 'visit', book: 'visit', expire: 'live', expires: 'live', expired: 'live', renew: 'live', days: 'live',
  approve: 'review', approved: 'review', approval: 'review', pending: 'review', rejected: 'review',
}
const wordsOf = (text) => text.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/)
  .filter((w) => w && !SKIP.has(w))
  .map((w) => SAME[w] || (w.length > 4 && w.endsWith('s') ? w.slice(0, -1) : w))

const ITEMS = TOPICS.flatMap((topic) => topic.items.map((item) => ({
  q: item.q, a: item.a, topic: topic.label,
  inQuestion: new Set(wordsOf(item.q)),
  inAnswer: new Set(wordsOf(item.a)),
})))

// Words found in many Help items ("listing") say little about which one is meant
const COMMON_FROM = 6
const usedIn = new Map()
for (const item of ITEMS) for (const w of new Set([...item.inQuestion, ...item.inAnswer])) usedIn.set(w, (usedIn.get(w) || 0) + 1)
const isCommon = (w) => (usedIn.get(w) || 0) >= COMMON_FROM

// A word in the question of a Help item counts three times as much as one in its answer,
// and a common word counts much less than a telling one
const score = (item, words) => words.reduce((sum, w) => {
  const weight = isCommon(w) ? 1 / 3 : 1
  return sum + (item.inQuestion.has(w) ? 3 * weight : item.inAnswer.has(w) ? weight : 0)
}, 0)

// { answer: { q, a } | null, related: [{ q, a }] }. No answer when nothing fits well enough.
export const findHelp = (question) => {
  const words = [...new Set(wordsOf(question))]
  if (words.length === 0) return { answer: null, related: [] }
  const ranked = ITEMS.map((item) => ({
    item,
    points: score(item, words),
    matched: words.filter((w) => item.inQuestion.has(w) || item.inAnswer.has(w)).length,
    allInQuestion: words.every((w) => item.inQuestion.has(w)),
  })).filter((r) => r.points > 0).sort((a, b) => b.points - a.points || b.matched - a.matched)
  // Good enough: two of the person's words fit (or their only word does) with a telling word among
  // them, or every word they used is in one Help question
  const fits = (r) => (r.points >= 3 && (r.matched >= 2 || words.length === 1)) || (words.length >= 2 && r.allInQuestion)
  const best = ranked.find(fits)
  const answer = best ? best.item : null
  const related = ranked.filter((r) => r.item !== answer && r.points >= 2).slice(0, 2).map((r) => r.item)
  return { answer: answer && { q: answer.q, a: answer.a }, related: related.map((r) => ({ q: r.q, a: r.a })) }
}

// A few questions to start with
export const STARTERS = ['Is it free to post a property?', 'How do I contact the owner?', 'How long does a listing stay live?']
