import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { ArrowLeft, CalendarDays, CheckCircle2, ShieldCheck, Users } from 'lucide-react'
import type { HackathonRecord } from '../types/hackathon'
import { fetchPublishedHackathonById } from '../lib/hackathons'
import { getSupabaseClient } from '../lib/supabase'
import { getErrorText, registerForHostedEvent } from '../lib/hostedEvents'
import { displayText, formatDateTime, formatMode } from '../lib/hackathonFormat'
import { getButtonClassName } from '../components/ui/buttonStyles'

function HostedEventRegistrationPage() {
  const { hackathonId } = useParams()
  const navigate = useNavigate()
  const [event, setEvent] = useState<HackathonRecord | null>(null)
  const [userId, setUserId] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [college, setCollege] = useState('')
  const [branch, setBranch] = useState('')
  const [teamName, setTeamName] = useState('')
  const [note, setNote] = useState('')
  const [shareProfile, setShareProfile] = useState(false)
  const [alreadyRegistered, setAlreadyRegistered] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [resultStatus, setResultStatus] = useState<'registered' | 'waitlisted' | null>(null)

  useEffect(() => {
    let active = true
    async function load() {
      const supabase = getSupabaseClient()
      if (!supabase || !hackathonId) {
        setError('The event could not be loaded.')
        setLoading(false)
        return
      }
      const { data: auth, error: authError } = await supabase.auth.getUser()
      if (authError || !auth.user) {
        navigate('/login', { replace: true, state: { from: `/hackathons/${hackathonId}/register` } })
        return
      }
      if (!active) return
      setUserId(auth.user.id)
      const [eventResult, profileResult, registrationResult] = await Promise.all([
        fetchPublishedHackathonById(hackathonId),
        supabase.from('student_profiles').select('display_name,college,branch')
          .eq('user_id', auth.user.id).maybeSingle(),
        (supabase as unknown as ReturnType<typeof getSupabaseClient> & { from: (name: string) => any })
          .from('event_registrations').select('id,status').eq('hackathon_id', hackathonId)
          .eq('participant_user_id', auth.user.id).in('status', ['registered','waitlisted','accepted']).maybeSingle(),
      ])
      if (!active) return
      if (eventResult.status !== 'ready' || !eventResult.data || eventResult.data.event_origin !== 'hosted') {
        setError('This event does not accept registrations through Code Nexus.')
      } else {
        setEvent(eventResult.data)
      }
      if (profileResult.data) {
        setDisplayName(profileResult.data.display_name ?? '')
        setCollege(profileResult.data.college ?? '')
        setBranch(profileResult.data.branch ?? '')
      } else {
        setError('Complete your student profile before registering. Open Profile to add your details.')
      }
      if (registrationResult.data) setAlreadyRegistered(true)
      if (registrationResult.error) setError(registrationResult.error.message)
      setLoading(false)
    }
    void load()
    return () => { active = false }
  }, [hackathonId, navigate])

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')
    if (!userId || !event) return
    if (!shareProfile) {
      setError('Please provide consent to share your name, college and branch with the event organiser.')
      return
    }
    setSaving(true)
    try {
      const result = await registerForHostedEvent({
        hackathonId: event.id, teamName, note, shareProfile,
      })
      setResultStatus(result.status)
      setAlreadyRegistered(true)
    } catch (caught) {
      setError(getErrorText(caught))
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <section className="mx-auto max-w-3xl px-4 py-14 text-sm text-[#65738B]">Loading registration…</section>

  if (resultStatus) {
    return (
      <section className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="rounded-3xl border border-[#E5EAF2] bg-white p-8 text-center shadow-sm sm:p-12">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700"><CheckCircle2 className="h-7 w-7" /></div>
          <h1 className="mt-5 text-2xl font-semibold text-[#172033]">{resultStatus === 'waitlisted' ? 'You are on the waitlist' : 'Registration received'}</h1>
          <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-[#65738B]">
            {resultStatus === 'waitlisted'
              ? 'The event has reached its capacity. Your place is reserved in the waitlist and Code Nexus will notify you if a place opens.'
              : 'Your individual registration is confirmed in Code Nexus. Check My Registrations for updates from the organiser.'}
          </p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <Link to="/my-registrations" className={getButtonClassName('primary')}>View my registrations</Link>
            <Link to={`/hackathons/${event?.slug ?? event?.id}`} className={getButtonClassName('outline')}>Back to event</Link>
          </div>
        </div>
      </section>
    )
  }

  if (!event) {
    return <section className="mx-auto max-w-3xl px-4 py-14"><p className="text-sm text-rose-700">{error || 'Registration is unavailable.'}</p><Link to="/explore" className="mt-4 inline-flex text-sm font-semibold text-[#4263EB]">Back to Explore</Link></section>
  }

  const now = Date.now()
  const deadlinePassed = event.registration_deadline ? new Date(event.registration_deadline).getTime() < now : true

  return (
    <section className="mx-auto w-full max-w-4xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
      <Link to={`/hackathons/${event.slug ?? event.id}`} className="inline-flex items-center gap-2 text-sm font-medium text-[#65738B] hover:text-[#4263EB]"><ArrowLeft className="h-4 w-4" /> Back to event</Link>
      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_0.75fr]">
        <div className="rounded-3xl border border-[#E5EAF2] bg-white p-6 shadow-sm sm:p-8">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#4263EB]">Code Nexus registration</p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight text-[#172033]">{event.title}</h1>
          <p className="mt-2 text-sm text-[#65738B]">Organised by {displayText(event.organizer_name)}</p>
          <div className="mt-5 flex flex-wrap gap-4 text-xs text-[#65738B]">
            <span className="inline-flex items-center gap-1.5"><CalendarDays className="h-4 w-4" /> Deadline: {formatDateTime(event.registration_deadline)}</span>
            <span>{formatMode(event.mode)}</span>
          </div>
          {alreadyRegistered ? (
            <div className="mt-7 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
              You already have an active registration for this event. Visit <Link to="/my-registrations" className="font-semibold underline">My Registrations</Link> to check its status.
            </div>
          ) : deadlinePassed ? (
            <div className="mt-7 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Registration is closed for this event.</div>
          ) : (
            <form className="mt-7 space-y-5" onSubmit={handleSubmit}>
              <div>
                <h2 className="text-base font-semibold text-[#172033]">Your participant details</h2>
                <p className="mt-1 text-xs text-[#8995A9]">These details come from your Code Nexus student profile.</p>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <ReadOnlyField label="Name" value={displayName} />
                  <ReadOnlyField label="College" value={college || 'Not added to profile'} />
                  <ReadOnlyField label="Branch" value={branch || 'Not added to profile'} />
                  <ReadOnlyField label="Registration" value="Individual participant" />
                </div>
              </div>
              <div>
                <label htmlFor="registration-team" className="mb-2 block text-sm font-semibold text-[#172033]">Team name <span className="font-normal text-[#8995A9]">(optional)</span></label>
                <input id="registration-team" maxLength={80} value={teamName} onChange={(e) => setTeamName(e.target.value)} placeholder="e.g. Team Innovators" className="w-full rounded-xl border border-[#DCE3EF] px-3 py-3 text-sm outline-none focus:border-[#4263EB] focus:ring-4 focus:ring-[#4263EB]/10" />
                <p className="mt-1.5 text-xs leading-5 text-[#8995A9]">Every teammate must submit their own registration. A team name only groups individual entries.</p>
              </div>
              <div>
                <label htmlFor="registration-note" className="mb-2 block text-sm font-semibold text-[#172033]">Note to organiser <span className="font-normal text-[#8995A9]">(optional)</span></label>
                <textarea id="registration-note" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Share relevant experience or a short message…" className="w-full rounded-xl border border-[#DCE3EF] px-3 py-3 text-sm outline-none focus:border-[#4263EB] focus:ring-4 focus:ring-[#4263EB]/10" />
              </div>
              <label className="flex items-start gap-3 rounded-xl border border-[#E5EAF2] bg-[#F7F9FC] p-4 text-sm leading-6 text-[#65738B]">
                <input type="checkbox" checked={shareProfile} onChange={(e) => setShareProfile(e.target.checked)} className="mt-1 h-4 w-4 accent-[#4263EB]" />
                <span>I agree that this event organiser can view my name, college and branch to manage my registration.</span>
              </label>
              {error ? <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p> : null}
              <button type="submit" disabled={saving || !shareProfile} className={getButtonClassName('primary','w-full justify-center disabled:cursor-not-allowed disabled:opacity-60')}>
                {saving ? 'Submitting registration…' : 'Confirm registration'}
              </button>
              <p className="text-xs leading-5 text-[#8995A9]">WhatsApp updates are sent only when you have separately verified your number and opted in under Profile → Notifications.</p>
            </form>
          )}
        </div>
        <aside className="space-y-4">
          <div className="rounded-3xl border border-[#E5EAF2] bg-[#F7F9FC] p-6">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-[#4263EB] shadow-sm"><ShieldCheck className="h-5 w-5" /></div>
            <h2 className="mt-4 text-base font-semibold text-[#172033]">Your information stays scoped</h2>
            <p className="mt-2 text-sm leading-6 text-[#65738B]">Only this event’s organiser can view your shared participant details. Other students do not get access to your registration record.</p>
          </div>
          <div className="rounded-3xl border border-[#E5EAF2] bg-white p-6">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EEF2FF] text-[#4263EB]"><Users className="h-5 w-5" /></div>
            <h2 className="mt-4 text-base font-semibold text-[#172033]">Individual registration</h2>
            <p className="mt-2 text-sm leading-6 text-[#65738B]">This first version registers each student individually, with an optional team name. Full team invitations and bulk registration can be added as a separate workflow.</p>
          </div>
        </aside>
      </div>
    </section>
  )
}

function ReadOnlyField({ label, value }: { label: string; value: string }) {
  return <div className="rounded-xl border border-[#E5EAF2] bg-[#F7F9FC] px-3 py-2.5"><p className="text-[11px] font-medium uppercase tracking-wide text-[#8995A9]">{label}</p><p className="mt-1 truncate text-sm font-medium text-[#172033]">{value || '—'}</p></div>
}

export default HostedEventRegistrationPage
