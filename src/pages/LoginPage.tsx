import { useEffect, useState, type FormEvent } from 'react'
import { ArrowRight, Eye, EyeOff, LockKeyhole, Mail, Network, ShieldCheck } from 'lucide-react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { getSupabaseClient } from '../lib/supabase'
import { supabaseConfigMessage } from '../lib/env'
import { authActionErrorMessage, isEmailConfirmationRequired } from '../lib/authErrors'
import SupportLink from '../components/ui/SupportLink'

type FormMode = 'login' | 'forgot' | 'recovery'

function safeNextPath(value: string | null): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('://')) {
    return '/dashboard'
  }
  return value
}

function destinationLabel(path: string): string {
  if (path === '/dashboard' || path.startsWith('/dashboard/')) return 'your dashboard'
  if (path === '/skill-gaps' || path.startsWith('/skill-gaps/')) return 'your skill gap analysis'
  if (path === '/admin' || path.startsWith('/admin/')) return 'admin operations'
  if (path === '/teams' || path.startsWith('/teams/')) return 'your Team Finder'
  if (path === '/tasks' || path.startsWith('/tasks/')) return 'the Build workspace'
  if (path.startsWith('/workspace/')) return 'your team workspace'
  if (path === '/profile' || path.startsWith('/profile/')) return 'your profile'
  if (path === '/notifications' || path.startsWith('/notifications/')) return 'your notifications'
  if (path === '/organizer' || path.startsWith('/organizer/')) return 'the Organizer portal'
  if (path === '/my-registrations' || path.startsWith('/my-registrations/')) return 'your registrations'
  return 'the page you requested'
}

function LoginPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const requestedNext = searchParams.get('next')
  const safeRedirect = requestedNext ? safeNextPath(requestedNext) : null
  const redirectNotice = safeRedirect ? 'Sign in to continue to ' + destinationLabel(safeRedirect) + '.' : ''
  const [mode, setMode] = useState<FormMode>(searchParams.get('recovery') === '1' ? 'recovery' : 'login')
  const [email, setEmail] = useState(searchParams.get('email') ?? '')
  const [password, setPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState(
    searchParams.get('confirmed') === '1' ? 'Your email is confirmed. Sign in to continue.' : redirectNotice,
  )
  const [canResendConfirmation, setCanResendConfirmation] = useState(searchParams.get('resend') === '1')

  useEffect(() => {
    const supabase = getSupabaseClient()
    if (!supabase) return

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') setMode('recovery')
    })
    return () => subscription.unsubscribe()
  }, [])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setNotice('')
    setCanResendConfirmation(false)

    const supabase = getSupabaseClient()
    if (!supabase) {
      setError(supabaseConfigMessage)
      return
    }

    setBusy(true)
    try {
      if (mode === 'forgot') {
        const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: `${window.location.origin}/login?recovery=1`,
        })
        if (resetError) throw resetError
        setNotice('If this address is eligible, a password-reset message should arrive soon. Check your inbox and spam folder.')
        setMode('login')
        return
      }

      if (mode === 'recovery') {
        if (newPassword.length < 8) throw new Error('Choose a password with at least 8 characters.')
        const { error: updateError } = await supabase.auth.updateUser({ password: newPassword })
        if (updateError) throw updateError
        setNotice('Your password has been updated. You are signed in.')
        navigate('/dashboard', { replace: true })
        return
      }

      const { data, error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      })
      if (signInError) throw signInError
      if (!data.session) {
        setNotice('Sign-in was not completed. Check your email for any pending confirmation step.')
        return
      }
      navigate(safeNextPath(searchParams.get('next')), { replace: true })
    } catch (caught) {
      setError(authActionErrorMessage(caught))
      setCanResendConfirmation(isEmailConfirmationRequired(caught))
    } finally {
      setBusy(false)
    }
  }

  async function handleResendConfirmation() {
    const supabase = getSupabaseClient()
    if (!supabase) {
      setError(supabaseConfigMessage)
      return
    }
    if (!email.trim()) {
      setError('Enter your email address before requesting a confirmation link.')
      return
    }

    setError('')
    setNotice('')
    setBusy(true)
    try {
      const { error: resendError } = await supabase.auth.resend({
        type: 'signup',
        email: email.trim(),
        options: { emailRedirectTo: window.location.origin + '/login?confirmed=1' },
      })
      if (resendError) throw resendError
      setNotice('If this address is eligible, a confirmation message should arrive soon. Check your inbox and spam folder.')
      setCanResendConfirmation(false)
    } catch (caught) {
      setError(authActionErrorMessage(caught))
    } finally {
      setBusy(false)
    }
  }

  const title = mode === 'forgot' ? 'Reset your password' : mode === 'recovery' ? 'Create a new password' : 'Welcome back'
  const subtitle = mode === 'forgot'
    ? 'We will email you a secure password reset link.'
    : mode === 'recovery'
      ? 'Choose a new password for your Code Nexus account.'
      : 'Sign in to discover events, connect with builders, and manage your projects.'

  return (
    <section className="cnx-page-shell mx-auto grid w-full max-w-6xl items-center gap-10 px-4 py-10 sm:px-6 lg:grid-cols-[0.9fr_1.1fr] lg:px-8 lg:py-16">
      <div className="hidden rounded-3xl bg-[#172033] p-10 text-white shadow-xl shadow-[#172033]/10 lg:block">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10 text-white">
          <Network className="h-6 w-6" aria-hidden="true" />
        </div>
        <p className="mt-12 text-sm font-semibold uppercase tracking-[0.2em] text-[#AFC0FF]">CODE NEXUS</p>
        <h1 className="mt-4 max-w-md text-4xl font-semibold leading-tight tracking-tight">
          Your next build starts with the right connection.
        </h1>
        <p className="mt-5 max-w-md text-base leading-7 text-white/70">
          Find opportunities, meet teammates, and move from idea to submission in one place.
        </p>
        <div className="mt-12 flex items-center gap-3 text-sm text-white/75">
          <ShieldCheck className="h-5 w-5 text-[#AFC0FF]" aria-hidden="true" />
          Email-based account security with Supabase Auth
        </div>
      </div>

      <div className="mx-auto w-full max-w-xl">
        <div className="mb-8 lg:hidden">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#4263EB]">CODE NEXUS</p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight text-[#172033]">Discover. Connect. Build.</h1>
        </div>
        <div className="rounded-3xl border border-[#E5EAF2] bg-white p-6 shadow-xl shadow-[#172033]/5 sm:p-9">
          <p className="text-sm font-semibold text-[#4263EB]">Your workspace awaits</p>
          <h2 className="mt-2 text-3xl font-semibold tracking-tight text-[#172033]">{title}</h2>
          <p className="mt-3 text-sm leading-6 text-[#65738B]">{subtitle}</p>

          {notice ? (
            <div role="status" aria-live="polite" aria-atomic="true" className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm leading-6 text-emerald-800">
              {notice}
            </div>
          ) : null}
          {error ? (
            <div role="alert" aria-live="assertive" aria-atomic="true" className="mt-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm leading-6 text-rose-700">
              {error}
            </div>
          ) : null}
          {canResendConfirmation ? (
            <button
              type="button"
              onClick={() => void handleResendConfirmation()}
              disabled={busy || !email.trim()}
              className="mt-3 w-full rounded-xl border border-[#DCE3EF] px-4 py-3 text-sm font-semibold text-[#4263EB] transition hover:bg-[#F5F7FF] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy ? 'Sending confirmation link…' : 'Resend confirmation email'}
            </button>
          ) : null}

          <form className="mt-7 space-y-5" onSubmit={handleSubmit}>
            {mode !== 'recovery' ? (
              <div>
                <label htmlFor="login-email" className="mb-2 block text-sm font-semibold text-[#172033]">Email address</label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8995A9]" aria-hidden="true" />
                  <input
                    id="login-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(event) => { setEmail(event.target.value); setCanResendConfirmation(false) }}
                    placeholder="you@example.com"
                    className="w-full rounded-xl border border-[#DCE3EF] bg-white py-3 pl-10 pr-4 text-sm text-[#172033] outline-none transition placeholder:text-[#9AA5B5] focus:border-[#4263EB] focus:ring-4 focus:ring-[#4263EB]/10"
                  />
                </div>
              </div>
            ) : null}

            {mode === 'login' ? (
              <div>
                <div className="mb-2 flex items-center justify-between gap-3">
                  <label htmlFor="login-password" className="block text-sm font-semibold text-[#172033]">Password</label>
                  <button type="button" onClick={() => { setError(''); setNotice(''); setMode('forgot') }} className="text-xs font-semibold text-[#4263EB] hover:text-[#2949c8]">
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <LockKeyhole className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8995A9]" aria-hidden="true" />
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="Enter your password"
                    aria-describedby="login-password-guidance"
                    className="w-full rounded-xl border border-[#DCE3EF] bg-white py-3 pl-10 pr-12 text-sm text-[#172033] outline-none transition placeholder:text-[#9AA5B5] focus:border-[#4263EB] focus:ring-4 focus:ring-[#4263EB]/10"
                  />
                  <button type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#8995A9] hover:text-[#4263EB]">
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <p id="login-password-guidance" className="mt-2 text-xs leading-5 text-[#8995A9]">Use a unique passphrase. Longer passwords of 12 or more characters are recommended.</p>
              </div>
            ) : null}

            {mode === 'recovery' ? (
              <div>
                <label htmlFor="new-password" className="mb-2 block text-sm font-semibold text-[#172033]">New password</label>
                <input
                  id="new-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  minLength={8}
                  required
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  placeholder="At least 8 characters"
                  className="w-full rounded-xl border border-[#DCE3EF] bg-white px-4 py-3 text-sm text-[#172033] outline-none transition placeholder:text-[#9AA5B5] focus:border-[#4263EB] focus:ring-4 focus:ring-[#4263EB]/10"
                />
              </div>
            ) : null}

            <button type="submit" disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#4263EB] px-5 py-3.5 text-sm font-semibold text-white shadow-lg shadow-[#4263EB]/20 transition hover:bg-[#3556d8] disabled:cursor-not-allowed disabled:opacity-60">
              {busy ? 'Please wait…' : mode === 'forgot' ? 'Send reset link' : mode === 'recovery' ? 'Update password' : 'Sign in'}
              {!busy ? <ArrowRight className="h-4 w-4" aria-hidden="true" /> : null}
            </button>

            {mode !== 'login' ? (
              <button type="button" onClick={() => { setMode('login'); setError(''); setNotice('') }} className="w-full text-center text-sm font-semibold text-[#65738B] hover:text-[#172033]">
                Back to sign in
              </button>
            ) : null}
          </form>

          <p className="mt-8 border-t border-[#EEF1F6] pt-6 text-center text-sm text-[#65738B]">
            New to Code Nexus?{' '}
            <Link to="/signup" className="font-semibold text-[#4263EB] hover:text-[#2949c8]">Create an account</Link>
          </p>
          <p className="mt-5 text-center text-xs leading-5 text-[#8995A9]">
            Keep your password private. Code Nexus will never ask you to share a password or verification link.
          </p>
          <SupportLink className="mt-5 text-center" />
        </div>
      </div>
    </section>
  )
}

export default LoginPage
