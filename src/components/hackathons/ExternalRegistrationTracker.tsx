import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { CheckCircle2, CircleAlert, ExternalLink, LoaderCircle, RefreshCw } from 'lucide-react'
import { getSupabaseClient } from '../../lib/supabase'
import {
  getExternalRegistration,
  markExternalRegistration,
  startExternalRegistration,
  updateExternalRegistrationStatus,
  type ExternalRegistrationStatus,
} from '../../lib/externalRegistrations'
import { getButtonClassName } from '../ui/buttonStyles'

interface ExternalRegistrationTrackerProps {
  hackathonId: string
  registrationUrl: string
  providerLabel?: string | null
}

function ExternalRegistrationTracker({
  hackathonId,
  registrationUrl,
  providerLabel,
}: ExternalRegistrationTrackerProps) {
  const [userId, setUserId] = useState('')
  const [status, setStatus] = useState<ExternalRegistrationStatus | null>(null)
  const [registrationId, setRegistrationId] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let active = true
    async function load() {
      const client = getSupabaseClient()
      if (!client) {
        if (active) {
          setError('Registration tracking is not configured.')
          setLoading(false)
        }
        return
      }
      const { data: auth, error: authError } = await client.auth.getUser()
      if (!active) return
      if (authError || !auth.user) {
        setUserId('')
        setStatus(null)
        setRegistrationId('')
        setLoading(false)
        return
      }
      setUserId(auth.user.id)
      try {
        const result = await getExternalRegistration(auth.user.id, hackathonId)
        if (!active) return
        setStatus(result?.status ?? null)
        setRegistrationId(result?.id ?? '')
      } catch (caught) {
        if (active) setError(caught instanceof Error ? caught.message : 'Could not load your registration activity.')
      } finally {
        if (active) setLoading(false)
      }
    }
    void load()
    return () => { active = false }
  }, [hackathonId])

  async function beginHandoff() {
    if (!userId || saving) return
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const saved = await startExternalRegistration(userId, hackathonId, registrationUrl)
      setRegistrationId(saved.id)
      setStatus(saved.status)
      setNotice(saved.status === 'registered'
        ? 'Your completed status is already in My Registrations.'
        : 'Added to My Registrations as In progress. Finish the organiser form in the new tab; the external site does not send Code Nexus a completion signal.')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not start your registration.')
    } finally {
      setSaving(false)
    }
  }

  async function saveStatus(nextStatus: ExternalRegistrationStatus) {
    if (!userId || saving) return
    setSaving(true)
    setError('')
    setNotice('')
    try {
      if (nextStatus === 'registered') {
        const saved = await markExternalRegistration(userId, hackathonId, registrationUrl)
        setRegistrationId(saved.id)
        setStatus(saved.status)
        setNotice('Saved to My Registrations as self-reported. The external organiser has not verified this status with Code Nexus.')
      } else {
        await updateExternalRegistrationStatus(userId, registrationId, 'withdrawn')
        setStatus('withdrawn')
        setNotice('Your personal tracking status is now marked as withdrawn. This does not cancel your registration on the organiser website.')
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not update your registration activity.')
    } finally {
      setSaving(false)
    }
  }

  const badgeText = status === 'pending_external'
    ? 'In progress'
    : status === 'registered'
      ? 'Marked complete'
      : status === 'withdrawn'
        ? 'Marked withdrawn'
        : 'Not started'

  return (
    <section id="external-registration" className="mt-5 scroll-mt-28 rounded-2xl border border-[#DCE4FF] bg-gradient-to-br from-[#F7F8FF] to-white p-4 sm:p-5" aria-label="External registration">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-[#4263EB] shadow-sm ring-1 ring-[#E4E9FA]">
          {status === 'registered' ? <CheckCircle2 className="h-5 w-5" /> : <ExternalLink className="h-5 w-5" />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold text-[#24324B]">Register and track your progress</h2>
            <span className={status === 'registered'
              ? 'rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700'
              : status === 'pending_external'
                ? 'rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800'
                : 'rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600'}>
              {badgeText}
            </span>
          </div>
          <p className="mt-1 text-xs leading-5 text-[#65738B]">
            Start here to add this event to your Code Nexus activity, then finish the organiser's registration form on {providerLabel || 'the partner website'}.
          </p>
          <ol className="mt-3 grid gap-2 text-xs leading-5 text-[#52627A] sm:grid-cols-3">
            <li className="rounded-xl border border-[#E5EAF2] bg-white/80 p-3"><span className="font-semibold text-[#4263EB]">1 · Start</span><br />Code Nexus saves this event to your registration list.</li>
            <li className="rounded-xl border border-[#E5EAF2] bg-white/80 p-3"><span className="font-semibold text-[#4263EB]">2 · Complete</span><br />Finish the required form on the organiser's website.</li>
            <li className="rounded-xl border border-[#E5EAF2] bg-white/80 p-3"><span className="font-semibold text-[#4263EB]">3 · Continue</span><br />Use My Registrations, Teams and Build tools to organise your work.</li>
          </ol>
          {!userId ? (
            <Link to={'/login?next=' + encodeURIComponent(typeof window === 'undefined' ? '/my-registrations' : window.location.pathname)} className={getButtonClassName('primary', 'mt-3')}>
              Sign in to register
            </Link>
          ) : (
            <a
              href={registrationUrl}
              target="_blank"
              rel="noreferrer noopener"
              onClick={() => void beginHandoff()}
              className={getButtonClassName('primary', 'mt-3')}
            >
              {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <ExternalLink className="h-4 w-4" />}
              Continue to {providerLabel || 'organiser'} registration
            </a>
          )}
          {userId && !loading && status === 'pending_external' ? (
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" disabled={saving} onClick={() => void saveStatus('registered')} className={getButtonClassName('secondary', 'disabled:opacity-60')}>
                {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                I completed the organiser form
              </button>
              <Link to="/my-registrations" className={getButtonClassName('outline')}>View activity</Link>
            </div>
          ) : null}
          {userId && !loading && status === 'registered' ? (
            <div className="mt-3 flex flex-wrap gap-2">
              <Link to="/my-registrations" className={getButtonClassName('secondary')}>View My Registrations</Link>
              <button type="button" disabled={saving} onClick={() => void saveStatus('withdrawn')} className={getButtonClassName('outline', 'disabled:opacity-60')}>
                {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                Mark withdrawn
              </button>
            </div>
          ) : null}
          {userId && !loading && status === 'withdrawn' ? (
            <button type="button" disabled={saving} onClick={() => void saveStatus('registered')} className={getButtonClassName('secondary', 'mt-3 disabled:opacity-60')}>
              {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              Mark registered again
            </button>
          ) : null}
          {loading ? <p className="mt-3 inline-flex items-center gap-2 text-xs text-[#65738B]"><LoaderCircle className="h-4 w-4 animate-spin" /> Checking your activity…</p> : null}
          {error ? <p role="alert" className="mt-3 inline-flex items-start gap-2 text-xs text-rose-700"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />{error}</p> : null}
          {notice ? <p role="status" className="mt-3 text-xs leading-5 text-[#4263EB]">{notice}</p> : null}
          <p className="mt-2 text-[11px] text-[#8995A9]">
            External completion is not automatically verified. Code Nexus labels the handoff In progress until you confirm completion; it never claims that the organiser has confirmed your place.
          </p>
        </div>
      </div>
    </section>
  )
}

export default ExternalRegistrationTracker
