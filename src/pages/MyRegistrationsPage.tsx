import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { CalendarDays, ExternalLink, TicketCheck } from 'lucide-react'
import { getSupabaseClient } from '../lib/supabase'
import { getErrorText, getMyRegistrations, withdrawRegistration, type EventRegistration } from '../lib/hostedEvents'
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
  const [rows, setRows] = useState<EventRegistration[]>([])
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState('')
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let active = true
    async function load() {
      setLoading(true)
      const client = getSupabaseClient()
      const { data } = client ? await client.auth.getUser() : { data: { user: null } }
      if (!data.user) {
        if (active) { setError('Sign in to view your registrations.'); setLoading(false) }
        return
      }
      try {
        const result = await getMyRegistrations(data.user.id)
        if (active) setRows(result)
      } catch (caught) {
        if (active) setError(getErrorText(caught))
      } finally {
        if (active) setLoading(false)
      }
    }
    void load()
    return () => { active = false }
  }, [reload])

  async function withdraw(id: string) {
    if (!window.confirm('Withdraw your registration from this hackathon?')) return
    setBusyId(id); setError('')
    try { await withdrawRegistration(id); setReload((v) => v + 1) }
    catch (caught) { setError(getErrorText(caught)) }
    finally { setBusyId('') }
  }

  return (
    <section className="cnx-page-shell mx-auto w-full max-w-5xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#4263EB]">My activity</p><h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#172033]">My registrations</h1><p className="mt-2 text-sm text-[#65738B]">Track the hackathons you registered for directly through Code Nexus.</p></div>
        <Link to="/explore" className={getButtonClassName('outline')}>Explore hackathons</Link>
      </div>
      {error ? <p role="alert" className="mt-6 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p> : null}
      {loading ? <p className="mt-8 text-sm text-[#65738B]">Loading registrations…</p> : rows.length === 0 ? (
        <div className="mt-8 rounded-3xl border border-dashed border-[#DCE3EF] bg-white p-10 text-center"><TicketCheck className="mx-auto h-8 w-8 text-[#8995A9]" /><h2 className="mt-3 text-lg font-semibold text-[#172033]">No registrations yet</h2><p className="mt-2 text-sm text-[#65738B]">When you register for a Code Nexus-hosted hackathon, it will appear here. External event bookmarks are not registrations.</p></div>
      ) : (
        <div className="mt-8 space-y-4">
          {rows.map((row) => (
            <article key={row.id} className="rounded-2xl border border-[#E5EAF2] bg-white p-5 shadow-sm sm:p-6">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${statusStyle[row.status] ?? 'bg-slate-100 text-slate-600'}`}>{row.status}</span>{row.team_name ? <span className="text-xs text-[#8995A9]">Team: {row.team_name}</span> : null}</div>
                  <h2 className="mt-3 text-lg font-semibold text-[#172033]">{row.event?.title ?? 'Hackathon'}</h2>
                  <div className="mt-2 flex flex-wrap gap-4 text-xs text-[#65738B]"><span className="inline-flex items-center gap-1.5"><CalendarDays className="h-4 w-4" /> Registered {formatDateTime(row.registered_at)}</span>{row.event?.registration_deadline ? <span>Deadline {formatDateTime(row.event.registration_deadline)}</span> : null}</div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {row.event ? <Link to={`/hackathons/${row.event.slug ?? row.event.id}`} className={getButtonClassName('outline')}>Event details <ExternalLink className="h-4 w-4" /></Link> : null}
                  {['registered','waitlisted','accepted'].includes(row.status) ? <button type="button" disabled={busyId===row.id} onClick={() => void withdraw(row.id)} className={getButtonClassName('outline','text-rose-700 disabled:opacity-60')}>{busyId===row.id ? 'Withdrawing…' : 'Withdraw'}</button> : null}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  )
}

export default MyRegistrationsPage
