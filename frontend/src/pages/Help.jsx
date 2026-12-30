import React, { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Search, ChevronDown, MessageSquare } from 'lucide-react'

const NAVY = '#193C06'
const BLUE = '#1E88E5'

// Questions and answers. Keep each answer true to what the website really does.
const TOPICS = [
  {
    id: 'buyers',
    label: 'Buying and renting',
    items: [
      {
        q: 'Is Nestnbest free for buyers and tenants?',
        a: 'Yes. Searching, saving properties, sending enquiries and booking visits are all free.',
      },
      {
        q: 'Which cities do you cover?',
        a: 'Right now we cover Noida and Greater Noida. More cities will be added later.',
      },
      {
        q: 'How do I contact the owner of a property?',
        a: 'Open the property page and use the contact box: send an enquiry, see the phone number, or open WhatsApp. You need to be logged in, so the owner knows who is asking.',
      },
      {
        q: 'How do I book a visit?',
        a: 'On the property page, choose a date and time in the visit box and click "Request a visit". The owner can confirm it, suggest another time or decline. You will see every update under Account → Visits and in the bell at the top of the page.',
      },
      {
        q: 'How do I save a property or a search?',
        a: 'Click the heart on any property to add it to your shortlist. On the search page, click "Save this search" to keep your filters; we then tell you when new matching properties are listed. Both are under your Account.',
      },
      {
        q: 'Will I know if the price of a property changes?',
        a: 'Yes, for properties you have saved. If the price of a property in your shortlist comes down, we send you an email and a notification in the bell at the top of the page.',
      },
      {
        q: 'Can I compare properties?',
        a: 'Yes. Tick "Compare" on up to three properties in the search results or in your shortlist, then open the comparison to see them side by side.',
      },
      {
        q: 'I cannot find what I want. Can owners come to me?',
        a: 'Yes. In Account → My requirements, post what you are looking for: the kind of property, the city, your budget. Owners and agents see it without your phone number or email. When one of them has something suitable, they write to you with their name and phone, and you decide whom to call.',
      },
      {
        q: 'Can I review a builder or an agent?',
        a: 'Yes, after you have contacted them about one of their properties. Open their profile page and click "Write a review". Your review is shown with your first name. Please write only what happened to you.',
      },
      {
        q: 'Is there a limit on how many owners I can contact?',
        a: 'To stop spam, each account can contact a limited number of new listings per day. If you reach the limit, you can continue the next day.',
      },
      {
        q: 'Does Nestnbest check the ownership papers of a property?',
        a: 'Our team reviews every listing before it goes live, but we do not verify ownership documents. Always check the papers yourself, visit the property, and never pay a booking amount before you have seen it.',
      },
    ],
  },
  {
    id: 'owners',
    label: 'Listing a property',
    items: [
      {
        q: 'Who can list a property?',
        a: 'Owners, builders and consultants (agents). Create an account with one of these roles and click "Post property". Buyer accounts cannot post listings.',
      },
      {
        q: 'Does it cost anything to list?',
        a: 'No. Listing a property on Nestnbest is free.',
      },
      {
        q: 'Why is my listing not visible yet?',
        a: 'Every new listing is checked by our team before it goes live. Until then it shows as "In review" on your dashboard. You will be told when it is approved, or why it was not.',
      },
      {
        q: 'My listing was not approved. What should I do?',
        a: 'The reason is shown on the listing in your dashboard. Click Edit, fix the problem and submit it again.',
      },
      {
        q: 'How many photos can I add?',
        a: 'Up to 20 photos per listing, each up to 5 MB, in JPG, PNG or WebP format. Clear, bright photos get more enquiries.',
      },
      {
        q: 'How long does a listing stay live?',
        a: 'A listing stays live for 60 days. We remind you before it expires, and you can renew it from your dashboard with one click.',
      },
      {
        q: 'Where do I see the buyers who contacted me?',
        a: 'In Dashboard → Leads. You can set a status for each buyer, keep private notes, and download the list for Excel. Visit requests are under Dashboard → Visits.',
      },
      {
        q: 'Where do I find buyers who are looking for a property like mine?',
        a: 'In Dashboard → Buyer requests. It lists what buyers and tenants have asked for. Click "I have this" to send a message; your name and phone number go to the buyer with it.',
      },
      {
        q: 'How do I know how my listing is doing?',
        a: 'In your dashboard, click View on a listing to see its views and enquiries for the last 30 days.',
      },
      {
        q: 'My property is sold or rented. What now?',
        a: 'Click "Mark as sold" or "Mark as rented" on the listing in your dashboard. Buyers will no longer see it, and you can put it back on the market later.',
      },
      {
        q: 'I am a builder. Can I show my whole project?',
        a: 'Yes. In Dashboard → Projects, add the project with its photos and details, then link your listings to it. Projects are also reviewed before they go live.',
      },
    ],
  },
  {
    id: 'account',
    label: 'Account and safety',
    items: [
      {
        q: 'I forgot my password. How do I reset it?',
        a: 'On the login screen click "Forgot Password?" and enter your email. We send a link to choose a new password. Changing your password signs you out on your other devices.',
      },
      {
        q: 'How do I verify my email or phone?',
        a: 'Go to Account → Profile and click the Verify link next to your email or phone. We send a one-time code; type it in to finish.',
      },
      {
        q: 'How do I change my name, phone number or password?',
        a: 'All of these are under Account → Profile.',
      },
      {
        q: 'How do I delete my account?',
        a: 'Go to Account → Profile and choose "Delete my account". Your listings and saved items are removed with it. This cannot be undone.',
      },
      {
        q: 'A listing looks fake or wrong. How do I report it?',
        a: 'Open the property page and click "Report this listing". Tell us what is wrong and our team will check it.',
      },
      {
        q: 'How do I stay safe when dealing with someone I met here?',
        a: 'Meet at the property, take someone with you, check the ownership papers, and do not send money to anyone before you have seen the property and the documents. Nestnbest never asks for your password or one-time code.',
      },
    ],
  },
]

const Question = ({ item, open, onToggle }) => (
  <div className="border-b border-slate-100 last:border-b-0">
    <button type="button" onClick={onToggle} aria-expanded={open} className="w-full flex items-start justify-between gap-4 py-4 text-left">
      <span className="font-semibold text-slate-800">{item.q}</span>
      <ChevronDown size={20} className={`flex-shrink-0 mt-0.5 text-slate-400 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
    </button>
    {open && <p className="pb-5 pr-8 text-slate-600 leading-relaxed">{item.a}</p>}
  </div>
)

const Help = () => {
  const [topic, setTopic] = useState('all')
  const [query, setQuery] = useState('')
  const [openKey, setOpenKey] = useState(null)

  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const shown = useMemo(
    () =>
      TOPICS.filter((t) => topic === 'all' || t.id === topic)
        .map((t) => ({
          ...t,
          items: t.items.filter((item) => {
            const text = `${item.q} ${item.a}`.toLowerCase()
            return words.every((w) => text.includes(w))
          }),
        }))
        .filter((t) => t.items.length > 0),
    [topic, query], // eslint-disable-line react-hooks/exhaustive-deps
  )

  return (
    <div className="w-full bg-white pt-20">
      <div className="w-full" style={{ background: `linear-gradient(120deg, ${NAVY}, #2c5f12)` }}>
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-14 sm:py-16 text-center">
          <h1 className="text-3xl sm:text-4xl font-bold text-white">How can we help?</h1>
          <p className="text-white/85 mt-3">Answers to common questions about buying, renting and listing on Nestnbest.</p>
          <label className="mt-7 flex items-center gap-3 bg-white rounded-xl px-4 py-3.5 shadow-lg text-left">
            <Search size={18} className="text-slate-400 flex-shrink-0" />
            <span className="sr-only">Search the questions</span>
            <input
              type="search"
              value={query}
              onChange={(e) => { setQuery(e.target.value); setOpenKey(null) }}
              placeholder="Type a word, for example: photos, visit, password"
              className="flex-1 min-w-0 bg-transparent text-sm text-slate-800 placeholder-slate-400 focus:outline-none"
            />
          </label>
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10">
        <div className="flex flex-wrap gap-2 mb-8">
          {[{ id: 'all', label: 'All questions' }, ...TOPICS].map((t) => (
            <button
              key={t.id}
              onClick={() => { setTopic(t.id); setOpenKey(null) }}
              aria-pressed={topic === t.id}
              className="px-4 py-2.5 rounded-xl text-sm font-semibold transition-all duration-200"
              style={{ backgroundColor: topic === t.id ? NAVY : '#fff', color: topic === t.id ? '#fff' : '#334155', border: `1px solid ${topic === t.id ? NAVY : '#E2E8F0'}` }}
            >
              {t.label}
            </button>
          ))}
        </div>

        {shown.length === 0 ? (
          <div className="text-center py-12">
            <p className="font-semibold text-slate-700">No question matches "{query}".</p>
            <p className="text-sm text-slate-500 mt-1">Try a shorter word, or send us your question below.</p>
          </div>
        ) : (
          shown.map((t) => (
            <section key={t.id} className="mb-8">
              <h2 className="text-xl font-bold mb-2" style={{ color: NAVY }}>{t.label}</h2>
              <div className="bg-white rounded-2xl border border-slate-100 shadow-sm px-5">
                {t.items.map((item) => {
                  const key = `${t.id}:${item.q}`
                  return <Question key={key} item={item} open={openKey === key} onToggle={() => setOpenKey(openKey === key ? null : key)} />
                })}
              </div>
            </section>
          ))
        )}

        <div className="mt-10 rounded-2xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4" style={{ backgroundColor: 'rgba(25, 60, 6, 0.06)' }}>
          <div>
            <h2 className="text-lg font-bold" style={{ color: NAVY }}>Still have a question?</h2>
            <p className="text-sm text-slate-600 mt-1">Send us a message and our team will get back to you.</p>
          </div>
          <Link to="/contact" className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-white text-sm font-semibold hover:shadow-lg whitespace-nowrap" style={{ backgroundColor: BLUE }}>
            <MessageSquare size={16} /> Contact us
          </Link>
        </div>
      </div>
    </div>
  )
}

export default Help
