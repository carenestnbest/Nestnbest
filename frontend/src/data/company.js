// Facts about the company that are shown on the About and Careers pages.
//
// RULE: only real things go here. Whatever is left empty is simply not shown on the site, so an
// empty list is always safe. Never put sample people, sample customer quotes or estimated numbers
// here: visitors read them as true.
export const COMPANY = {
  // Numbers shown in a strip on the About page, e.g. { value: '120', label: 'Properties listed' }
  stats: [],
  // The company's history, e.g. { year: '2026', title: 'Launched in Noida', description: '...' }
  milestones: [],
  // Real team members, with their permission: { name: 'Full name', role: 'Job title', image: '/team/name.jpg' }
  team: [],
  // Real customers' words, with their permission: { quote: '...', name: 'Full name', role: 'Home buyer, Noida' }
  testimonials: [],
  // Jobs that are really open: { title: 'Sales Executive', location: 'Greater Noida West', type: 'Full-time', description: '...' }
  openRoles: [],
}
