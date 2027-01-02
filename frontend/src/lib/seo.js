// Page title, description and link-preview tags. Search engines read these after the page loads;
// WhatsApp and Facebook read the copies the server writes into the page (backend/src/routes/site.js).
import { useEffect } from 'react'

const SITE = 'Nestnbest'
// A listing's address ends with its id, whatever words come before it
const tail = (pathname) => pathname.slice(-36)
const firstTail = tail(window.location.pathname)
// The listing whose page has set its own tags, so the general page titles do not replace them
let claimed = null
export const DEFAULT_TITLE = 'Nestnbest — Buy, Rent & Sell Property in Noida and Greater Noida'
export const DEFAULT_DESCRIPTION =
  'Find flats, villas, plots, commercial and industrial property and PG / co-living in Noida and Greater Noida. Contact owners directly and post your property for free.'

const setMeta = (attr, key, content) => {
  let tag = document.head.querySelector(`meta[${attr}="${key}"]`)
  if (!content) {
    tag?.remove()
    return
  }
  if (!tag) {
    tag = document.createElement('meta')
    tag.setAttribute(attr, key)
    document.head.appendChild(tag)
  }
  tag.setAttribute('content', content)
}

export const setSeo = ({ title, description = DEFAULT_DESCRIPTION, image, noindex = false, jsonLd, listingId = null } = {}) => {
  claimed = listingId
  const fullTitle = title ? `${title} | ${SITE}` : DEFAULT_TITLE
  const url = window.location.origin + window.location.pathname
  document.title = fullTitle
  setMeta('name', 'description', description)
  setMeta('name', 'robots', noindex ? 'noindex, nofollow' : '')
  setMeta('property', 'og:title', fullTitle)
  setMeta('property', 'og:description', description)
  setMeta('property', 'og:url', url)
  setMeta('property', 'og:image', image || `${window.location.origin}/og-image.jpg`)

  let canonical = document.head.querySelector('link[rel="canonical"]')
  if (!canonical) {
    canonical = document.createElement('link')
    canonical.rel = 'canonical'
    document.head.appendChild(canonical)
  }
  canonical.href = url

  // The server writes a listing's structured data into the page it sends. Keep it while the
  // visitor is still on that first page; drop it once they move to another page.
  if (jsonLd || tail(window.location.pathname) !== firstTail) document.head.querySelector('script[data-seo="jsonld"]')?.remove()
  if (jsonLd) {
    const script = document.createElement('script')
    script.type = 'application/ld+json'
    script.dataset.seo = 'jsonld'
    script.textContent = JSON.stringify(jsonLd)
    document.head.appendChild(script)
  }
}

// Titles for the fixed pages. Listing and article pages set their own once loaded.
const PAGES = [
  [/^\/$/, {}],
  [/^\/filter/, { title: 'Search Properties', description: 'Search flats, villas, plots, shops, offices, warehouses and PG in Noida and Greater Noida by budget, bedrooms, locality and more.' }],
  [/^\/about/, { title: 'About Us', description: 'Nestnbest is a real estate marketplace for Noida and Greater Noida that connects buyers and tenants directly with owners, builders and consultants.' }],
  [/^\/contact/, { title: 'Contact Us', description: 'Questions about buying, renting or listing a property? Call, email or message the Nestnbest team.' }],
  [/^\/career/, { title: 'Careers', description: 'Work with the Nestnbest team.' }],
  [/^\/blog/, { title: 'Blog and Insights', description: 'Guides and market insights for buying, renting and selling property.' }],
  [/^\/checklist/, { title: 'Property Document Checklist', description: 'The papers to ask for before you pay: for a resale home, a new flat from a builder, a plot, or a rented home in Noida and Greater Noida.' }],
  [/^\/help/, { title: 'Help and FAQ', description: 'Answers to common questions about buying, renting and listing a property on Nestnbest.' }],
  [/^\/insight/, { title: 'Property Tools: EMI, Loan Eligibility, Stamp Duty, Area Converter', description: 'Free property calculators: home loan EMI, loan eligibility, rent vs buy, true total cost, rental yield, interior budget, stamp duty and area converter.' }],
  [/^\/privacy/, { title: 'Privacy Policy' }],
  [/^\/terms/, { title: 'Terms of Service' }],
  [/^\/cookies/, { title: 'Cookie Policy' }],
  [/^\/(property|land|commercial|industrial|pg|listing)\//, { title: 'Property Details' }],
  [/^\/projects/, { title: 'New Projects', description: 'New housing and commercial projects in Noida and Greater Noida, with prices, possession dates, amenities and available units.' }],
  [/^\/project\//, { title: 'Project Details' }],
  [/^\/compare/, { title: 'Compare Properties', noindex: true }],
  [/^\/saved/, { title: 'Saved Properties', noindex: true }],
  [/^\/shortlist\//, { title: 'A Shared Shortlist', noindex: true }],
  [/^\/auth/, { title: 'Login or Sign Up', noindex: true }],
  [/^\/reset-password/, { title: 'Reset Password', noindex: true }],
  [/^\/dashboard/, { title: 'My Dashboard', noindex: true }],
  [/^\/post-property/, { title: 'Post Property', noindex: true }],
  [/^\/account/, { title: 'My Account', noindex: true }],
  [/^\/admin/, { title: 'Admin Panel', noindex: true }],
]

// Put once near the top of the app: sets the tags whenever the page address changes
export const useRouteSeo = (pathname) => {
  useEffect(() => {
    if (claimed && tail(pathname) === claimed) return
    const match = PAGES.find(([pattern]) => pattern.test(pathname))
    setSeo(match ? match[1] : { title: 'Page Not Found', noindex: true })
  }, [pathname])
}
