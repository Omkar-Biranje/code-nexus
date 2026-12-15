import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { ArrowRight, CalendarDays, CheckCircle2, ExternalLink, RefreshCw, TicketCheck, Users, Wrench } from 'lucide-react'
import { getSupabaseClient } from '../lib/supabase'
import {
  getErrorText,
  getMyRegistrations,
  withdrawRegistration,
  type EventRegistration,
} from '../lib/hostedEvents'
import {
  getMyExternalRegistrations,
  markExternalRegistration,
  updateExternalRegistrationStatus,
  type ExternalEventRegistration,
} from '../lib/externalRegistrations'
import { formatDateTime } from '../lib/hackathonFormat'
import { getButtonClassName } from '../components/ui/buttonStyles'

const statusStyle: Record<string, string> = {
  registered: 'bg-emerald-50 text-emerald-700',
  accepted: 'bg-emerald-50 text-emerald-700',
  waitlisted: 'bg-amber-50 text-amber-800',
  rejected: 'bg-rose-50 text-rose-700',
  cancelled: 'bg-slate-100 text-slate-600',
  withdrawn: 'bg-slate-100 text-slate-600',
}

type ActivityFilter = 'all' | 'active' | 'waitlist' | 'closed'

function MyRegistrationsPage() {
  const [userId, setUserId] = useState('')
  const [rows, setRows] = useState<EventRegistration[]>([])
  const [externalRows, setExternalRows] = useState<ExternalEventRegistration[]>([])
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState('')
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [filter, setFilter] = useState<ActivityFilter>('all')

  useEffect(() => {
    let active = true
    async function load() {
      setLoading(true)
      setError('')
      const client = getSupabaseClient()
      const { data } = client ? await client.auth.getUser() : { data: { user: null } }
      if (!data.user) {
        if (active) {
          setUserId('')
          setRows([])
          setExternalRows([])
          setError('Sign in to view your registration activity.')
          setLoading(false)
        }
        return
      }
      try {
        const [hosted, external] = await Promise.all([
          getMyRegistrations(data.user.id),
          getMyExternalRegistrations(data.user.id),
        ])
        if (active) {
          setUserId(data.user.id)
          setRows(hosted)
          setExternalRows(external)
        }
      } catch (caught) {
        if (active) setError(getErrorText(caught))
      } finally {
        if (active) setLoading(false)
      }
    }
    void load()
    return () => { active = false }
  }, [reload])

  async function withdrawHosted(id: string) {
    if (!window.confirm('Withdraw your registration from this Code Nexus-hosted event?')) return
    setBusyId(id)
    setError('')
    try {
      await withdrawRegistration(id)
      setReload((value) => value + 1)
    } catch (caught) {
      setError(getErrorText(caught))
    } finally {
      setBusyId('')
    }
  }

  async function updateExternal(row: ExternalEventRegistration) {
    if (!userId || busyId) return
    const nextStatus = row.status === 'registered' ? 'withdrawn' : 'registered'
    const confirmation = nextStatus === 'withdrawn'
      ? 'Mark this external registration as withdrawn? This does not withdraw you on the organiser website.'
      : 'Mark this external registration as completed again? This is a personal status only.'
    if (!window.confirm(confirmation)) return

    setBusyId('external-' + row.id)
    setError('')
    try {
      if (nextStatus === 'registered') {
        await markExternalRegistration(userId, row.hackathon_id, row.registration_url_snapshot)
      } else {
        await updateExternalRegistrationStatus(userId, row.id, 'withdrawn')
      }
      setReload((value) => value + 1)
    } catch (caught) {
      setError(getErrorText(caught))
    } finally {
      setBusyId('')
    }
  }

  const stats = useMemo(() => {
    const hostedConfirmed = rows.filter((row) => row.status === 'registered' || row.status === 'accepted').length
    const waitlisted = rows.filter((row) => row.status === 'waitlisted').length
    const externalActive = externalRows.filter((row) => row.status === 'registered').length
    const externalPending = externalRows.filter((row) => row.status === 'pending_external').length
    const closed = rows.filter((row) => ['withdrawn', 'cancelled', 'rejected'].includes(row.status)).length
      + externalRows.filter((row) => row.status === 'withdrawn').length
    return {
      active: hostedConfirmed + externalActive + externalPending,
      hostedConfirmed,
      externalActive,
      externalPending,
      waitlisted,
      closed,
      total: rows.length + externalRows.length,
    }
  }, [rows, externalRows])

  const hostedVisible = rows.filter((row) => {
    if (filter === 'active') return row.status === 'registered' || row.status === 'accepted'
    if (filter === 'waitlist') return row.status === 'waitlisted'
    if (filter === 'closed') return ['withdrawn', 'cancelled', 'rejected'].includes(row.status)
    return true
  })
  const externalVisible = externalRows.filter((row) => {
    if (filter === 'active') return row.status === 'registered' || row.status === 'pending_external'
    if (filter === 'closed') return row.status === 'withdrawn'
    if (filter === 'waitlist') return false
    return true
  })
  const isEmpty = rows.length === 0 && externalRows.length === 0
  const visibleCount = hostedVisible.length + externalVisible.length
  const pendingExternalNext = externalRows.find((row) => row.status === 'pending_external')
  const activeHostedNext = rows.find((row) => ['registered', 'accepted', 'waitlisted'].includes(row.status))
  const activeExternalNext = externalRows.find((row) => row.status === 'registered')
  const nextHackathonId = pendingExternalNext?.hackathon_id ?? activeHostedNext?.hackathon_id ?? activeExternalNext?.hackathon_id ?? ''
  const nextHackathonTitle = pendingExternalNext?.event?.title ?? activeHostedNext?.event?.title ?? activeExternalNext?.event?.title
  const nextHackathonPath = pendingExternalNext?.event
    ? '/hackathons/' + (pendingExternalNext.event.slug ?? pendingExternalNext.event.id)
    : activeHostedNext?.event
      ? '/hackathons/' + (activeHostedNext.event.slug ?? activeHostedNext.event.id)
      : activeExternalNext?.event
        ? '/hackathons/' + (activeExternalNext.event.slug ?? activeExternalNext.event.id)
        : '/explore'
  const teamStartPath = nextHackathonId ? '/teams?hackathonId=' + encodeURIComponent(nextHackathonId) : '/teams'

  return (
    <section className="cnx-page-shell mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#4263EB]">Your event activity</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#172033] sm:text-4xl">My registrations</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-[#65738B]">
            One place to review your Code Nexus registrations, waitlists and external event tracking.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setReload((value) => value + 1)} disabled={loading} className={getButtonClassName('outline')}>
            <RefreshCw className={loading ? 'h-4 w-4 animate-spin' : 'h-4 w-4'} /> Refresh
          </button>
          <Link to="/explore" className={getButtonClassName('primary')}>Explore hackathons</Link>
        </div>
      </div>

      {error ? <p role="alert" className="mt-6 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p> : null}
      {loading ? <p role="status" className="mt-8 text-sm text-[#65738B]">Refreshing your registration activity…</p> : null}

      {!loading ? (
        <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <article className="rounded-2xl border border-[#DCE4FF] bg-gradient-to-br from-[#F7F8FF] to-white p-5 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#65738B]">Active tracked</p>
            <p className="mt-2 text-3xl font-semibold tabular-nums text-[#172033]">{stats.active}</p>
            <p className="mt-1 text-xs leading-5 text-[#8995A9]">Code Nexus confirmed + external self-reports</p>
          </article>
          <article className="rounded-2xl border border-[#E5EAF2] bg-white p-5 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#65738B]">Code Nexus confirmed</p>
            <p className="mt-2 text-3xl font-semibold tabular-nums text-[#16845B]">{stats.hostedConfirmed}</p>
            <p className="mt-1 text-xs leading-5 text-[#8995A9]">Registered or accepted by a hosted event</p>
          </article>
          <article className="rounded-2xl border border-[#E5EAF2] bg-white p-5 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#65738B]">Waitlisted</p>
            <p className="mt-2 text-3xl font-semibold tabular-nums text-[#A5680B]">{stats.waitlisted}</p>
            <p className="mt-1 text-xs leading-5 text-[#8995A9]">Waiting for an organiser place</p>
          </article>
          <article className="rounded-2xl border border-[#E5EAF2] bg-white p-5 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#65738B]">External activity</p>
            <p className="mt-2 text-3xl font-semibold tabular-nums text-[#5264CE]">{stats.externalActive + stats.externalPending}</p>
            <p className="mt-1 text-xs leading-5 text-[#8995A9]">{stats.externalPending} in progress · {stats.externalActive} marked complete by you</p>
          </article>
        </div>
      ) : null}

      {!loading && stats.total > 0 ? (
        <section className="mt-7 overflow-hidden rounded-3xl border border-[#DCE4FF] bg-gradient-to-br from-[#F7F8FF] via-white to-[#F3FAFC] p-5 shadow-sm sm:p-7" aria-labelledby="registration-next-steps">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#5266C9]">Your next steps</p>
              <h2 id="registration-next-steps" className="mt-2 text-xl font-semibold tracking-tight text-[#172033] sm:text-2xl">Move from registration to project</h2>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-[#65738B]">
                {nextHackathonTitle ? 'A practical checklist for ' + nextHackathonTitle + '.' : 'Choose an open event, then use this path to organise your team and work.'}
              </p>
            </div>
            {nextHackathonTitle ? <Link to={nextHackathonPath} className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#4263EB] hover:text-[#2E4FCB]">Event details <ArrowRight className="h-4 w-4" /></Link> : null}
          </div>
          <ol className="mt-5 grid gap-3 md:grid-cols-3">
            <li className="rounded-2xl border border-[#E5EAF2] bg-white/90 p-4">
              <span className="text-xs font-semibold tracking-wider text-[#5266C9]">01 · EVENT</span>
              <h3 className="mt-2 text-sm font-semibold text-[#172033]">{pendingExternalNext ? 'Finish organiser registration' : activeExternalNext ? 'Check your organiser confirmation' : activeHostedNext ? 'Review event rules and deadlines' : 'Choose your next event'}</h3>
              <p className="mt-1 text-xs leading-5 text-[#65738B]">
                {pendingExternalNext ? 'Your organiser form is not yet marked complete. Finish it on the partner website, then return here.' : activeExternalNext ? 'Look for the organiser’s confirmation email or dashboard update. Your Code Nexus status is based on your confirmation, not a provider response.' : activeHostedNext ? 'Check eligibility, submission rules, event dates and organiser updates.' : 'Explore open opportunities that match your skills, interests and availability.'}
              </p>
              {pendingExternalNext ? <a href={pendingExternalNext.registration_url_snapshot} target="_blank" rel="noreferrer noopener" className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[#4263EB] hover:text-[#2E4FCB]">Finish on organiser site <ExternalLink className="h-3.5 w-3.5" /></a>
                : activeExternalNext ? <a href={activeExternalNext.registration_url_snapshot} target="_blank" rel="noreferrer noopener" className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[#4263EB] hover:text-[#2E4FCB]">Open organiser page <ExternalLink className="h-3.5 w-3.5" /></a>
                : <Link to={nextHackathonPath} className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[#4263EB] hover:text-[#2E4FCB]">{activeHostedNext ? 'Review event' : 'Explore events'} <ArrowRight className="h-3.5 w-3.5" /></Link>}
            </li>
            <li className="rounded-2xl border border-[#E5EAF2] bg-white/90 p-4">
              <span className="text-xs font-semibold tracking-wider text-[#5266C9]">02 · TEAM</span>
              <h3 className="mt-2 text-sm font-semibold text-[#172033]">Find or create your team</h3>
              <p className="mt-1 text-xs leading-5 text-[#65738B]">Browse recruiting teams, compare skill requirements, or create a team with this hackathon already selected.</p>
              <Link to={teamStartPath} className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[#4263EB] hover:text-[#2E4FCB]">Find teammates <ArrowRight className="h-3.5 w-3.5" /></Link>
            </li>
            <li className="rounded-2xl border border-[#E5EAF2] bg-white/90 p-4">
              <span className="text-xs font-semibold tracking-wider text-[#5266C9]">03 · BUILD</span>
              <h3 className="mt-2 text-sm font-semibold text-[#172033]">Turn the idea into deliverables</h3>
              <p className="mt-1 text-xs leading-5 text-[#65738B]">Define project scope, divide responsibilities, set task owners and deadlines, and track submission work together.</p>
              <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1.5">
                <Link to="/project-guides" className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#4263EB] hover:text-[#2E4FCB]">Project guides <ArrowRight className="h-3.5 w-3.5" /></Link>
                <Link to="/tasks" className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#4263EB] hover:text-[#2E4FCB]">Task board <ArrowRight className="h-3.5 w-3.5" /></Link>
              </div>
            </li>
          </ol>
          {pendingExternalNext ? <p className="mt-4 rounded-xl bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900">External registration is not automatically confirmed by the organiser. Keep the confirmation email or registration ID so you can verify your place on the partner site.</p> : null}
        </section>
      ) : null}

      {!loading && isEmpty ? (
        <div className="mt-8 rounded-3xl border border-dashed border-[#DCE3EF] bg-white p-10 text-center">
          <TicketCheck className="mx-auto h-8 w-8 text-[#8995A9]" />
          <h2 className="mt-3 text-lg font-semibold text-[#172033]">Your registration list is ready</h2>
          <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-[#65738B]">
            When you register for a Code Nexus-hosted event or record an external registration, its status and event details will appear here.
          </p>
          <Link to="/explore" className={getButtonClassName('primary', 'mt-5')}>Find your next hackathon</Link>
        </div>
      ) : null}

      {!loading && !isEmpty ? (
        <>
          <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-[#172033]">Registration history</h2>
              <p className="mt-1 text-xs text-[#8995A9]">{visibleCount} of {stats.total} tracked {stats.total === 1 ? 'event' : 'events'}</p>
            </div>
            <div className="flex flex-wrap gap-1 rounded-xl border border-[#E5EAF2] bg-white p-1">
              {([
                ['all', 'All'],
                ['active', 'Active'],
                ['waitlist', 'Waitlist'],
                ['closed', 'Past / withdrawn'],
              ] as const).map(([value, label]) => (
                <button key={value} type="button" onClick={() => setFilter(value)} aria-pressed={filter === value}
                  className={filter === value ? 'rounded-lg bg-[#EEF2FF] px-3 py-2 text-xs font-semibold text-[#4263EB]' : 'rounded-lg px-3 py-2 text-xs font-medium text-[#65738B] hover:bg-[#F7F9FC]'}>
                  {label}
                </button>
              ))}
            </div>
          </div>

          {hostedVisible.length > 0 ? (
            <section className="mt-5">
              <div className="mb-3 flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#4263EB]">First-party</p>
                  <h3 className="mt-1 text-base font-semibold text-[#172033]">Registered on Code Nexus</h3>
                </div>
                <span className="rounded-full bg-[#EEF2FF] px-3 py-1 text-xs font-semibold text-[#4263EB]">{hostedVisible.length}</span>
              </div>
              <div className="space-y-3">
                {hostedVisible.map((row) => (
                  <article key={row.id} className="rounded-2xl border border-[#E5EAF2] bg-white p-5 shadow-sm sm:p-6">
                    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={'rounded-full px-2.5 py-1 text-xs font-semibold capitalize ' + (statusStyle[row.status] ?? 'bg-slate-100 text-slate-600')}>{row.status}</span>
                          <span className="rounded-full bg-[#F1F4FA] px-2.5 py-1 text-xs font-medium text-[#65738B]">Code Nexus hosted</span>
                          {row.team_name ? <span className="text-xs text-[#8995A9]">Team: {row.team_name}</span> : null}
                        </div>
                        <h4 className="mt-3 text-lg font-semibold text-[#172033]">{row.event?.title ?? 'Hackathon'}</h4>
                        <div className="mt-2 flex flex-wrap gap-4 text-xs text-[#65738B]">
                          <span className="inline-flex items-center gap-1.5"><CalendarDays className="h-4 w-4" /> Registered {formatDateTime(row.registered_at)}</span>
                          {row.event?.registration_deadline ? <span>Deadline {formatDateTime(row.event.registration_deadline)}</span> : null}
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {row.event ? <Link to={'/hackathons/' + (row.event.slug ?? row.event.id)} className={getButtonClassName('outline')}>Event details</Link> : null}
                        {['registered', 'waitlisted', 'accepted'].includes(row.status) ? (
                          <Link to="/teams" className={getButtonClassName('secondary')}><Users className="h-4 w-4" /> Find teammates</Link>
                        ) : null}
                        {['registered', 'accepted'].includes(row.status) ? (
                          <Link to="/tasks" className={getButtonClassName('secondary')}><Wrench className="h-4 w-4" /> Build workspace</Link>
                        ) : null}
                        {['registered', 'waitlisted', 'accepted'].includes(row.status) ? (
                          <button type="button" disabled={busyId === row.id} onClick={() => void withdrawHosted(row.id)} className={getButtonClassName('outline', 'text-rose-700 disabled:opacity-60')}>
                            {busyId === row.id ? 'Withdrawing…' : 'Withdraw'}
                          </button>
                        ) : null}
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          ) : null}

          {externalVisible.length > 0 ? (
            <section className="mt-8">
              <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#4263EB]">External organiser</p>
                  <h3 className="mt-1 text-base font-semibold text-[#172033]">Tracked on partner platforms</h3>
                </div>
                <span className="rounded-full bg-[#EEF2FF] px-3 py-1 text-xs font-semibold text-[#4263EB]">{externalVisible.length}</span>
              </div>
              <div className="mb-3 rounded-2xl border border-[#DCE4FF] bg-[#F7F8FF] p-4 text-xs leading-5 text-[#65738B]">
                In progress means you opened the organiser registration link from Code Nexus. Marked complete means you confirmed it yourself. Neither status is provider-verified until an authorised organiser API or webhook is connected.
              </div>
              <div className="space-y-3">
                {externalVisible.map((row) => (
                  <article key={row.id} className="rounded-2xl border border-[#E5EAF2] bg-white p-5 shadow-sm sm:p-6">
                    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={'rounded-full px-2.5 py-1 text-xs font-semibold ' + (row.status === 'registered' ? statusStyle.registered : row.status === 'pending_external' ? statusStyle.waitlisted : statusStyle.withdrawn)}>
                            {row.status === 'registered' ? 'Marked complete' : row.status === 'pending_external' ? 'In progress' : 'Marked withdrawn'}
                          </span>
                          <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800">{row.status === 'registered' ? 'You confirmed' : 'External handoff'}</span>
                        </div>
                        <h4 className="mt-3 text-lg font-semibold text-[#172033]">{row.event?.title ?? 'External hackathon'}</h4>
                        <div className="mt-2 flex flex-wrap gap-4 text-xs text-[#65738B]">
                          <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="h-4 w-4" /> {row.status === 'pending_external' ? 'Started' : 'Updated'} {formatDateTime(row.registered_at)}</span>
                          {row.event?.registration_deadline ? <span>Deadline {formatDateTime(row.event.registration_deadline)}</span> : null}
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {row.event ? <Link to={'/hackathons/' + (row.event.slug ?? row.event.id)} className={getButtonClassName('outline')}>Event details</Link> : null}
                        <a href={row.registration_url_snapshot} target="_blank" rel="noreferrer noopener" className={getButtonClassName('outline')}>
                          Open organiser page <ExternalLink className="h-4 w-4" />
                        </a>
                        {['registered', 'pending_external'].includes(row.status) ? <Link to="/teams" className={getButtonClassName('secondary')}><Users className="h-4 w-4" /> Find teammates</Link> : null}
                        {['registered', 'pending_external'].includes(row.status) ? <Link to="/tasks" className={getButtonClassName('secondary')}><Wrench className="h-4 w-4" /> Build tools</Link> : null}
                        <button type="button" disabled={busyId === 'external-' + row.id} onClick={() => void updateExternal(row)} className={getButtonClassName('outline', 'disabled:opacity-60')}>
                          {busyId === 'external-' + row.id ? 'Saving…' : row.status === 'registered' ? 'Mark withdrawn' : row.status === 'pending_external' ? 'I completed registration' : 'Mark registered again'}
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          ) : null}

          {visibleCount === 0 ? (
            <div className="mt-5 rounded-2xl border border-dashed border-[#DCE3EF] bg-white p-8 text-center">
              <p className="text-sm font-semibold text-[#172033]">No events in this view</p>
              <p className="mt-1 text-xs text-[#8995A9]">Choose another filter to see your registration history.</p>
            </div>
          ) : null}
        </>
      ) : null}

      <div className="mt-9 grid gap-3 rounded-2xl border border-[#E5EAF2] bg-white p-5 sm:grid-cols-2">
        <Link to="/teams" className="flex items-center gap-3 rounded-xl border border-[#E5EAF2] p-4 text-sm font-semibold text-[#34415A] transition hover:border-[#BAC7FF] hover:bg-[#F8F9FF]">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EEF2FF] text-[#4263EB]"><Users className="h-5 w-5" /></span>
          <span>Find teammates<small className="mt-1 block text-xs font-normal text-[#8995A9]">Explore teams and connect by skills</small></span>
        </Link>
        <Link to="/tasks" className="flex items-center gap-3 rounded-xl border border-[#E5EAF2] p-4 text-sm font-semibold text-[#34415A] transition hover:border-[#BAC7FF] hover:bg-[#F8F9FF]">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E9F8F5] text-[#16845B]"><Wrench className="h-5 w-5" /></span>
          <span>Build your project<small className="mt-1 block text-xs font-normal text-[#8995A9]">Plan tasks and track team progress</small></span>
        </Link>
      </div>
    </section>
  )
}

export default MyRegistrationsPage
