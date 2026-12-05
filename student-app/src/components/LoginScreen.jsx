import React, { useEffect, useRef, useState } from 'react'
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Fingerprint,
  Info,
  Loader2,
  Lock,
  Mail,
  UserCheck,
} from 'lucide-react'
import CampuslyStudentLogo from '../assets/CampuslyStudentLogo'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'

const BIOMETRIC_STORAGE_KEY = 'campusly_student_biometric_v2'
const REMEMBER_USN_KEY = 'campusly_student_remember_usn'

export default function LoginScreen() {
  const { refreshStudent } = useAuth()

  const [mode, setMode] = useState('signin') // 'signin' | 'activate'
  const [usn, setUsn] = useState(() => localStorage.getItem(REMEMBER_USN_KEY) || '')
  const [email, setEmail] = useState('')
  const [emailTouched, setEmailTouched] = useState(false)
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [rememberMe, setRememberMe] = useState(() => Boolean(localStorage.getItem(REMEMBER_USN_KEY)))

  const [submitting, setSubmitting] = useState(false)
  const [lookingUpUsn, setLookingUpUsn] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [infoBanner, setInfoBanner] = useState('')
  const [toastMsg, setToastMsg] = useState('')
  const [offerSwitchToSignIn, setOfferSwitchToSignIn] = useState(false)
  const [studentPreview, setStudentPreview] = useState(null)

  const lastLookedUpUsnRef = useRef('')

  const fallbackStudentEmail = (cleanUsn) => `${cleanUsn.toLowerCase()}@student.campusly.edu`

  const showToast = (msg) => {
    setToastMsg(msg)
  }

  useEffect(() => {
    if (!toastMsg) return undefined
    const timer = setTimeout(() => setToastMsg(''), 3500)
    return () => clearTimeout(timer)
  }, [toastMsg])

  const handleUsnChange = (e) => {
    const formatted = e.target.value.toUpperCase().replace(/\s+/g, '')
    setUsn(formatted)
    setErrorMsg('')
    setOfferSwitchToSignIn(false)
    if (formatted.length < 10) {
      setStudentPreview(null)
    }
  }

  const lookupActivationPreview = async (targetUsn) => {
    const cleanUsn = targetUsn.trim().toUpperCase()
    if (!cleanUsn || cleanUsn.length < 6) return
    if (lastLookedUpUsnRef.current === cleanUsn && studentPreview?.usn === cleanUsn) return

    lastLookedUpUsnRef.current = cleanUsn
    setLookingUpUsn(true)
    try {
      const { data, error } = await supabase.rpc('get_student_login_info', { p_usn: cleanUsn })
      if (error || !data?.ok) {
        setStudentPreview(null)
        return
      }
      setStudentPreview(data)
      if (!emailTouched) {
        setEmail(data.email || fallbackStudentEmail(cleanUsn))
      }
      if (data.is_activated) {
        setOfferSwitchToSignIn(true)
        setInfoBanner(`${data.name} (${data.usn}) is already activated. You can sign in directly.`)
      } else {
        setOfferSwitchToSignIn(false)
        setInfoBanner(`Welcome, ${data.name}! Verify your email and set a password to activate your USN.`)
      }
    } finally {
      setLookingUpUsn(false)
    }
  }

  useEffect(() => {
    if (mode === 'activate' && usn.length === 10) {
      lookupActivationPreview(usn)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, usn])

  const switchMode = (nextMode) => {
    setMode(nextMode)
    setErrorMsg('')
    setInfoBanner('')
    setOfferSwitchToSignIn(false)
    setPassword('')
    if (nextMode === 'activate' && usn.trim().length >= 6) {
      lookupActivationPreview(usn)
    }
  }

  const persistLoginFlags = (cleanUsn, resolvedEmail) => {
    if (rememberMe) {
      localStorage.setItem(REMEMBER_USN_KEY, cleanUsn)
    } else {
      localStorage.removeItem(REMEMBER_USN_KEY)
    }
    localStorage.setItem(
      BIOMETRIC_STORAGE_KEY,
      JSON.stringify({ usn: cleanUsn, email: resolvedEmail, enabledAt: Date.now() })
    )
  }

  const handleSignIn = async (e) => {
    e.preventDefault()
    const cleanUsn = usn.trim().toUpperCase()
    if (!cleanUsn) {
      setErrorMsg('Please enter your 10-character USN (e.g., 2JR23EC002).')
      return
    }
    if (!password) {
      setErrorMsg('Please enter your password.')
      return
    }

    setSubmitting(true)
    setErrorMsg('')
    setInfoBanner('')

    try {
      const { data, error } = await supabase.rpc('get_student_login_info', { p_usn: cleanUsn })
      if (error) {
        setErrorMsg(error.message || 'Could not look up USN.')
        return
      }
      if (!data?.ok) {
        setErrorMsg(data?.error || 'USN not found in student directory.')
        return
      }

      if (!data.is_activated) {
        const resolvedEmail = data.email || fallbackStudentEmail(cleanUsn)
        setUsn(data.usn || cleanUsn)
        setEmail(resolvedEmail)
        setEmailTouched(false)
        setStudentPreview(data)
        setPassword('')
        setOfferSwitchToSignIn(false)
        setMode('activate')
        setInfoBanner(`First time here, ${data.name}? Set a password to activate your USN.`)
        return
      }

      const loginEmail = data.email || fallbackStudentEmail(cleanUsn)
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: loginEmail,
        password,
      })

      if (signInError) {
        setErrorMsg(signInError.message || 'Invalid password. Please try again.')
        return
      }

      persistLoginFlags(cleanUsn, loginEmail)
      await refreshStudent()
    } catch (err) {
      setErrorMsg(err?.message || 'Unexpected error during sign in.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleActivate = async (e) => {
    e.preventDefault()
    const cleanUsn = usn.trim().toUpperCase()
    const cleanEmail = email.trim().toLowerCase()

    if (!cleanUsn) {
      setErrorMsg('Please enter your USN.')
      return
    }
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setErrorMsg('Please enter a valid email address.')
      return
    }
    if (password.length < 6) {
      setErrorMsg('Password must be at least 6 characters.')
      return
    }

    setSubmitting(true)
    setErrorMsg('')
    setOfferSwitchToSignIn(false)

    try {
      const { data, error } = await supabase.rpc('get_student_login_info', { p_usn: cleanUsn })
      if (error) {
        setErrorMsg(error.message || 'Could not verify USN.')
        return
      }
      if (!data?.ok) {
        setErrorMsg(data?.error || 'USN not found in student directory.')
        return
      }

      if (data.is_activated) {
        setStudentPreview(data)
        setOfferSwitchToSignIn(true)
        setErrorMsg(`This USN (${cleanUsn}) is already activated. Please sign in with your password.`)
        return
      }

      const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          data: {
            usn: cleanUsn,
            name: data.name,
            role: 'student',
          },
        },
      })

      if (signUpError) {
        setErrorMsg(signUpError.message || 'Failed to create login credentials.')
        return
      }

      if (!signUpData?.session) {
        const { error: fallbackSignInErr } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        })
        if (fallbackSignInErr) {
          setErrorMsg('Account created, but email confirmation is required before claiming your USN.')
          return
        }
      }

      const { data: claimData, error: claimError } = await supabase.rpc('claim_student_account', {
        p_usn: cleanUsn,
        p_email: cleanEmail,
      })

      if (claimError) {
        setErrorMsg(claimError.message || 'Failed to link your student profile.')
        return
      }
      if (!claimData?.ok) {
        setErrorMsg(claimData?.error || 'Could not claim student account.')
        return
      }

      persistLoginFlags(cleanUsn, cleanEmail)
      await refreshStudent()
    } catch (err) {
      setErrorMsg(err?.message || 'Unexpected error during activation.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleBiometricSignIn = async () => {
    setErrorMsg('')
    const rawFlag = localStorage.getItem(BIOMETRIC_STORAGE_KEY)
    if (!rawFlag) {
      showToast('Enable after first USN login')
      return
    }

    let parsed = null
    try {
      parsed = JSON.parse(rawFlag)
    } catch {
      showToast('Enable after first USN login')
      return
    }

    if (parsed?.usn) {
      setUsn(parsed.usn)
    }

    const {
      data: { session: activeSession },
    } = await supabase.auth.getSession()

    if (activeSession?.user?.id) {
      const profile = await refreshStudent()
      if (profile) return
    }

    showToast(`Saved USN ${parsed?.usn || ''} loaded — enter password to unlock session`)
  }

  return (
    <div className="h-dvh w-screen overflow-y-auto overscroll-contain no-scrollbar bg-[#F4F7FB] text-[#0F172A] flex justify-center">
      <div className="w-full max-w-[430px] min-h-dvh overflow-y-auto overscroll-contain pb-10 pt-[max(env(safe-area-inset-top),32px)] px-4 flex flex-col justify-between">
        <div>
          {/* Top Header Row */}
          <div className="flex items-center justify-between gap-2 mb-5">
            <CampuslyStudentLogo size={34} />
            <span className="px-2.5 py-1 rounded-full bg-[#E0F2FE] border border-[#BAE6FD] text-[#0284C7] text-[11px] font-bold tracking-tight whitespace-nowrap shrink-0">
              AY 2026-27
            </span>
          </div>

          {/* Toast Pill */}
          {toastMsg && (
            <div className="mb-3 rounded-xl bg-[#0F172A] text-white px-3.5 py-2.5 text-[12px] font-medium flex items-center gap-2 shadow-sm">
              <Fingerprint className="w-4 h-4 text-[#38BDF8] shrink-0" />
              <span>{toastMsg}</span>
            </div>
          )}

          {/* White Card Container */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
            <div className="mb-4">
              <h1
                className="text-[20px] font-bold tracking-tight text-[#0F172A]"
                style={{ fontFamily: '"Mulish", sans-serif' }}
              >
                {mode === 'signin' ? 'Sign in to your account' : 'Activate your USN'}
              </h1>
              <p className="mt-1 text-[13px] text-[#64748B]">
                {mode === 'signin'
                  ? 'Access live attendance, timetable & classmate notes'
                  : 'Verify your student email and set a password'}
              </p>
            </div>

            {infoBanner && (
              <div className="mb-4 rounded-xl bg-[#E0F2FE] border border-[#BAE6FD] px-3.5 py-2.5 flex items-start gap-2.5 text-[12px] text-[#0369A1]">
                <Info className="w-4 h-4 mt-0.5 shrink-0 text-[#0284C7]" />
                <div className="flex-1 leading-snug">{infoBanner}</div>
              </div>
            )}

            {errorMsg && (
              <div className="mb-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3.5 py-2.5 flex items-start gap-2.5 text-[12px] text-[#DC2626]">
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                <div className="flex-1 leading-snug">
                  <p>{errorMsg}</p>
                  {offerSwitchToSignIn && (
                    <button
                      type="button"
                      onClick={() => switchMode('signin')}
                      className="mt-1.5 inline-flex items-center gap-1 font-semibold text-[#0284C7] hover:underline cursor-pointer"
                    >
                      Switch back to Sign In
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            )}

            {mode === 'signin' ? (
              <form onSubmit={handleSignIn} className="space-y-4">
                <div>
                  <label className="block text-[12px] font-semibold text-[#0F172A] mb-1.5">
                    Student USN
                  </label>
                  <div className="relative">
                    <UserCheck className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={usn}
                      onChange={handleUsnChange}
                      placeholder="e.g. 2JR23EC002"
                      maxLength={12}
                      autoCapitalize="characters"
                      autoComplete="username"
                      spellCheck={false}
                      className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-[#F8FAFC] border border-slate-200 text-[14px] font-mono font-semibold uppercase tracking-wide text-[#0F172A] placeholder:text-slate-400 placeholder:font-sans placeholder:normal-case placeholder:font-normal focus:outline-none focus:border-[#0284C7] focus:ring-2 focus:ring-[#E0F2FE]"
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-[#64748B]">
                    10-character University Seat Number
                  </p>
                </div>

                <div>
                  <label className="block text-[12px] font-semibold text-[#0F172A] mb-1.5">
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value)
                        setErrorMsg('')
                      }}
                      placeholder="Enter your password"
                      autoComplete="current-password"
                      className="w-full h-11 pl-10 pr-11 rounded-xl bg-[#F8FAFC] border border-slate-200 text-[14px] text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:border-[#0284C7] focus:ring-2 focus:ring-[#E0F2FE]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 text-[12px]">
                  <label className="inline-flex items-center gap-2 text-[#0F172A] font-medium cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-300 text-[#0284C7] focus:ring-[#0284C7]"
                    />
                    <span>Remember me</span>
                  </label>

                  <button
                    type="button"
                    onClick={() =>
                      setInfoBanner(
                        'Forgot password? Contact your department HOD to reset or verify your registered student email.'
                      )
                    }
                    className="font-semibold text-[#0284C7] hover:underline cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full h-11 rounded-xl bg-gradient-to-r from-[#0284C7] to-[#2563EB] text-white font-semibold text-[14px] flex items-center justify-center gap-2 shadow-xs hover:opacity-95 active:scale-[0.99] transition disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Signing In...</span>
                    </>
                  ) : (
                    <>
                      <span>Sign In</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>

                {/* Divider */}
                <div className="relative py-1 flex items-center">
                  <div className="flex-1 border-t border-slate-200" />
                  <span className="px-3 text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                    or quick biometric
                  </span>
                  <div className="flex-1 border-t border-slate-200" />
                </div>

                <button
                  type="button"
                  onClick={handleBiometricSignIn}
                  className="w-full h-11 rounded-xl bg-white border border-slate-200 hover:border-[#0284C7] text-[#0F172A] font-semibold text-[13px] flex items-center justify-center gap-2 active:scale-[0.99] transition cursor-pointer"
                >
                  <Fingerprint className="w-4 h-4 text-[#0284C7]" />
                  <span>Sign in with fingerprint</span>
                </button>
              </form>
            ) : (
              <form onSubmit={handleActivate} className="space-y-4">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-[12px] font-semibold text-[#0F172A]">Student USN</label>
                    {lookingUpUsn && (
                      <span className="inline-flex items-center gap-1 text-[11px] text-[#0284C7] font-medium">
                        <Loader2 className="w-3 h-3 animate-spin" />
                        Verifying...
                      </span>
                    )}
                  </div>
                  <div className="relative">
                    <UserCheck className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={usn}
                      onChange={handleUsnChange}
                      onBlur={() => lookupActivationPreview(usn)}
                      placeholder="e.g. 2JR23EC002"
                      maxLength={12}
                      autoCapitalize="characters"
                      spellCheck={false}
                      className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-[#F8FAFC] border border-slate-200 text-[14px] font-mono font-semibold uppercase tracking-wide text-[#0F172A] placeholder:text-slate-400 placeholder:font-sans placeholder:normal-case placeholder:font-normal focus:outline-none focus:border-[#0284C7] focus:ring-2 focus:ring-[#E0F2FE]"
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-[#64748B]">
                    10-character University Seat Number
                  </p>

                  {studentPreview?.ok && (
                    <div className="mt-2 px-3 py-2 rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] flex items-center justify-between gap-2 text-[12px] text-[#059669]">
                      <span className="inline-flex items-center gap-1.5 font-semibold truncate">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{studentPreview.name}</span>
                      </span>
                      <span className="shrink-0 font-semibold">
                        Sem {studentPreview.semester} {studentPreview.branch}
                      </span>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-[12px] font-semibold text-[#0F172A] mb-1.5">
                    Student Email
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value)
                        setEmailTouched(true)
                        setErrorMsg('')
                      }}
                      placeholder="usn@student.campusly.edu"
                      autoComplete="email"
                      className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-[#F8FAFC] border border-slate-200 text-[14px] text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:border-[#0284C7] focus:ring-2 focus:ring-[#E0F2FE]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[12px] font-semibold text-[#0F172A] mb-1.5">
                    Create Password <span className="text-[#64748B] font-normal">(min 6 chars)</span>
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value)
                        setErrorMsg('')
                      }}
                      placeholder="Choose a strong password"
                      autoComplete="new-password"
                      className="w-full h-11 pl-10 pr-11 rounded-xl bg-[#F8FAFC] border border-slate-200 text-[14px] text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:border-[#0284C7] focus:ring-2 focus:ring-[#E0F2FE]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full h-11 rounded-xl bg-gradient-to-r from-[#0284C7] to-[#2563EB] text-white font-semibold text-[14px] flex items-center justify-center gap-2 shadow-xs hover:opacity-95 active:scale-[0.99] transition disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Activating Account...</span>
                    </>
                  ) : (
                    <>
                      <span>Activate &amp; Sign In</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </form>
            )}

            {/* Mode Toggle Footer */}
            <div className="mt-5 pt-4 border-t border-slate-100 text-center">
              {mode === 'signin' ? (
                <button
                  type="button"
                  onClick={() => switchMode('activate')}
                  className="text-[13px] font-semibold text-[#0284C7] hover:text-[#2563EB] cursor-pointer"
                >
                  First-time USN login? Activate your account
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => switchMode('signin')}
                  className="text-[13px] font-semibold text-[#0284C7] hover:text-[#2563EB] cursor-pointer"
                >
                  Already activated? Back to Sign In
                </button>
              )}
            </div>
          </div>
        </div>

        <p className="mt-6 text-center text-[11px] font-medium text-[#64748B]">
          Minimum 85% attendance recommended per university guidelines.
        </p>
      </div>
    </div>
  )
}
