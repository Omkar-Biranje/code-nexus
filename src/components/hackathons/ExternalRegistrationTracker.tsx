import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { CheckCircle2, CircleAlert, ExternalLink, LoaderCircle, RefreshCw } from 'lucide-react'
import { getSupabaseClient } from '../../lib/supabase'
import {
  getExternalRegistration,
  markExternalRegistration,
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
        if (active) setError(caught instanceof Error ? caught.message : 'Could not load your tracking status.')
      } finally {
        if (active) setLoading(false)
      }
    }

    void load()
    return () => { active = false }
  }, [hackathonId])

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
        setNotice('Saved as self-reported. The external provider has not verified this status with Code Nexus.')
      } else {
        await updateExternalRegistrationStatus(userId, registrationId, 'withdrawn')
        setStatus('withdrawn')
        setNotice('Your personal tracking status is now marked as withdrawn.')
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not update your tracking status.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="mt-5 rounded-2xl border border-[#DCE4FF] bg-gradient-to-br from-[#F7F8FF] to-white p-4 sm:p-5" aria-label="External registration tracking">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-[#4263EB] shadow-sm ring-1 ring-[#E4E9FA]">
          {status === 'registered' ? <CheckCircle2 className="h-5 w-5" /> : <ExternalLink className="h-5 w-5" />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold text-[#24324B]">Track your external registration</h2>
            {status ? (
              <span className={status === 'registered'
                ? 'rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700'
                : 'rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600'}>
                {status === 'registered' ? 'Marked registered' : 'Marked withdrawn'}
              </span>
            ) : null}
          </div>
          <p className="mt-1 text-xs leading-5 text-[#65738B]">
            Complete these steps to keep your activity up to date. Code Nexus cannot read your external account or receive a registration confirmation automatically.
          </p>
          <ol className="mt-3 grid gap-2 text-xs leading-5 text-[#52627A] sm:grid-cols-3">
            <li className="rounded-xl border border-[#E5EAF2] bg-white/80 p-3"><span className="font-semibold text-[#4263EB]">1 · Open</span><br />Visit {providerLabel || 'the organiser'} registration page.</li>
            <li className="rounded-xl border border-[#E5EAF2] bg-white/80 p-3"><span className="font-semibold text-[#4263EB]">2 · Complete</span><br />Finish the form on that external website.</li>
            <li className="rounded-xl border border-[#E5EAF2] bg-white/80 p-3"><span className="font-semibold text-[#4263EB]">3 · Return</span><br />Come back here and record your status.</li>
          </ol>
          <a href={registrationUrl} target="_blank" rel="noreferrer noopener" className={getButtonClassName('secondary', 'mt-3')}>
            Open {providerLabel || 'organiser'} registration page <ExternalLink className="h-4 w-4" aria-hidden="true" />
          </a>
          {!userId ? (
            <Link
              to={'/login?next=' + encodeURIComponent(typeof window === 'undefined' ? '/my-registrations' : window.location.pathname)}
              className={getButtonClassName('secondary', 'mt-3')}
            >
              Sign in to track registration
            </Link>
          ) : loading ? (
            <p className="mt-3 inline-flex items-center gap-2 text-xs text-[#65738B]"><LoaderCircle className="h-4 w-4 animate-spin" /> Checking your status…</p>
          ) : status === 'registered' ? (
            <button
              type="button"
              disabled={saving}
              onClick={() => void saveStatus('withdrawn')}
              className={getButtonClassName('outline', 'mt-3 disabled:opacity-60')}
            >
              {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              I withdrew externally
            </button>
          ) : (
            <button
              type="button"
              disabled={saving}
              onClick={() => void saveStatus('registered')}
              className={getButtonClassName('primary', 'mt-3 disabled:opacity-60')}
            >
              {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              {status === 'withdrawn' ? 'I registered again' : 'I completed external registration'}
            </button>
          )}
          {error ? <p role="alert" className="mt-3 inline-flex items-start gap-2 text-xs text-rose-700"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />{error}</p> : null}
          {notice ? <p role="status" className="mt-3 text-xs leading-5 text-[#4263EB]">{notice}</p> : null}
          <p className="mt-2 text-[11px] text-[#8995A9]">Personal status only · Not verified by {providerLabel || 'the external organiser'}</p>
        </div>
      </div>
    </section>
  )
}

export default ExternalRegistrationTracker
