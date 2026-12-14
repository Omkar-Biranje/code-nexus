import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { CalendarDays, CheckCircle2, ExternalLink, TicketCheck } from 'lucide-react'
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

function MyRegistrationsPage() {
  const [userId, setUserId] = useState('')
  const [rows, setRows] = useState<EventRegistration[]>([])
  const [externalRows, setExternalRows] = useState<ExternalEventRegistration[]>([])
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState('')
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)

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

  const isEmpty = rows.length === 0 && externalRows.length === 0

  return (
    <section className="cnx-page-shell mx-auto w-full max-w-5xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#4263EB]">My activity</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#172033]">My registrations</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-[#65738B]">
            See registrations made inside Code Nexus and your personal check-ins for external organiser websites.
          </p>
        </div>
        <Link to="/explore" className={getButtonClassName('outline')}>Explore hackathons</Link>
      </div>

      {error ? <p role="alert" className="mt-6 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p> : null}
      {loading ? <p className="mt-8 text-sm text-[#65738B]">Loading registration activity…</p> : null}

      {!loading && isEmpty ? (
        <div className="mt-8 rounded-3xl border border-dashed border-[#DCE3EF] bg-white p-10 text-center">
          <TicketCheck className="mx-auto h-8 w-8 text-[#8995A9]" />
          <h2 className="mt-3 text-lg font-semibold text-[#172033]">Nothing tracked yet</h2>
          <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-[#65738B]">
            Register directly on a Code Nexus-hosted event, or open an external organiser page and come back to the event details to mark that you completed registration.
          </p>
          <Link to="/explore" className={getButtonClassName('primary', 'mt-5')}>Find a hackathon</Link>
        </div>
      ) : null}

      {!loading && rows.length > 0 ? (
        <section className="mt-9">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#4263EB]">First-party registrations</p>
              <h2 className="mt-1 text-xl font-semibold text-[#172033]">Registered on Code Nexus</h2>
            </div>
            <span className="rounded-full bg-[#EEF2FF] px-3 py-1 text-xs font-semibold text-[#4263EB]">{rows.length}</span>
          </div>
          <div className="space-y-4">
            {rows.map((row) => (
              <article key={row.id} className="rounded-2xl border border-[#E5EAF2] bg-white p-5 shadow-sm sm:p-6">
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={'rounded-full px-2.5 py-1 text-xs font-semibold capitalize ' + (statusStyle[row.status] ?? 'bg-slate-100 text-slate-600')}>{row.status}</span>
                      <span className="rounded-full bg-[#F1F4FA] px-2.5 py-1 text-xs font-medium text-[#65738B]">Code Nexus hosted</span>
                      {row.team_name ? <span className="text-xs text-[#8995A9]">Team: {row.team_name}</span> : null}
                    </div>
                    <h3 className="mt-3 text-lg font-semibold text-[#172033]">{row.event?.title ?? 'Hackathon'}</h3>
                    <div className="mt-2 flex flex-wrap gap-4 text-xs text-[#65738B]">
                      <span className="inline-flex items-center gap-1.5"><CalendarDays className="h-4 w-4" /> Registered {formatDateTime(row.registered_at)}</span>
                      {row.event?.registration_deadline ? <span>Deadline {formatDateTime(row.event.registration_deadline)}</span> : null}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {row.event ? <Link to={'/hackathons/' + (row.event.slug ?? row.event.id)} className={getButtonClassName('outline')}>Event details</Link> : null}
                    {['registered','waitlisted','accepted'].includes(row.status) ? (
                      <button type="button" disabled={busyId === row.id} onClick={() => void withdrawHosted(row.id)} className={getButtonClassName('outline','text-rose-700 disabled:opacity-60')}>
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

      {!loading && externalRows.length > 0 ? (
        <section className="mt-10">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#4263EB]">External organiser registrations</p>
              <h2 className="mt-1 text-xl font-semibold text-[#172033]">Tracked outside Code Nexus</h2>
            </div>
            <span className="rounded-full bg-[#EEF2FF] px-3 py-1 text-xs font-semibold text-[#4263EB]">{externalRows.length}</span>
          </div>
          <div className="mb-4 rounded-2xl border border-[#DCE4FF] bg-[#F7F8FF] p-4 text-xs leading-5 text-[#65738B]">
            These statuses are self-reported by you. Unstop and other external organisers have not sent Code Nexus a confirmation, so this list is a personal tracker—not proof of acceptance or submission.
          </div>
          <div className="space-y-4">
            {externalRows.map((row) => (
              <article key={row.id} className="rounded-2xl border border-[#E5EAF2] bg-white p-5 shadow-sm sm:p-6">
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={'rounded-full px-2.5 py-1 text-xs font-semibold ' + (row.status === 'registered' ? statusStyle.registered : statusStyle.withdrawn)}>
                        {row.status === 'registered' ? 'Marked registered' : 'Marked withdrawn'}
                      </span>
                      <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800">Self-reported</span>
                    </div>
                    <h3 className="mt-3 text-lg font-semibold text-[#172033]">{row.event?.title ?? 'External hackathon'}</h3>
                    <div className="mt-2 flex flex-wrap gap-4 text-xs text-[#65738B]">
                      <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="h-4 w-4" /> Marked on {formatDateTime(row.registered_at)}</span>
                      {row.event?.registration_deadline ? <span>Deadline {formatDateTime(row.event.registration_deadline)}</span> : null}
                    </div>
                    <p className="mt-2 text-xs text-[#8995A9]">Code Nexus cannot verify your external registration with the organiser.</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {row.event ? <Link to={'/hackathons/' + (row.event.slug ?? row.event.id)} className={getButtonClassName('outline')}>Event details</Link> : null}
                    <a href={row.registration_url_snapshot} target="_blank" rel="noreferrer noopener" className={getButtonClassName('outline')}>
                      Open organiser page <ExternalLink className="h-4 w-4" />
                    </a>
                    <button
                      type="button"
                      disabled={busyId === 'external-' + row.id}
                      onClick={() => void updateExternal(row)}
                      className={getButtonClassName('outline', 'disabled:opacity-60')}
                    >
                      {busyId === 'external-' + row.id ? 'Saving…' : row.status === 'registered' ? 'I withdrew externally' : 'I registered again'}
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>
      ) : null}
    </section>
  )
}

export default MyRegistrationsPage
