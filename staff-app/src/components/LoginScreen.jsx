import { useState } from 'react'
import {
  CheckCircle2,
  Presentation,
  UserCog,
  Landmark,
  Mail,
  Lock,
  Eye,
  EyeOff,
  ArrowRight,
  Loader2,
  AlertCircle,
} from 'lucide-react'
import { ROLE_PRESETS, normalizeRoleKey, useAuth } from '../context/AuthContext'
import { CampuslyLogo } from './CampuslyLogo'

const ROLE_CARDS = [
  {
    key: 'faculty',
    label: 'Faculty',
    email: ROLE_PRESETS.faculty.placeholderEmail,
    Icon: Presentation,
  },
  {
    key: 'hod',
    label: 'HOD',
    email: ROLE_PRESETS.hod.placeholderEmail,
    Icon: UserCog,
  },
  {
    key: 'principal',
    label: 'Principal',
    email: ROLE_PRESETS.principal.placeholderEmail,
    Icon: Landmark,
  },
]

export function LoginScreen() {
  const {
    preferredRole,
    setPreferredRole,
    signInWithRole,
    sendPasswordReset,
    authError,
    setAuthError,
  } = useAuth()

  const [selectedRole, setSelectedRole] = useState(normalizeRoleKey(preferredRole))
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [notice, setNotice] = useState('')

  const activeConfig = ROLE_PRESETS[selectedRole] || ROLE_PRESETS.faculty

  const handleSelectRole = (role) => {
    const normalized = normalizeRoleKey(role)
    setSelectedRole(normalized)
    setPreferredRole(normalized)
    setAuthError('')
    setNotice('')
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setNotice('')
    if (!email.trim() || !password) {
      setAuthError('Please enter your institutional email and password.')
      return
    }
    setSubmitting(true)
    await signInWithRole({ email, password, role: selectedRole })
    setSubmitting(false)
  }

  const handleForgotPassword = async () => {
    setAuthError('')
    setNotice('')
    const targetEmail = email.trim()
    if (!targetEmail) {
      setAuthError('Enter your institutional email above to send a reset link.')
      return
    }
    const { error } = await sendPasswordReset(targetEmail)
    if (error) {
      setAuthError(error.message)
    } else {
      setNotice(`Password reset link sent to ${targetEmail}.`)
    }
  }

  return (
    <main className="h-full w-full px-4 pt-[max(env(safe-area-inset-top),32px)] sm:pt-5 pb-[max(env(safe-area-inset-bottom),12px)] flex flex-col justify-between gap-3 overflow-hidden">
      {/* Top Brand Header */}
      <header className="flex flex-col items-center text-center gap-1.5 pt-2 shrink-0">
        <CampuslyLogo stacked size="lg" />
        <p className="font-body text-body-sm text-light-on-surface-variant">
          Select your institutional role to sign in
        </p>
      </header>

      {/* Interactive 3-Role Selector + Elevated Input Card */}
      <section className="flex flex-col gap-4 shrink-0">
        <div
          id="role-selector"
          className="grid grid-cols-3 gap-2.5"
          role="radiogroup"
          aria-label="Select staff role"
        >
          {ROLE_CARDS.map(({ key, label, email: placeholderEmail, Icon }) => {
            const isActive = selectedRole === key
            return (
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={isActive}
                data-role={key}
                data-email={placeholderEmail}
                onClick={() => handleSelectRole(key)}
                className={`relative rounded-md border p-3 flex flex-col items-center gap-1.5 text-center transition-colors duration-state-change ease-state-change focus:outline-none focus-visible:ring-2 focus-visible:ring-light-primary cursor-pointer ${
                  isActive
                    ? 'border-light-secondary bg-light-primary-container'
                    : 'border-light-outline-variant bg-light-surface hover:bg-light-surface-container-low'
                }`}
              >
                {isActive && (
                  <CheckCircle2
                    className="w-4 h-4 text-light-secondary absolute top-2 right-2"
                    strokeWidth={2.2}
                    aria-hidden="true"
                  />
                )}
                <Icon
                  className={`w-[22px] h-[22px] ${
                    isActive ? 'text-light-secondary' : 'text-light-on-surface-variant'
                  }`}
                  strokeWidth={1.9}
                  aria-hidden="true"
                />
                <span className="font-label text-label-md text-light-on-surface">
                  {label}
                </span>
              </button>
            )
          })}
        </div>

        {/* Elevated Input Card */}
        <article className="bg-light-surface border border-light-outline-variant rounded-md p-5 flex flex-col gap-4">
          <form id="mobile-login-form" className="flex flex-col gap-4" onSubmit={handleSubmit}>
            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-md text-light-on-surface">
                Institutional Email
              </span>
              <div className="relative flex items-center">
                <Mail
                  aria-hidden="true"
                  className="w-[18px] h-[18px] text-light-outline absolute left-3.5 pointer-events-none"
                />
                <input
                  id="role-email-input"
                  type="email"
                  name="email"
                  autoComplete="email"
                  inputMode="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={activeConfig.placeholderEmail}
                  className="w-full rounded border border-light-outline-variant bg-light-surface pl-10 pr-3.5 py-2.5 text-body-md text-light-on-surface placeholder:text-light-outline focus:border-light-primary focus:ring-2 focus:ring-light-primary-container focus:outline-none"
                />
              </div>
            </label>

            <label className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-label text-label-md text-light-on-surface">
                  Password
                </span>
                <button
                  type="button"
                  onClick={handleForgotPassword}
                  className="font-label text-label-md text-light-secondary hover:underline focus:outline-none cursor-pointer"
                >
                  Forgot?
                </button>
              </div>
              <div className="relative flex items-center">
                <Lock
                  aria-hidden="true"
                  className="w-[18px] h-[18px] text-light-outline absolute left-3.5 pointer-events-none"
                />
                <input
                  id="mobile-password"
                  type={showPassword ? 'text' : 'password'}
                  name="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full rounded border border-light-outline-variant bg-light-surface pl-10 pr-10 py-2.5 text-body-md text-light-on-surface placeholder:text-light-outline focus:border-light-primary focus:ring-2 focus:ring-light-primary-container focus:outline-none"
                />
                <button
                  type="button"
                  id="mobile-toggle-pw"
                  aria-label="Toggle password visibility"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 rounded-sm text-light-outline hover:text-light-on-surface focus:outline-none focus-visible:ring-2 focus-visible:ring-light-primary cursor-pointer"
                >
                  {showPassword ? (
                    <EyeOff className="w-[18px] h-[18px]" aria-hidden="true" />
                  ) : (
                    <Eye className="w-[18px] h-[18px]" aria-hidden="true" />
                  )}
                </button>
              </div>
            </label>

            {authError && (
              <div
                role="alert"
                className="rounded bg-absent-bg border border-absent-border px-3 py-2 flex items-start gap-2 text-absent-text"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span className="font-body text-body-sm">{authError}</span>
              </div>
            )}

            {notice && (
              <div
                role="status"
                className="rounded bg-present-bg border border-present-border px-3 py-2 font-body text-body-sm text-present-text"
              >
                {notice}
              </div>
            )}
          </form>
        </article>
      </section>

      {/* Thumb-Friendly Bottom-Anchored Sign In Action */}
      <footer className="flex flex-col gap-2.5 pb-1 shrink-0">
        <button
          id="role-submit-btn"
          form="mobile-login-form"
          type="submit"
          disabled={submitting}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-3.5 rounded bg-light-primary text-light-on-primary hover:opacity-95 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-2 transition-colors duration-state-change ease-state-change cursor-pointer"
        >
          {submitting ? (
            <>
              <Loader2 className="w-[18px] h-[18px] animate-spin" aria-hidden="true" />
              <span className="font-label text-label-lg">Verifying Directory...</span>
            </>
          ) : (
            <>
              <span id="role-submit-label" className="font-label text-label-lg">
                Sign In as {activeConfig.label}
              </span>
              <ArrowRight className="w-[18px] h-[18px]" aria-hidden="true" />
            </>
          )}
        </button>

        <p className="font-mono text-mono-sm text-center text-light-outline">
          Campusly v2 • Unified SSO
        </p>
      </footer>
    </main>
  )
}
