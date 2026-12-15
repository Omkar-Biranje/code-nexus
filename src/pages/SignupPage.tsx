import { useState, type FormEvent } from 'react'
import { ArrowRight, Eye, EyeOff, GraduationCap, Mail, Network, UserRound } from 'lucide-react'
import { Link, useNavigate } from 'react-router'
import { getSupabaseClient } from '../lib/supabase'
import { supabaseConfigMessage } from '../lib/env'
import { authActionErrorMessage } from '../lib/authErrors'
import SupportLink from '../components/ui/SupportLink'

function SignupPage() {
  const navigate = useNavigate()
  const [fullName, setFullName] = useState('')
  const [college, setCollege] = useState('')
  const [branch, setBranch] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)
  const [termsAccepted, setTermsAccepted] = useState(false)
  const [resendBusy, setResendBusy] = useState(false)
  const [resendNotice, setResendNotice] = useState('')
  const [resendError, setResendError] = useState('')

  async function handleResendConfirmation() {
    const supabase = getSupabaseClient()
    if (!supabase) {
      setResendError(supabaseConfigMessage)
      return
    }

    setResendError('')
    setResendNotice('')
    setResendBusy(true)
    try {
      const { error: resendError } = await supabase.auth.resend({
        type: 'signup',
        email: email.trim(),
        options: { emailRedirectTo: window.location.origin + '/login?confirmed=1' },
      })
      if (resendError) throw resendError
      setResendNotice('If this address is eligible, a new confirmation message should arrive soon. Check your inbox and spam folder.')
    } catch (caught) {
      setResendError(authActionErrorMessage(caught))
    } finally {
      setResendBusy(false)
    }
  }
  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    if (!termsAccepted) {
      setError('Please review and accept the Terms of Use and Privacy Notice.')
      return
    }
    if (password.length < 8) {
      setError('Use a password with at least 8 characters.')
      return
    }
    if (password !== confirmPassword) {
      setError('Your passwords do not match.')
      return
    }

    const supabase = getSupabaseClient()
    if (!supabase) {
      setError(supabaseConfigMessage)
      return
    }

    setBusy(true)
    try {
      const { data, error: signUpError } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: `${window.location.origin}/login?confirmed=1`,
          data: {
            full_name: fullName.trim(),
            college: college.trim() || null,
            branch: branch.trim() || null,
            terms_accepted_at: new Date().toISOString(),
            privacy_notice_version: '2026-12-15',
          },
        },
      })
      if (signUpError) throw signUpError

      if (data.session) {
        navigate('/dashboard', { replace: true })
      } else {
        setSuccess(true)
      }
    } catch (caught) {
      setError(authActionErrorMessage(caught))
    } finally {
      setBusy(false)
    }
  }

  if (success) {
    return (
      <section className="cnx-page-shell mx-auto w-full max-w-3xl px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
        <div className="rounded-3xl border border-[#E5EAF2] bg-white p-8 text-center shadow-xl shadow-[#172033]/5 sm:p-12">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
            <Mail className="h-7 w-7" aria-hidden="true" />
          </div>
          <p className="mt-7 text-sm font-semibold text-[#4263EB]">One last step</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#172033]">Check your inbox</h1>
          <p className="mx-auto mt-4 max-w-xl text-sm leading-7 text-[#65738B]">
            We received the sign-up request for <strong className="font-semibold text-[#172033]">{email}</strong>.
            If this address is eligible for a new account, a confirmation message should arrive. Check your inbox and spam folder.
          </p>
          <Link to={'/login?resend=1&email=' + encodeURIComponent(email)} className="mt-8 inline-flex items-center justify-center gap-2 rounded-xl bg-[#4263EB] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#3556d8]">
            Continue to sign in <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
          <div className="mt-6 space-y-3">
            <button
              type="button"
              onClick={() => void handleResendConfirmation()}
              disabled={resendBusy}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#DCE3EF] px-5 py-3 text-sm font-semibold text-[#4263EB] transition hover:bg-[#F5F7FF] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {resendBusy ? 'Sending confirmation email…' : 'Resend confirmation email'}
            </button>
            {resendNotice ? <p role="status" aria-live="polite" className="text-sm leading-6 text-emerald-800">{resendNotice}</p> : null}
            {resendError ? <p role="alert" aria-live="assertive" className="text-sm leading-6 text-rose-700">{resendError}</p> : null}
          </div>
          <SupportLink className="mt-5 text-center" />        </div>
      </section>
    )
  }

  return (
    <section className="mx-auto grid w-full max-w-6xl items-center gap-10 px-4 py-10 sm:px-6 lg:grid-cols-[0.9fr_1.1fr] lg:px-8 lg:py-16">
      <div className="hidden rounded-3xl bg-[#172033] p-10 text-white shadow-xl shadow-[#172033]/10 lg:block">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10 text-white">
          <Network className="h-6 w-6" aria-hidden="true" />
        </div>
        <p className="mt-12 text-sm font-semibold uppercase tracking-[0.2em] text-[#AFC0FF]">CODE NEXUS</p>
        <h1 className="mt-4 max-w-md text-4xl font-semibold leading-tight tracking-tight">
          Build with people who bring your ideas to life.
        </h1>
        <p className="mt-5 max-w-md text-base leading-7 text-white/70">
          Create your account to save hackathons, find teammates, and keep your project work moving.
        </p>
        <div className="mt-12 space-y-4 text-sm text-white/75">
          <div className="flex items-center gap-3"><GraduationCap className="h-5 w-5 text-[#AFC0FF]" /> Student-friendly opportunity discovery</div>
          <div className="flex items-center gap-3"><UserRound className="h-5 w-5 text-[#AFC0FF]" /> Teammates matched by skills and goals</div>
        </div>
      </div>

      <div className="mx-auto w-full max-w-xl">
        <div className="mb-8 lg:hidden">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#4263EB]">CODE NEXUS</p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight text-[#172033]">Discover. Connect. Build.</h1>
        </div>
        <div className="rounded-3xl border border-[#E5EAF2] bg-white p-6 shadow-xl shadow-[#172033]/5 sm:p-9">
          <p className="text-sm font-semibold text-[#4263EB]">Get started for free</p>
          <h2 className="mt-2 text-3xl font-semibold tracking-tight text-[#172033]">Create your account</h2>
          <p className="mt-3 text-sm leading-6 text-[#65738B]">A few details help us set up your student profile.</p>

          {error ? (
            <div role="alert" aria-live="assertive" aria-atomic="true" className="mt-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm leading-6 text-rose-700">{error}</div>
          ) : null}

          <form className="mt-7 space-y-4" onSubmit={handleSubmit}>
            <div>
              <label htmlFor="signup-name" className="mb-2 block text-sm font-semibold text-[#172033]">Full name</label>
              <div className="relative">
                <UserRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8995A9]" aria-hidden="true" />
                <input id="signup-name" autoComplete="name" required maxLength={100} value={fullName} onChange={(event) => setFullName(event.target.value)} placeholder="Your name" className="w-full rounded-xl border border-[#DCE3EF] bg-white py-3 pl-10 pr-4 text-sm text-[#172033] outline-none transition placeholder:text-[#9AA5B5] focus:border-[#4263EB] focus:ring-4 focus:ring-[#4263EB]/10" />
              </div>
            </div>

            <div>
              <label htmlFor="signup-email" className="mb-2 block text-sm font-semibold text-[#172033]">College email or personal email</label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8995A9]" aria-hidden="true" />
                <input id="signup-email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" className="w-full rounded-xl border border-[#DCE3EF] bg-white py-3 pl-10 pr-4 text-sm text-[#172033] outline-none transition placeholder:text-[#9AA5B5] focus:border-[#4263EB] focus:ring-4 focus:ring-[#4263EB]/10" />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="signup-college" className="mb-2 block text-sm font-semibold text-[#172033]">College <span className="font-normal text-[#8995A9]">(optional)</span></label>
                <div className="relative">
                  <GraduationCap className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8995A9]" aria-hidden="true" />
                  <input id="signup-college" maxLength={120} value={college} onChange={(event) => setCollege(event.target.value)} placeholder="Your college" className="w-full rounded-xl border border-[#DCE3EF] bg-white py-3 pl-10 pr-3 text-sm text-[#172033] outline-none transition placeholder:text-[#9AA5B5] focus:border-[#4263EB] focus:ring-4 focus:ring-[#4263EB]/10" />
                </div>
              </div>
              <div>
                <label htmlFor="signup-branch" className="mb-2 block text-sm font-semibold text-[#172033]">Branch <span className="font-normal text-[#8995A9]">(optional)</span></label>
                <input id="signup-branch" maxLength={60} value={branch} onChange={(event) => setBranch(event.target.value)} placeholder="e.g. CSE" className="w-full rounded-xl border border-[#DCE3EF] bg-white px-3 py-3 text-sm text-[#172033] outline-none transition placeholder:text-[#9AA5B5] focus:border-[#4263EB] focus:ring-4 focus:ring-[#4263EB]/10" />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="signup-password" className="mb-2 block text-sm font-semibold text-[#172033]">Password</label>
                <div className="relative">
                  <input id="signup-password" type={showPassword ? 'text' : 'password'} autoComplete="new-password" aria-describedby="signup-password-guidance" minLength={8} required value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 8 characters" className="w-full rounded-xl border border-[#DCE3EF] bg-white px-3 py-3 pr-10 text-sm text-[#172033] outline-none transition placeholder:text-[#9AA5B5] focus:border-[#4263EB] focus:ring-4 focus:ring-[#4263EB]/10" />
                  <button type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'} className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8995A9] hover:text-[#4263EB]">
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <div>
                <label htmlFor="signup-confirm" className="mb-2 block text-sm font-semibold text-[#172033]">Confirm password</label>
                <input id="signup-confirm" type="password" autoComplete="new-password" required value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} placeholder="Re-enter password" className="w-full rounded-xl border border-[#DCE3EF] bg-white px-3 py-3 text-sm text-[#172033] outline-none transition placeholder:text-[#9AA5B5] focus:border-[#4263EB] focus:ring-4 focus:ring-[#4263EB]/10" />
              </div>
            </div>
            <p id="signup-password-guidance" className="text-xs leading-5 text-[#8995A9]">Use at least 8 characters. A unique passphrase of 12 or more characters is recommended.</p>

            <label className="flex items-start gap-3 text-xs leading-5 text-[#65738B]">
              <input type="checkbox" checked={termsAccepted} onChange={event => setTermsAccepted(event.target.checked)} className="mt-0.5 h-4 w-4 rounded border-[#CBD5E1] text-[#4263EB] focus:ring-[#4263EB]" />
              <span>I agree to the <Link to="/terms" className="font-semibold text-[#4263EB] underline">Terms of Use</Link> and acknowledge the <Link to="/privacy" className="font-semibold text-[#4263EB] underline">Privacy Notice</Link>.</span>
            </label>
            <p className="text-xs leading-5 text-[#8995A9]">Your college and branch help personalise your student profile and give potential teammates useful context.</p>
            <button type="submit" disabled={busy || !termsAccepted} className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#4263EB] px-5 py-3.5 text-sm font-semibold text-white shadow-lg shadow-[#4263EB]/20 transition hover:bg-[#3556d8] disabled:cursor-not-allowed disabled:opacity-60">
              {busy ? 'Creating account…' : 'Create account'}
              {!busy ? <ArrowRight className="h-4 w-4" aria-hidden="true" /> : null}
            </button>
          </form>

          <p className="mt-8 border-t border-[#EEF1F6] pt-6 text-center text-sm text-[#65738B]">
            Already have an account? <Link to="/login" className="font-semibold text-[#4263EB] hover:text-[#2949c8]">Sign in</Link>
          </p>
          <p className="mt-5 text-center text-xs leading-5 text-[#8995A9]">
            By creating an account, you agree to use Code Nexus responsibly and keep your sign-in details secure.
          </p>
          <SupportLink className="mt-5 text-center" />
        </div>
      </div>
    </section>
  )
}

export default SignupPage
