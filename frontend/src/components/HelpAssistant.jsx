import React, { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { HelpCircle, X, Send } from 'lucide-react'
import { findHelp, STARTERS } from '../lib/helpSearch'
import { fillHelp, useHelpLimits } from '../lib/helpText'
import { OPEN_FEEDBACK } from './FeedbackButton'

const NAVY = '#193C06'

// A small "Help" button on every public page. It answers a typed question from the Help page, and
// sends the person to the contact form when the Help page has no answer. It is not a person and not
// an AI: it only looks up the answers the team wrote.
const HelpAssistant = () => {
  const [open, setOpen] = useState(false)
  const [thread, setThread] = useState([])
  const [text, setText] = useState('')
  const list = useRef(null)
  const box = useRef(null)
  const limits = useHelpLimits()

  useEffect(() => {
    if (!open) return undefined
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', onKey)
    box.current?.focus()
    return () => window.removeEventListener('keydown', onKey)
  }, [open])
  useEffect(() => { if (list.current) list.current.scrollTop = list.current.scrollHeight }, [thread.length, open])

  const ask = (question) => {
    const asked = question.trim().slice(0, 200)
    if (!asked) return
    setThread((t) => [...t, { asked, ...findHelp(asked) }])
    setText('')
  }
  // A related question is answered straight from the Help page
  const show = (item) => setThread((t) => [...t, { asked: item.q, answer: item, related: [] }])

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label="Help: ask a question"
        className={`no-print fixed right-4 bottom-20 lg:bottom-6 z-30 items-center gap-2 pl-3 pr-4 py-2.5 rounded-full text-white text-sm font-semibold shadow-lg hover:brightness-110 ${open ? 'hidden' : 'inline-flex'}`}
        style={{ backgroundColor: NAVY }}>
        <HelpCircle className="w-5 h-5" />Help
      </button>

      {open && (
        <div className="no-print fixed z-[75] inset-x-0 bottom-0 sm:inset-x-auto sm:right-4 sm:bottom-6 sm:w-[23rem]" role="dialog" aria-labelledby="help-assistant-title">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl border border-slate-200 flex flex-col max-h-[80vh] sm:max-h-[34rem]">
            <div className="flex items-start justify-between gap-3 px-4 py-3 rounded-t-2xl text-white" style={{ backgroundColor: NAVY }}>
              <div>
                <h2 id="help-assistant-title" className="font-bold">Ask a question</h2>
                <p className="text-xs text-white/80">Answers come from our Help page.</p>
              </div>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="p-1.5 -m-1.5 text-white/80 hover:text-white"><X className="w-5 h-5" /></button>
            </div>

            <div ref={list} className="flex-1 overflow-y-auto p-4 space-y-3" aria-live="polite">
              {thread.length === 0 && (
                <div>
                  <p className="text-sm text-slate-600 mb-2">Type your question, or try one of these:</p>
                  <div className="flex flex-col items-start gap-2">
                    {STARTERS.map((q) => (
                      <button key={q} type="button" onClick={() => ask(q)} className="px-3 py-2 rounded-xl border border-slate-200 text-sm text-left text-slate-700 hover:border-[#193C06] hover:text-[#193C06]">{q}</button>
                    ))}
                  </div>
                </div>
              )}
              {thread.map((turn, i) => (
                <div key={i} className="space-y-2">
                  <div className="flex justify-end">
                    <p className="max-w-[85%] px-3 py-2 rounded-2xl rounded-br-md text-sm text-white break-words" style={{ backgroundColor: NAVY }}>{turn.asked}</p>
                  </div>
                  <div className="max-w-[92%] px-3 py-2.5 rounded-2xl rounded-bl-md bg-slate-100 text-sm text-slate-800 break-words">
                    {turn.answer ? (
                      <>
                        {turn.answer.q !== turn.asked && <p className="font-semibold mb-1">{turn.answer.q}</p>}
                        <p className="leading-relaxed">{fillHelp(turn.answer.a, limits)}</p>
                      </>
                    ) : (
                      <>
                        <p className="leading-relaxed">I could not find this in our Help page. Our team can answer it.</p>
                        <div className="flex flex-wrap gap-2 mt-2">
                          <Link to="/contact" onClick={() => setOpen(false)} className="px-3 py-1.5 rounded-lg text-white text-xs font-semibold" style={{ backgroundColor: NAVY }}>Write to the team</Link>
                          <Link to="/help" onClick={() => setOpen(false)} className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700">See all help</Link>
                        </div>
                      </>
                    )}
                    {turn.related.length > 0 && (
                      <div className="mt-2.5 pt-2.5 border-t border-slate-200">
                        <p className="text-xs text-slate-500 mb-1.5">{turn.answer ? 'Related' : 'Did you mean'}</p>
                        <div className="flex flex-col items-start gap-1.5">
                          {turn.related.map((item) => (
                            <button key={item.q} type="button" onClick={() => show(item)} className="text-left text-xs font-semibold text-[#1E88E5] hover:underline">{item.q}</button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ))}
              {/* Always there, so feedback can be given from a phone on a page that has no footer */}
              <p className="text-xs text-slate-400">
                {thread.length > 0 ? 'Not what you needed? ' : 'Or: '}
                <Link to="/contact" onClick={() => setOpen(false)} className="font-semibold text-slate-600 hover:underline">{thread.length > 0 ? 'Write to the team' : 'write to the team'}</Link> or{' '}
                <button type="button" onClick={() => { setOpen(false); window.dispatchEvent(new Event(OPEN_FEEDBACK)) }} className="font-semibold text-slate-600 hover:underline">give feedback</button>.
              </p>
            </div>

            <form onSubmit={(e) => { e.preventDefault(); ask(text) }} className="flex items-center gap-2 p-3 border-t border-slate-200">
              <label htmlFor="help-question" className="sr-only">Your question</label>
              <input id="help-question" ref={box} value={text} onChange={(e) => setText(e.target.value)} maxLength={200} autoComplete="off"
                placeholder="For example: how many photos can I add?" className="flex-1 min-w-0 px-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#1E88E5]" />
              <button type="submit" disabled={!text.trim()} aria-label="Ask" className="p-2.5 rounded-xl text-white disabled:opacity-50" style={{ backgroundColor: NAVY }}><Send className="w-4 h-4" /></button>
            </form>
          </div>
        </div>
      )}
    </>
  )
}

export default HelpAssistant
