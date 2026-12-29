import React, { useEffect, useState, useContext } from 'react'
import { signIn } from '../lib/signIn'
import { useNavigate } from 'react-router-dom'
import { AppContext } from '../context/AppContext'
import { useAuth } from '../context/AuthContext'
import api from '../lib/api'
import { homeFor } from './ProtectedRoute'

// Roles a visitor can choose when creating an account
const ROLES = [
  { id: 'buyer', label: 'Buyer / Tenant' },
  { id: 'owner', label: 'Owner' },
  { id: 'builder', label: 'Builder' },
  { id: 'consultant', label: 'Consultant' },
]

// This popup has no country picker, so phone numbers are treated as Indian (+91)
const COUNTRY_CODE = '+91'
const cleanPhone = (value) => value.replace(/[\s-]/g, '').replace(/^(\+91|0)/, '')

const Signup = () => {
  const { showSignup, signupMode, closeSignup, setSignupMode } = useContext(AppContext)
  const { login } = useAuth()
  const navigate = useNavigate()
  const [role, setRole] = useState('buyer')
  const [loading, setLoading] = useState(false)
  // Test-mode codes returned by the server (never returned in production)
  const [emailDevCode, setEmailDevCode] = useState('')
  const [mobileDevCode, setMobileDevCode] = useState('')
  const [loginData, setLoginData] = useState({ email: '', password: '' })
  const [signupData, setSignupData] = useState({ firstName: '', middleName: '', lastName: '', email: '', phone: '', password: '' })
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [captcha, setCaptcha] = useState('')
  const [userCaptcha, setUserCaptcha] = useState('')
  const [showForgotPassword, setShowForgotPassword] = useState(false)
  const [forgotEmail, setForgotEmail] = useState('')
  const [forgotError, setForgotError] = useState('')
  const [forgotSuccess, setForgotSuccess] = useState(false)
  const [emailOtpSent, setEmailOtpSent] = useState(false)
  const [emailOtp, setEmailOtp] = useState('')
  const [emailOtpVerified, setEmailOtpVerified] = useState(false)
  const [mobileOtpSent, setMobileOtpSent] = useState(false)
  const [mobileOtp, setMobileOtp] = useState('')
  const [mobileOtpVerified, setMobileOtpVerified] = useState(false)
  const [otpError, setOtpError] = useState('')

  const GREEN = '#193C06'
  const BLUE = '#1E88E5'

  useEffect(() => {
    if (!showSignup) return
    const original = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    generateCaptcha()
    return () => { document.body.style.overflow = original }
  }, [showSignup])

  const generateCaptcha = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789'
    let result = ''
    for (let i = 0; i < 6; i++) {
      result += chars.charAt(Math.floor(Math.random() * chars.length))
    }
    setCaptcha(result)
    setUserCaptcha('')
  }

  if (!showSignup) return null

  const close = () => closeSignup()

  const handleLoginChange = (e) => setLoginData({ ...loginData, [e.target.name]: e.target.value })
  const handleSignupChange = (e) => setSignupData({ ...signupData, [e.target.name]: e.target.value })

  // After signing in: listers go to their dashboard, buyers stay on the page they were on
  const finishSignIn = (user) => {
    login(user)
    close()
    // Someone who signs in while looking at properties stays where they are
    const browsing = /^\/(filter|property|land|commercial|industrial|pg|listing)(\/|$)/.test(window.location.pathname)
    if (user.role !== 'buyer' && !browsing) navigate(homeFor(user.role))
  }

  const submitLogin = async (e) => {
    e.preventDefault()
    setError('')

    if (userCaptcha !== captcha) {
      setError('Please enter the correct CAPTCHA code')
      generateCaptcha()
      return
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    if (!emailRegex.test(loginData.email)) {
      setError('Please sign in with your email address')
      return
    }

    setLoading(true)
    try {
      const { user } = await signIn(loginData.email, loginData.password)
      finishSignIn(user)
    } catch (err) {
      setError(err.message)
      generateCaptcha()
    } finally {
      setLoading(false)
    }
  }

  const submitSignup = async (e) => {
    e.preventDefault()
    setError('')

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    if (!emailRegex.test(signupData.email)) {
      setError('Please enter a valid email address with @ and domain')
      return
    }

    if (!/^[0-9]{10}$/.test(cleanPhone(signupData.phone))) {
      setError('Please enter a valid 10-digit phone number')
      return
    }

    if (signupData.password.length < 8) {
      setError('Password must be at least 8 characters')
      return
    }

    setLoading(true)
    try {
      const { user } = await api.post('/auth/register', {
        firstName: signupData.firstName,
        middleName: signupData.middleName,
        lastName: signupData.lastName,
        email: signupData.email,
        countryCode: COUNTRY_CODE,
        phone: cleanPhone(signupData.phone),
        password: signupData.password,
        role,
      })
      finishSignIn(user)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  const handleForgotPassword = async (e) => {
    e.preventDefault()
    setForgotError('')

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    if (!emailRegex.test(forgotEmail)) {
      setForgotError('Please enter a valid email address')
      return
    }

    try {
      const data = await api.post('/auth/forgot-password', { email: forgotEmail })
      if (data?.devResetLink) console.info(`[dev] Password reset link: ${data.devResetLink}`)
      setForgotSuccess(true)
      setForgotEmail('')
    } catch (err) {
      setForgotError(err.message)
    }
  }

  const sendEmailOtp = async () => {
    setOtpError('')
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    if (!emailRegex.test(signupData.email)) {
      setOtpError('Please enter a valid email address first')
      return
    }
    try {
      const data = await api.post('/auth/otp/send', { purpose: 'signup', channel: 'email', email: signupData.email })
      setEmailDevCode(data?.devCode || '')
      setEmailOtp('')
      setEmailOtpSent(true)
    } catch (err) {
      setOtpError(err.message)
    }
  }

  const verifyEmailOtp = async () => {
    setOtpError('')
    if (emailOtp.length !== 6) {
      setOtpError('Please enter a valid 6-digit OTP')
      return
    }
    try {
      await api.post('/auth/otp/verify', { purpose: 'signup', channel: 'email', email: signupData.email, code: emailOtp })
      setEmailOtpVerified(true)
    } catch (err) {
      setOtpError(err.message)
    }
  }

  const sendMobileOtp = async () => {
    setOtpError('')
    if (!/^[0-9]{10}$/.test(cleanPhone(signupData.phone))) {
      setOtpError('Please enter a valid 10-digit phone number first')
      return
    }
    try {
      const data = await api.post('/auth/otp/send', {
        purpose: 'signup',
        channel: 'sms',
        countryCode: COUNTRY_CODE,
        phone: cleanPhone(signupData.phone),
      })
      setMobileDevCode(data?.devCode || '')
      setMobileOtp('')
      setMobileOtpSent(true)
    } catch (err) {
      setOtpError(err.message)
    }
  }

  const verifyMobileOtp = async () => {
    setOtpError('')
    if (mobileOtp.length !== 6) {
      setOtpError('Please enter a valid 6-digit OTP')
      return
    }
    try {
      await api.post('/auth/otp/verify', {
        purpose: 'signup',
        channel: 'sms',
        countryCode: COUNTRY_CODE,
        phone: cleanPhone(signupData.phone),
        code: mobileOtp,
      })
      setMobileOtpVerified(true)
    } catch (err) {
      setOtpError(err.message)
    }
  }

  return (
    <>
      <div className="fixed inset-0 z-[999] flex items-center justify-center">
        <div className="absolute inset-0 bg-black/30 backdrop-blur-sm" onClick={close}></div>

        <div className="relative w-full max-w-4xl mx-4 bg-white rounded-2xl shadow-xl overflow-hidden grid grid-cols-1 md:grid-cols-2">
          {/* Left - marketing / toggle with real estate image */}
          <div className="hidden md:flex flex-col relative overflow-hidden text-white p-8 gap-6">
            <img
              src="https://images.unsplash.com/photo-1560518883-ce09059eeffa?q=80&w=1200&auto=format&fit=crop"
              alt=""
              aria-hidden="true"
              className="absolute inset-0 w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-b from-[#193C06]/95 via-[#193C06]/80 to-[#193C06]/95" />
            <div className="absolute inset-0 bg-gradient-to-tr from-[#193C06] via-transparent to-transparent" />

            <div className="relative flex-1">
              <h2 className="text-2xl font-semibold mb-2">Welcome to Nestnbest</h2>
              <p className="text-sm text-green-100">Your trusted partner for buying, selling, and renting properties.</p>
            </div>

            {/* Promo card */}
            <div className="relative rounded-xl border border-white/15 bg-white/10 backdrop-blur-sm p-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-[10px] font-semibold tracking-wide text-yellow-300 uppercase mb-0.5">Exclusive Offer</p>
                <p className="text-sm font-semibold leading-snug">List your property<br />for FREE today</p>
              </div>
              <span className="shrink-0 text-xs font-bold px-3 py-1.5 rounded-full bg-[#1E88E5]">List Now</span>
            </div>
          </div>

          {/* Right - forms */}
          <div className="p-6 md:p-8">
            <div className="flex items-start justify-between mb-6">
              <div>
                <h2 className="text-2xl font-semibold text-gray-800">{signupMode === 'login' ? 'Sign in to your account' : 'Create your account'}</h2>
                <p className="text-sm text-gray-500 mt-1">{signupMode === 'login' ? 'Enter credentials to access your account securely.' : 'Fill the details below to create your account.'}</p>
              </div>
              <button onClick={close} aria-label="Close" className="text-gray-400 hover:text-gray-600">✕</button>
            </div>

            {signupMode === 'login' ? (
              <form onSubmit={submitLogin} className="space-y-4">
                <div>
                  <input name="email" value={loginData.email} onChange={handleLoginChange} placeholder="Email address" required className="w-full px-3 py-2 border border-gray-200 rounded-md focus:ring-2 focus:ring-[#193C06] outline-none placeholder-gray-400" />
                </div>
                <div>
                  <div className="relative">
                    <input name="password" type={showPassword ? 'text' : 'password'} value={loginData.password} onChange={handleLoginChange} placeholder="Password" required className="w-full px-3 py-2 border border-gray-200 rounded-md focus:ring-2 focus:ring-[#193C06] outline-none placeholder-gray-400" />
                    <button type="button" onClick={() => setShowPassword(s => !s)} aria-label={showPassword ? 'Hide password' : 'Show password'} className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-500">
                      {showPassword ? (
                        <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.542-7a9.973 9.973 0 012.223-3.607" />
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 3l18 18" />
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9.88 9.88a3 3 0 104.24 4.24" />
                        </svg>
                      ) : (
                        <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                        </svg>
                      )}
                    </button>
                  </div>
                </div>
                <div>
                  <div className="flex gap-2">
                    <input type="text" value={userCaptcha} onChange={(e) => setUserCaptcha(e.target.value)} placeholder="Enter CAPTCHA code" required className="flex-1 px-3 py-2 border border-gray-200 rounded-md focus:ring-2 focus:ring-[#193C06] outline-none placeholder-gray-400" />
                    <div className="bg-gray-100 px-4 py-2 rounded-md font-mono text-lg tracking-wider select-none border border-gray-300">
                      {captcha}
                    </div>
                    <button type="button" onClick={generateCaptcha} className="text-gray-500 hover:text-gray-700" aria-label="Refresh CAPTCHA">
                      <svg xmlns="http://www.w3.org/2000/svg" className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                      </svg>
                    </button>
                  </div>
                </div>
                {error && <div className="text-sm text-red-600">{error}</div>}
                <button type="submit" disabled={loading} className="w-full py-2 rounded-md bg-[#193C06] text-white font-semibold hover:bg-[#0f2604] transition-colors disabled:opacity-60">{loading ? 'Signing in...' : 'Login'}</button>
                <div className="flex justify-between items-center text-sm text-gray-600">
                  <span>Don't have an account? <button type="button" onClick={() => setSignupMode('signup')} className="text-[#193C06] font-semibold">Sign up</button></span>
                  <button type="button" onClick={() => setShowForgotPassword(true)} className="text-[#1E88E5] hover:underline">Forgot password?</button>
                </div>

              </form>
            ) : (
              <form onSubmit={submitSignup} className="space-y-4">
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <input name="firstName" value={signupData.firstName} onChange={handleSignupChange} placeholder="First name *" required className="w-full px-3 py-2 border border-gray-200 rounded-md focus:ring-2 focus:ring-[#193C06] outline-none placeholder-gray-400 text-sm" />
                  </div>
                  <div>
                    <input name="middleName" value={signupData.middleName} onChange={handleSignupChange} placeholder="Middle name" className="w-full px-3 py-2 border border-gray-200 rounded-md focus:ring-2 focus:ring-[#193C06] outline-none placeholder-gray-400 text-sm" />
                  </div>
                  <div>
                    <input name="lastName" value={signupData.lastName} onChange={handleSignupChange} placeholder="Last name *" required className="w-full px-3 py-2 border border-gray-200 rounded-md focus:ring-2 focus:ring-[#193C06] outline-none placeholder-gray-400 text-sm" />
                  </div>
                </div>
                <div>
                  <div className="flex gap-2">
                    <input name="email" type="email" value={signupData.email} onChange={handleSignupChange} placeholder="Email address *" required className="flex-1 px-3 py-2 border border-gray-200 rounded-md focus:ring-2 focus:ring-[#193C06] outline-none placeholder-gray-400" />
                    {!emailOtpVerified && (
                      <button type="button" onClick={sendEmailOtp} className="px-3 py-2 bg-[#193C06] text-white text-sm rounded-md hover:bg-[#0f2604] whitespace-nowrap">
                        {emailOtpSent ? 'Resend OTP' : 'Send OTP'}
                      </button>
                    )}
                    {emailOtpVerified && (
                      <div className="px-3 py-2 bg-green-100 text-green-700 text-sm rounded-md flex items-center gap-1 whitespace-nowrap">
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                        </svg>
                        Verified
                      </div>
                    )}
                  </div>
                  {emailDevCode && !emailOtpVerified && (
                    <div className="mt-2 px-3 py-2 text-xs rounded-md border border-dashed border-[#1E88E5] bg-blue-50 text-slate-700">
                      Test mode — no message is sent yet. Your code is <span className="font-semibold">{emailDevCode}</span>
                    </div>
                  )}
                  {emailOtpSent && !emailOtpVerified && (
                    <div className="mt-2 flex gap-2">
                      <input type="text" value={emailOtp} onChange={(e) => setEmailOtp(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))} placeholder="Enter 6-digit OTP" maxLength={6} className="flex-1 px-3 py-2 border border-gray-200 rounded-md focus:ring-2 focus:ring-[#193C06] outline-none placeholder-gray-400 text-sm" />
                      <button type="button" onClick={verifyEmailOtp} className="px-3 py-2 bg-green-600 text-white text-sm rounded-md hover:bg-green-700 whitespace-nowrap">
                        Verify
                      </button>
                    </div>
                  )}
                </div>
                <div>
                  <div className="flex gap-2">
                    <input name="phone" value={signupData.phone} onChange={handleSignupChange} placeholder="Phone number *" required className="flex-1 px-3 py-2 border border-gray-200 rounded-md focus:ring-2 focus:ring-[#193C06] outline-none placeholder-gray-400" />
                    {!mobileOtpVerified && (
                      <button type="button" onClick={sendMobileOtp} className="px-3 py-2 bg-[#193C06] text-white text-sm rounded-md hover:bg-[#0f2604] whitespace-nowrap">
                        {mobileOtpSent ? 'Resend OTP' : 'Send OTP'}
                      </button>
                    )}
                    {mobileOtpVerified && (
                      <div className="px-3 py-2 bg-green-100 text-green-700 text-sm rounded-md flex items-center gap-1 whitespace-nowrap">
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                        </svg>
                        Verified
                      </div>
                    )}
                  </div>
                  {mobileDevCode && !mobileOtpVerified && (
                    <div className="mt-2 px-3 py-2 text-xs rounded-md border border-dashed border-[#1E88E5] bg-blue-50 text-slate-700">
                      Test mode — no message is sent yet. Your code is <span className="font-semibold">{mobileDevCode}</span>
                    </div>
                  )}
                  {mobileOtpSent && !mobileOtpVerified && (
                    <div className="mt-2 flex gap-2">
                      <input type="text" value={mobileOtp} onChange={(e) => setMobileOtp(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))} placeholder="Enter 6-digit OTP" maxLength={6} className="flex-1 px-3 py-2 border border-gray-200 rounded-md focus:ring-2 focus:ring-[#193C06] outline-none placeholder-gray-400 text-sm" />
                      <button type="button" onClick={verifyMobileOtp} className="px-3 py-2 bg-green-600 text-white text-sm rounded-md hover:bg-green-700 whitespace-nowrap">
                        Verify
                      </button>
                    </div>
                  )}
                  {otpError && <div className="text-sm text-red-600 mt-1">{otpError}</div>}
                </div>
                <div>
                  <p className="text-xs font-semibold text-gray-500 mb-1.5">I am a</p>
                  <div className="grid grid-cols-4 gap-2">
                    {ROLES.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => setRole(r.id)}
                        className={`px-2 py-2 text-xs font-semibold rounded-md border transition-colors ${role === r.id ? 'bg-[#193C06] text-white border-[#193C06]' : 'bg-white text-gray-600 border-gray-200 hover:border-[#193C06]'}`}
                      >
                        {r.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <input name="password" type={showPassword ? 'text' : 'password'} value={signupData.password} onChange={handleSignupChange} placeholder="Create a password (at least 8 characters)" required className="w-full px-3 py-2 border border-gray-200 rounded-md focus:ring-2 focus:ring-[#193C06] outline-none placeholder-gray-400" />
                </div>
                {error && <div className="text-sm text-red-600">{error}</div>}
                <button type="submit" disabled={loading} className="w-full py-2 rounded-md bg-[#193C06] text-white font-semibold hover:bg-[#0f2604] transition-colors disabled:opacity-60">{loading ? 'Creating account...' : 'Create account'}</button>
                <div className="text-center text-sm text-gray-600">Already have an account? <button type="button" onClick={() => setSignupMode('login')} className="text-[#193C06] font-semibold">Sign in</button></div>

              </form>
            )}
          </div>
        </div>
      </div>

      {/* Forgot Password Modal */}
      {showForgotPassword && (
        <div className="fixed inset-0 z-[1000] flex items-center justify-center">
          <div className="absolute inset-0 bg-black/30 backdrop-blur-sm" onClick={() => setShowForgotPassword(false)}></div>
          <div className="relative w-full max-w-md mx-4 bg-white rounded-2xl shadow-xl p-8">
            <button onClick={() => setShowForgotPassword(false)} className="absolute top-4 right-4 text-gray-400 hover:text-gray-600">✕</button>

            <div className="text-center mb-6">
              <h2 className="text-2xl font-semibold text-gray-800 mb-2">Forgot Password?</h2>
              <p className="text-sm text-gray-500">Enter your email address and we'll send you a link to reset your password.</p>
            </div>

            {!forgotSuccess ? (
              <form onSubmit={handleForgotPassword} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Email Address</label>
                  <input
                    type="email"
                    value={forgotEmail}
                    onChange={(e) => setForgotEmail(e.target.value)}
                    placeholder="Enter your email"
                    required
                    className="w-full px-4 py-3 border border-gray-200 rounded-lg focus:ring-2 focus:ring-[#193C06] focus:border-transparent outline-none transition"
                  />
                </div>
                {forgotError && <div className="text-sm text-red-600">{forgotError}</div>}
                <button type="submit" className="w-full py-3 rounded-lg bg-[#193C06] text-white font-semibold hover:bg-[#0f2604] transition">
                  Send Reset Link
                </button>
                <button type="button" onClick={() => setShowForgotPassword(false)} className="w-full py-2 text-sm text-gray-600 hover:text-gray-800 transition">
                  Back to Login
                </button>
              </form>
            ) : (
              <div className="text-center space-y-4">
                <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto">
                  <svg className="w-8 h-8 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                </div>
                <h3 className="text-lg font-semibold text-gray-800">Check Your Email</h3>
                <p className="text-sm text-gray-500">We've sent a password reset link to your email address. Please check your inbox and follow the instructions.</p>
                <button onClick={() => { setShowForgotPassword(false); setForgotSuccess(false) }} className="w-full py-3 rounded-lg bg-[#193C06] text-white font-semibold hover:bg-[#0f2604] transition">
                  Back to Login
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  )
}

export default Signup
