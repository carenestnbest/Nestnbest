import React from 'react'
import { Link } from 'react-router-dom'
import { Calculator, ShieldCheck, ArrowLeftRight, Sofa, FileText, Ruler, ArrowRight } from 'lucide-react'

// Every card opens a calculator that really exists on the /insight page.
const TOOLS = [
  { key: 'emi', title: 'EMI Calculator', description: 'See the monthly instalment for a home loan, and the total interest you will pay.', icon: Calculator },
  { key: 'eligibility', title: 'Loan Eligibility', description: 'Estimate how much loan your monthly income can support.', icon: ShieldCheck },
  { key: 'rentbuy', title: 'Rent vs Buy', description: 'Compare the cost of renting with the cost of buying over the years.', icon: ArrowLeftRight },
  { key: 'stamp', title: 'Stamp Duty', description: 'Get a rough idea of stamp duty and registration charges.', icon: FileText },
  { key: 'interior', title: 'Interior Budget', description: 'Estimate what the interiors of your home may cost.', icon: Sofa },
  { key: 'area', title: 'Area Converter', description: 'Convert between square feet, square yards, square metres and more.', icon: Ruler },
]

export const toolLink = (key) => (key === 'emi' ? '/insight' : `/insight?tool=${key}`)

const Tools = () => (
  <section className="w-full py-12 px-4 sm:px-6 lg:px-8 bg-gradient-to-b from-slate-50 to-white">
    <div className="max-w-8xl mx-auto">
      <div className="flex flex-wrap items-end justify-between gap-3 mb-8">
        <div>
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-800 mb-1">Property Tools</h2>
          <p className="text-slate-500">Free calculators to help you plan before you buy or rent</p>
        </div>
        <Link to="/insight" className="inline-flex items-center gap-2 text-sm font-semibold text-[#1E88E5] hover:gap-3 transition-all">
          All tools <ArrowRight size={16} />
        </Link>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {TOOLS.map(({ key, title, description, icon: Icon }) => (
          <Link
            key={key}
            to={toolLink(key)}
            className="group flex items-start gap-4 bg-white rounded-2xl border border-slate-100 shadow-sm p-5 hover:shadow-md hover:border-slate-200 transition-all"
          >
            <span className="flex-none w-12 h-12 rounded-xl flex items-center justify-center bg-[#193C06]/10 text-[#193C06]">
              <Icon size={24} />
            </span>
            <span className="min-w-0">
              <span className="flex items-center gap-1.5 font-bold text-slate-800 group-hover:text-[#193C06]">
                {title}
                <ArrowRight size={15} className="opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all" />
              </span>
              <span className="block text-sm text-slate-500 mt-1 leading-relaxed">{description}</span>
            </span>
          </Link>
        ))}
      </div>
    </div>
  </section>
)

export default Tools
