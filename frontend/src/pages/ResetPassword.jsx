import React, { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Lock, Eye, EyeOff, CheckCircle2, AlertCircle, ArrowRight } from 'lucide-react'
import api from '../lib/api'

/* Same design tokens as the Auth page */
const INK = '#152420'
const BRASS = '#B8863B'
const PAPER = '#F6F3EC'
const PAPER_LINE = '#E4DDCC'
const CLAY = '#B0503A'
const SAGE = '#5F7A5C'
const INKTEXT = '#22302A'

const PasswordField = ({ label, value, onChange, show, onToggle, placeholder }) => (
  <div>
    <label
      className="block text-[10px] font-semibold tracking-[0.14em] uppercase mb-1.5 font-mono-ui"
      style={{ color: '#8A8272' }}
    >
      {label}
    </label>
    <div className="relative flex items-center border-b-2" style={{ borderColor: PAPER_LINE }}>
      <Lock size={16} className="mr-3 flex-shrink-0" style={{ color: '#A39A85' }} />
      <input
        type={show ? 'text' : 'password'}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        required
        autoComplete="new-password"
        className="w-full bg-transparent py-2.5 pr-8 outline-none text-sm placeholder-[#B2A98F]"
        style={{ color: INKTEXT }}
      />
      <button
        type="button"
        onClick={onToggle}
        aria-label={show ? 'Hide password' : 'Show password'}
        className="absolute right-0 text-[#A39A85] hover:text-[#6B6350] transition-colors"
      >
        {show ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
    </div>
  </div>
)

const ResetPassword = () => {
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token') || ''

  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [done, setDone] = useState(false)

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')

    if (password.length < 8) {
      setError('Password must be at least 8 characters')
      return
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match')
      return
    }

    setLoading(true)
    try {
      await api.post('/auth/reset-password', { token, password })
      setDone(true)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen w-full flex items-center justify-center px-4 py-10" style={{ backgroundColor: PAPER }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,500;9..144,600&family=Inter:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500;600&display=swap');
        .font-display { font-family: 'Fraunces', serif; }
        .font-mono-ui { font-family: 'IBM Plex Mono', monospace; }
      `}</style>

      <div className="relative w-full max-w-md bg-white rounded-2xl shadow-2xl p-8 border" style={{ borderColor: PAPER_LINE }}>
        <div className="text-center mb-6">
          <div
            className="w-12 h-12 mx-auto mb-4 rounded-full flex items-center justify-center"
            style={{ backgroundColor: done ? 'rgba(95,122,92,0.15)' : 'rgba(184,134,59,0.15)' }}
          >
            {done ? <CheckCircle2 size={20} style={{ color: SAGE }} /> : <Lock size={20} style={{ color: BRASS }} />}
          </div>
          <h1 className="font-display text-xl mb-2" style={{ color: INKTEXT, fontWeight: 500 }}>
            {done ? 'Password changed' : 'Set a new password'}
          </h1>
          <p className="text-sm" style={{ color: '#8A8272' }}>
            {done
              ? 'You can now sign in with your new password.'
              : 'Choose a new password for your Nestnbest account.'}
          </p>
        </div>

        {done ? (
          <Link
            to="/auth"
            className="w-full flex items-center justify-center gap-2 py-3 text-sm font-semibold text-white transition-opacity hover:opacity-90"
            style={{ backgroundColor: INK }}
          >
            Go to sign in
            <ArrowRight size={15} />
          </Link>
        ) : !token ? (
          <div className="text-center">
            <p className="text-sm mb-5" style={{ color: CLAY }}>
              This reset link is not valid. Please request a new one from the sign-in page.
            </p>
            <Link to="/auth" className="text-sm font-semibold" style={{ color: BRASS }}>
              Back to sign in
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5">
            <PasswordField
              label="New password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              show={showPassword}
              onToggle={() => setShowPassword((v) => !v)}
              placeholder="At least 8 characters"
            />
            <PasswordField
              label="Confirm new password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              show={showPassword}
              onToggle={() => setShowPassword((v) => !v)}
              placeholder="Type it again"
            />

            {error && (
              <div className="flex items-start gap-2 text-xs font-semibold" style={{ color: CLAY }}>
                <AlertCircle size={14} className="flex-shrink-0 mt-0.5" />
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 py-3 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-60"
              style={{ backgroundColor: INK }}
            >
              {loading ? 'Saving...' : 'Change password'}
              {!loading && <ArrowRight size={15} />}
            </button>

            <div className="text-center">
              <Link to="/auth" className="text-xs font-semibold" style={{ color: BRASS }}>
                Back to sign in
              </Link>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}

export default ResetPassword
