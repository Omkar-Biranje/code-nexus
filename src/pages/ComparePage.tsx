import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { ArrowLeft, ExternalLink, GitCompareArrows, Sparkles, Trash2 } from 'lucide-react'
import type { HackathonRecord } from '../types/hackathon'
import { fetchPublishedHackathonById } from '../lib/hackathons'
import { clearCompareSelection, getCompareSelection, removeCompareSelection } from '../lib/compareSelection'
import {
  displayText,
  formatDateTime,
  formatEntryFee,
  formatMode,
  formatPrize,
  formatTeamSize,
  isSafeExternalHttpUrl,
} from '../lib/hackathonFormat'
import { getSupabaseClient } from '../lib/supabase'

type CompareState = 'loading' | 'ready' | 'empty' | 'error'
type ProfileSkill = { skill_name: string; proficiency: number }

const detailRows: Array<{ label: string; value: (record: HackathonRecord) => string }> = [
  { label: 'Organizer', value: record => displayText(record.organizer_name) },
  { label: 'Location', value: record => [record.location, record.country].filter(Boolean).join(', ') || 'Not specified' },
  { label: 'Eligibility', value: record => displayText(record.eligibility) },
  { label: 'Entry fee', value: record => formatEntryFee(record.entry_fee, record.currency) },
  { label: 'Event start', value: record => formatDateTime(record.event_start_at) },
  { label: 'Event end', value: record => formatDateTime(record.event_end_at) },
]

function ComparePage() {
  const [state, setState] = useState<CompareState>('loading')
  const [records, setRecords] = useState<HackathonRecord[]>([])
  const [profileSkills, setProfileSkills] = useState<ProfileSkill[]>([])
  const [reloadKey, setReloadKey] = useState(0)
  const [error, setError] = useState<string | undefined>()

  useEffect(() => {
    let active = true
    const load = async () => {
      setState('loading')
      setError(undefined)
      const ids = getCompareSelection()
      if (ids.length === 0) {
        setRecords([])
        setState('empty')
        return
      }

      const results = await Promise.all(ids.map(id => fetchPublishedHackathonById(id)))
      if (!active) return
      const failed = results.find(result => result.status === 'error')
      if (failed?.status === 'error') {
        setError(failed.error)
        setState('error')
        return
      }

      const next = results.flatMap(result => result.status === 'ready' && result.data ? [result.data] : [])
      setRecords(next)

      const supabase = getSupabaseClient()
      if (supabase) {
        const { data: auth } = await supabase.auth.getUser()
        if (active && auth.user) {
          const { data: skills } = await supabase
            .from('student_skills')
            .select('skill_name,proficiency')
            .eq('user_id', auth.user.id)
          if (active) setProfileSkills(skills ?? [])
        }
      }
      if (active) setState(next.length > 0 ? 'ready' : 'empty')
    }
    void load()
    return () => { active = false }
  }, [reloadKey])

  function remove(id: string) {
    removeCompareSelection(id)
    setReloadKey(value => value + 1)
  }

  function clear() {
    clearCompareSelection()
    setRecords([])
    setState('empty')
  }

  return (
    <section className="cnx-page-shell mx-auto w-full max-w-7xl px-4 py-9 sm:px-6 lg:px-8 lg:py-12">
      <div className="relative overflow-hidden rounded-[2rem] border border-white/80 bg-white/75 p-6 shadow-[0_24px_70px_rgba(48,65,118,0.10)] backdrop-blur-xl sm:p-8">
        <div className="pointer-events-none absolute -right-16 -top-24 h-64 w-64 rounded-full bg-[#8B83F5]/15 blur-3xl" />
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-[#E5E9FA] bg-white/80 px-3 py-1 text-xs font-semibold text-[#6265C8]">
              <GitCompareArrows className="h-3.5 w-3.5" /> Decision space
            </div>
            <h1 className="mt-4 text-3xl font-semibold tracking-tight text-[#172033] sm:text-4xl">Compare opportunities</h1>
            <p className="mt-2 text-sm text-[#65738B]">A clear side-by-side view of your shortlist.</p>
          </div>
          <Link to="/explore" className="inline-flex items-center gap-2 rounded-xl border border-[#DFE5F2] bg-white px-4 py-2.5 text-sm font-semibold text-[#34415A] shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
            <ArrowLeft className="h-4 w-4" /> Back to explore
          </Link>
        </div>
      </div>

      {state === 'loading' ? <p role="status" className="mt-8 text-sm text-[#65738B]">Loading your shortlist…</p> : null}
      {state === 'error' ? <p role="alert" className="mt-8 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">{error}</p> : null}
      {state === 'empty' ? (
        <div className="mt-8 rounded-[2rem] border border-dashed border-[#CCD5EA] bg-white/70 px-6 py-14 text-center shadow-sm backdrop-blur">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-[#E9ECFF] to-[#F5EFFF] text-[#6064D8] shadow-inner">
            <GitCompareArrows className="h-7 w-7" />
          </div>
          <h2 className="mt-5 text-xl font-semibold text-[#172033]">Your comparison is ready for a shortlist</h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-[#65738B]">Add events from Explore. Compare up to three at a time.</p>
          <Link to="/explore" className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[#4263EB] px-5 py-3 text-sm font-semibold text-white shadow-[0_10px_24px_rgba(66,99,235,0.24)] transition hover:-translate-y-0.5 hover:shadow-[0_14px_30px_rgba(66,99,235,0.28)]">
            Explore hackathons <Sparkles className="h-4 w-4" />
          </Link>
        </div>
      ) : null}

      {state === 'ready' ? (
        <div className="mt-7">
          <div className="mb-4 flex items-center justify-between gap-3">
            <p className="text-sm font-semibold text-[#65738B]">{records.length} of 3 opportunities selected</p>
            <button type="button" onClick={clear} className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold text-[#7A8498] transition hover:bg-rose-50 hover:text-rose-700">
              <Trash2 className="h-4 w-4" /> Clear shortlist
            </button>
          </div>

          <div className="grid items-stretch gap-5 lg:grid-cols-2 xl:grid-cols-3">
            {records.map((record, index) => {
              const eventPage = isSafeExternalHttpUrl(record.official_event_url)
                ? record.official_event_url
                : isSafeExternalHttpUrl(record.official_url) ? record.official_url : null
              const registrationPage = isSafeExternalHttpUrl(record.registration_url) ? record.registration_url : null
              const eventSkills = [...new Set([...(record.skills ?? []), ...(record.technologies ?? [])])]
              const profileSkillMap = new Map(profileSkills.map(skill => [skill.skill_name.trim().toLowerCase(), skill.proficiency]))
              const sharedSkills = eventSkills.filter(skill => profileSkillMap.has(skill.trim().toLowerCase()))
              const otherSkills = eventSkills.filter(skill => !profileSkillMap.has(skill.trim().toLowerCase()))
              const verifiedEvent = record.verification_status === 'verified'
              const registrationVerified = Boolean(record.registration_url_verified_at)

              return (
                <article key={record.id} className="cnx-glass-card cnx-card-3d relative flex h-full flex-col overflow-hidden rounded-[1.75rem] border border-white/90 bg-white/85 p-5 shadow-[0_18px_48px_rgba(39,55,93,0.08)] backdrop-blur-xl sm:p-6">
                  <div className="pointer-events-none absolute -right-12 -top-14 h-36 w-36 rounded-full bg-gradient-to-br from-[#7587FF]/15 to-[#B69BFA]/10 blur-2xl" />
                  <div className="relative flex items-start justify-between gap-3">
                    <span className="inline-flex h-8 min-w-8 items-center justify-center rounded-xl bg-[#EEF0FF] px-2 text-xs font-bold text-[#555ED2]">0{index + 1}</span>
                    <button type="button" onClick={() => remove(record.id)} aria-label={`Remove ${record.title} from comparison`} className="rounded-lg p-2 text-[#8791A4] transition hover:bg-rose-50 hover:text-rose-700">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <h2 className="relative mt-4 text-xl font-semibold leading-snug tracking-tight text-[#172033]">
                    <Link to={`/hackathons/${encodeURIComponent(record.slug ?? record.id)}`} className="hover:text-[#4263EB]">{record.title}</Link>
                  </h2>
                  <p className="mt-1 text-sm text-[#65738B]">{displayText(record.organizer_name)}</p>

                  <div className="mt-4 flex flex-wrap gap-2">
                    <span className="rounded-full bg-slate-100 px-3 py-1 text-[11px] font-semibold text-slate-700">Published</span>
                    <span className={`rounded-full px-3 py-1 text-[11px] font-semibold ${verifiedEvent ? 'bg-emerald-50 text-emerald-800' : 'bg-violet-50 text-violet-800'}`}>
                      {verifiedEvent ? 'Event verified' : 'Details pending verification'}
                    </span>
                    <span className={`rounded-full px-3 py-1 text-[11px] font-semibold ${registrationVerified ? 'bg-cyan-50 text-cyan-800' : 'bg-amber-50 text-amber-800'}`}>
                      {registrationVerified ? 'Registration checked' : registrationPage ? 'Registration not checked' : 'No registration link'}
                    </span>
                  </div>

                  <div className="mt-5 grid grid-cols-2 gap-2">
                    <QuickFact label="Mode" value={formatMode(record.mode)} />
                    <QuickFact label="Team size" value={formatTeamSize(record.team_size_min, record.team_size_max)} />
                    <QuickFact label="Deadline" value={formatDateTime(record.registration_deadline)} />
                    <QuickFact label="Prize" value={formatPrize(record)} />
                  </div>

                  <div className="mt-5 space-y-3 border-t border-[#E8ECF5] pt-4">
                    {detailRows.map(row => (
                      <div key={row.label} className="flex items-start justify-between gap-4 text-sm">
                        <span className="text-[#8A94A8]">{row.label}</span>
                        <span className="max-w-[62%] text-right font-medium leading-5 text-[#344158]">{row.value(record)}</span>
                      </div>
                    ))}
                  </div>

                  <div className="mt-5 rounded-2xl bg-gradient-to-br from-[#F4F5FF] to-[#FAF7FF] p-4">
                    <h3 className="text-xs font-bold uppercase tracking-[0.12em] text-[#6568C8]">Your skill overlap</h3>
                    {profileSkills.length === 0 ? (
                      <p className="mt-2 text-xs leading-5 text-[#65738B]">Add skills in your profile to compare your experience with event tags.</p>
                    ) : eventSkills.length === 0 ? (
                      <p className="mt-2 text-xs leading-5 text-[#65738B]">The organiser has not supplied event skill tags for this listing.</p>
                    ) : (
                      <>
                        <p className="mt-2 text-xs leading-5 text-[#344158]">{sharedSkills.length} listed event skill{sharedSkills.length === 1 ? '' : 's'} match your profile.</p>
                        {sharedSkills.length > 0 ? <div className="mt-2 flex flex-wrap gap-1.5">{sharedSkills.map(skill => <span key={skill} className="rounded-lg bg-emerald-100 px-2 py-1 text-[11px] font-semibold text-emerald-800">{skill} · {profileSkillMap.get(skill.trim().toLowerCase())}/5</span>)}</div> : null}
                        {otherSkills.length > 0 ? <p className="mt-2 text-[11px] leading-5 text-[#7B8498]">Also listed: {otherSkills.slice(0, 5).join(' · ')}</p> : null}
                      </>
                    )}
                  </div>

                  <div className="mt-auto flex flex-col gap-2 border-t border-[#E8ECF5] pt-4">
                    {eventPage ? <a href={eventPage} target="_blank" rel="noreferrer noopener" className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#DDE3F2] bg-white px-3 py-2.5 text-xs font-semibold text-[#485670] transition hover:-translate-y-0.5 hover:border-[#AEBBFA] hover:shadow-md">Official event page <ExternalLink className="h-3.5 w-3.5" /></a> : <span className="text-center text-xs text-[#8A94A8]">Official event page not provided</span>}
                    {registrationPage ? <a href={registrationPage} target="_blank" rel="noreferrer noopener" className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#4263EB] px-3 py-2.5 text-xs font-semibold text-white shadow-[0_8px_20px_rgba(66,99,235,0.20)] transition hover:-translate-y-0.5 hover:shadow-[0_12px_26px_rgba(66,99,235,0.26)]">Open registration <ExternalLink className="h-3.5 w-3.5" /></a> : <span className="text-center text-xs text-[#8A94A8]">Registration destination not available</span>}
                  </div>
                </article>
              )
            })}
          </div>
        </div>
      ) : null}
    </section>
  )
}

function QuickFact({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-[#E9ECF6] bg-white/80 p-3">
      <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[#929BB0]">{label}</p>
      <p className="mt-1 break-words text-xs font-semibold leading-5 text-[#344158]">{value}</p>
    </div>
  )
}

export default ComparePage
