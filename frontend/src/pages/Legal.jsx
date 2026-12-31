import React from 'react'
import { Link } from 'react-router-dom'
import { ShieldCheck, FileText, Cookie, Mail } from 'lucide-react'

const NAVY = '#193C06'
const BLUE = '#1E88E5'

// NOTE: The text below is a starting template. Have it reviewed by a legal
// professional and replace company details before going live.
const LEGAL_PAGES = {
  privacy: {
    icon: ShieldCheck,
    title: 'Privacy Policy',
    intro: 'How Nestnbest collects, uses and protects your personal information.',
    updated: 'December 2026',
    sections: [
      {
        heading: 'Information we collect',
        paragraphs: ['We collect the information you give us when you create an account, post a property or send an enquiry, and some technical information when you use the website.'],
        points: [
          'Account details: name, email address, mobile number and role (owner, builder or consultant).',
          'Listing details: property information, photos, price and contact details you choose to publish.',
          'Enquiry details: messages and contact requests you send to owners, builders or consultants.',
          'Usage data: pages viewed, searches made, device and browser type, and approximate location.',
        ],
      },
      {
        heading: 'How we use your information',
        points: [
          'To create and manage your account and verify your mobile number or email.',
          'To publish your listings and connect you with interested buyers and tenants.',
          'To share your enquiry with the owner, builder or consultant of the property you contact.',
          'To send service messages such as OTPs, enquiry alerts and listing status updates.',
          'To improve search results, prevent fraud and keep the platform safe.',
        ],
      },
      {
        heading: 'Sharing of information',
        paragraphs: [
          'When you enquire about a property, your name and contact details are shared with the person who listed it. When you post a property, the details you publish are visible to visitors of the website.',
          'We do not sell your personal information. We share it with service providers (such as SMS, email, hosting and payment partners) only to run the platform, and with authorities when the law requires it.',
        ],
      },
      {
        heading: 'Your choices and rights',
        points: [
          'View and update your profile details from your dashboard.',
          'Ask us to correct or delete your personal information.',
          'Opt out of promotional messages at any time.',
          'Withdraw consent, subject to legal and contractual limits.',
        ],
      },
      {
        heading: 'Data security and retention',
        paragraphs: ['We use reasonable technical and organisational measures to protect your data. We keep your information for as long as your account is active or as needed to meet legal obligations.'],
      },
    ],
  },
  terms: {
    icon: FileText,
    title: 'Terms of Service',
    intro: 'The rules for using the Nestnbest website and services.',
    updated: 'December 2026',
    sections: [
      {
        heading: 'About the platform',
        paragraphs: ['Nestnbest is an online platform that connects property owners, builders and consultants with people looking to buy or rent property. We are not a party to any transaction between users and do not own the listed properties unless stated otherwise.'],
      },
      {
        heading: 'Your account',
        points: [
          'You must provide accurate information and keep your login details confidential.',
          'You are responsible for all activity that happens under your account.',
          'We may suspend or close accounts that break these terms.',
        ],
      },
      {
        heading: 'Posting a property',
        points: [
          'You must own the property or be authorised to list it.',
          'Details, photos and prices must be true, current and not misleading.',
          'Duplicate, fake or already sold or rented listings are not allowed.',
          'RERA details must be provided wherever the law requires them.',
          'We may review, edit, reject or remove any listing.',
        ],
      },
      {
        heading: 'Enquiries and transactions',
        paragraphs: ['Users should verify property documents, ownership and approvals on their own before paying any amount. Nestnbest does not guarantee the accuracy of listings and is not responsible for disputes between users.'],
      },
      {
        heading: 'Prohibited use',
        points: [
          'Copying or scraping listings and contact details from the website.',
          'Sending spam or using contact details for purposes other than the property enquiry.',
          'Posting unlawful, offensive or infringing content.',
        ],
      },
      {
        heading: 'Limitation of liability',
        paragraphs: ['The website is provided on an “as is” basis. To the extent permitted by law, Nestnbest is not liable for any indirect or consequential loss arising from use of the platform.'],
      },
    ],
  },
  cookies: {
    icon: Cookie,
    title: 'Cookie Policy',
    intro: 'How and why Nestnbest uses cookies and similar technologies.',
    updated: 'December 2026',
    sections: [
      {
        heading: 'What cookies are',
        paragraphs: ['Cookies are small files stored on your device by your browser. They help the website remember you and understand how it is used.'],
      },
      {
        heading: 'Cookies we use',
        points: [
          'Essential: keep you signed in and remember your search filters.',
          'Preferences: remember choices such as your city.',
          'Analytics: help us understand which pages and features are used most.',
        ],
      },
      {
        heading: 'Managing cookies',
        paragraphs: ['You can block or delete cookies from your browser settings. Some features, such as staying signed in, may not work without essential cookies.'],
      },
    ],
  },
}

const NAV_LINKS = [
  { type: 'privacy', label: 'Privacy Policy', to: '/privacy' },
  { type: 'terms', label: 'Terms of Service', to: '/terms' },
  { type: 'cookies', label: 'Cookie Policy', to: '/cookies' },
]

const ChevronDivider = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
    <path d="M9 6l6 6-6 6" />
  </svg>
)

const Legal = ({ type = 'privacy' }) => {
  const page = LEGAL_PAGES[type] || LEGAL_PAGES.privacy
  const Icon = page.icon

  return (
    <div className="w-full bg-slate-50 pt-20">
      {/* ---- Hero ---- */}
      <div className="w-full" style={{ background: `linear-gradient(120deg, ${NAVY}, #2E5C10)` }}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
          <div className="flex items-center gap-2 text-sm text-white/70 mb-4">
            <Link to="/" className="hover:text-white transition-colors duration-150">Home</Link>
            <ChevronDivider />
            <span className="text-white font-medium">{page.title}</span>
          </div>
          <div className="flex items-center gap-4">
            <span className="w-12 h-12 rounded-xl flex items-center justify-center bg-white/10 flex-shrink-0">
              <Icon size={22} className="text-white" />
            </span>
            <h1 className="text-3xl sm:text-4xl font-bold text-white">{page.title}</h1>
          </div>
          <p className="text-white/85 text-base sm:text-lg mt-4 max-w-2xl leading-relaxed">{page.intro}</p>
          <p className="text-white/60 text-sm mt-3">Last updated: {page.updated}</p>
        </div>
      </div>

      {/* ---- Content ---- */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          <aside className="lg:col-span-1">
            <div style={{ top: "calc(6rem + var(--announce-h, 0px))" }} className="sticky bg-white rounded-2xl border border-slate-100 shadow-sm p-3">
              {NAV_LINKS.map((link) => {
                const active = link.type === type
                return (
                  <Link
                    key={link.type}
                    to={link.to}
                    className="block px-4 py-2.5 rounded-lg text-sm font-semibold transition-colors duration-200"
                    style={{ color: active ? '#fff' : NAVY, backgroundColor: active ? BLUE : 'transparent' }}
                  >
                    {link.label}
                  </Link>
                )
              })}
            </div>
          </aside>

          <div className="lg:col-span-3 space-y-6">
            {page.sections.map((section, i) => (
              <div key={section.heading} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6 sm:p-7">
                <span className="text-xs font-bold tracking-wider uppercase" style={{ color: BLUE }}>Section {i + 1}</span>
                <h2 className="text-xl sm:text-2xl font-bold mt-1 mb-4" style={{ color: NAVY }}>{section.heading}</h2>
                {section.paragraphs && (
                  <div className="space-y-3">
                    {section.paragraphs.map((text) => (
                      <p key={text.slice(0, 40)} className="text-slate-600 leading-relaxed">{text}</p>
                    ))}
                  </div>
                )}
                {section.points && (
                  <ul className={`space-y-2.5 ${section.paragraphs ? 'mt-4' : ''}`}>
                    {section.points.map((point) => (
                      <li key={point.slice(0, 40)} className="flex items-start gap-3 text-sm text-slate-600 leading-relaxed">
                        <span className="w-1.5 h-1.5 rounded-full flex-shrink-0 mt-2" style={{ backgroundColor: BLUE }} />
                        {point}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}

            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h3 className="font-bold text-base mb-1" style={{ color: NAVY }}>Questions about this policy?</h3>
                <p className="text-slate-500 text-sm">Write to us and our team will get back to you.</p>
              </div>
              <a
                href="mailto:info@nestnbest.com"
                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg text-white text-sm font-semibold transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg flex-shrink-0"
                style={{ backgroundColor: BLUE }}
              >
                <Mail size={14} />
                info@nestnbest.com
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default Legal
