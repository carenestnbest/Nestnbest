import React, { useRef } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft, ChevronRight, ArrowRight } from 'lucide-react'

const ARROW = 'hidden sm:flex absolute top-1/2 -translate-y-1/2 z-10 w-14 h-14 items-center justify-center rounded-full bg-white shadow-xl border border-slate-200 hover:border-slate-300 hover:bg-slate-50 transition-all duration-200 hover:scale-110'

// A home page section: heading, "view all" button and cards that scroll sideways
const HomeRow = ({ title, description, viewAll, viewAllText, children }) => {
  const scrollRef = useRef(null)
  const scroll = (step) => scrollRef.current?.scrollBy({ left: step, behavior: 'smooth' })
  const cards = React.Children.toArray(children)

  return (
    <section className="w-full py-12 px-4 sm:px-6 lg:px-8 bg-gradient-to-b from-slate-50 to-white">
      <div className="max-w-8xl mx-auto">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5 mb-8">
          <div>
            <h2 className="text-2xl sm:text-4xl font-bold text-slate-800 mb-2">{title}</h2>
            <p className="text-base sm:text-lg text-slate-500">{description}</p>
          </div>
          {viewAll && (
            <Link to={viewAll} className="self-start inline-flex items-center gap-2 px-6 sm:px-8 py-3 sm:py-4 rounded-xl font-semibold text-white whitespace-nowrap transition-all duration-200 hover:scale-105 hover:shadow-lg bg-[#193C06]">
              {viewAllText}
              <ArrowRight size={20} />
            </Link>
          )}
        </div>
        <div className="relative">
          {cards.length > 3 && (
            <button onClick={() => scroll(-500)} className={`${ARROW} left-0 -translate-x-1/2`} aria-label="Scroll left">
              <ChevronLeft size={28} className="text-slate-600" />
            </button>
          )}
          <div ref={scrollRef} className="flex gap-6 sm:gap-8 overflow-x-auto pt-2 pb-6 px-1 sm:px-6 snap-x">
            {cards.map((card) => <div key={card.key} className="snap-start flex-shrink-0 w-[290px] sm:w-[380px]">{card}</div>)}
          </div>
          {cards.length > 3 && (
            <button onClick={() => scroll(500)} className={`${ARROW} right-0 translate-x-1/2`} aria-label="Scroll right">
              <ChevronRight size={28} className="text-slate-600" />
            </button>
          )}
        </div>
      </div>
    </section>
  )
}

export default HomeRow
