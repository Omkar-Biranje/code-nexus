import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { ArrowLeft, ArrowRight, Check, ExternalLink, GitCompareArrows, Lightbulb, Sparkles, Trash2 } from 'lucide-react'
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
type Comparison = {
  record: HackathonRecord
  eventSkills: string[]
  sharedSkills: string[]
  uncoveredSkills: string[]
  skillFit: number | null
}

function normalizeSkill(value: string) {
  return value.trim().toLocaleLowerCase().replace(/[^a-z0-9+#.]+/g, ' ')
}

function daysUntil(value: string | null) {
  if (!value) return null
  const timestamp = Date.parse(value)
  if (!Number.isFinite(timestamp)) return null
  return Math.ceil((timestamp - Date.now()) / 86_400_000)
}

function deadlineLabel(value: string | null) {
  const days = daysUntil(value)
  if (days === null) return 'Not specified'
  if (days < 0) return 'Registration closed'
  if (days === 0) return 'Closes today'
  if (days === 1) return '1 day left'
  return days + ' days left'
}

function ComparePage() {
  const [state, setState] = useState<CompareState>('loading')
  const [records, setRecords] = useState<HackathonRecord[]>([])
  const [profileSkills, setProfileSkills] = useState<ProfileSkill[]>([])
  const [reloadKey, setReloadKey] = useState(0)
  const [error, setError] = useState<string | undefined>()
  const [differencesOnly, setDifferencesOnly] = useState(false)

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

  const comparisons = useMemo<Comparison[]>(() => {
    const profile = new Map(profileSkills.map(skill => [normalizeSkill(skill.skill_name), skill.proficiency]))
    return records.map(record => {
      const eventSkills = [...new Set([...(record.skills ?? []), ...(record.technologies ?? [])].map(skill => skill.trim()).filter(Boolean))]
      const sharedSkills = eventSkills.filter(skill => profile.has(normalizeSkill(skill)))
      const uncoveredSkills = eventSkills.filter(skill => !profile.has(normalizeSkill(skill)))
      return {
        record,
        eventSkills,
        sharedSkills,
        uncoveredSkills,
        skillFit: eventSkills.length && profile.size ? Math.round(sharedSkills.length / eventSkills.length * 100) : null,
      }
    })
  }, [records, profileSkills])

  const bestFit = useMemo(() => comparisons
    .filter(item => item.skillFit !== null)
    .sort((a, b) => (b.skillFit ?? -1) - (a.skillFit ?? -1))[0], [comparisons])

  const soonestDeadline = useMemo(() => comparisons
    .filter(item => item.record.registration_deadline && (daysUntil(item.record.registration_deadline) ?? -1) >= 0)
    .sort((a, b) => Date.parse(a.record.registration_deadline!) - Date.parse(b.record.registration_deadline!))[0], [comparisons])

  const matrixRows = useMemo(() => {
    const rows: Array<{ label: string; value: (item: Comparison) => string }> = [
      { label: 'Skill overlap', value: item => item.skillFit === null ? 'Not enough shared data' : item.skillFit + '% profile overlap' },
      { label: 'Registration', value: item => deadlineLabel(item.record.registration_deadline) },
      { label: 'Deadline date', value: item => formatDateTime(item.record.registration_deadline) },
      { label: 'Format', value: item => formatMode(item.record.mode) },
      { label: 'Team size', value: item => formatTeamSize(item.record.team_size_min, item.record.team_size_max) },
      { label: 'Entry fee', value: item => formatEntryFee(item.record.entry_fee, item.record.currency) },
      { label: 'Prize', value: item => formatPrize(item.record) },
      { label: 'Location', value: item => [item.record.location, item.record.country].filter(Boolean).join(', ') || 'Not specified' },
      { label: 'Eligibility', value: item => displayText(item.record.eligibility) },
      { label: 'Event dates', value: item => [formatDateTime(item.record.event_start_at), formatDateTime(item.record.event_end_at)].filter(value => value !== 'Not specified').join(' – ') || 'Not specified' },
      { label: 'Event skill tags', value: item => item.eventSkills.length ? item.eventSkills.join(', ') : 'Not supplied' },
      { label: 'Official event page', value: item => isSafeExternalHttpUrl(item.record.official_event_url) ? 'Available' : 'Not available' },
      { label: 'Registration destination', value: item => isSafeExternalHttpUrl(item.record.registration_url) && item.record.registration_url_verified_at ? 'Checked destination' : 'Not available' },
    ]
    return differencesOnly
      ? rows.filter(row => new Set(comparisons.map(item => row.value(item))).size > 1)
      : rows
  }, [comparisons, differencesOnly])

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
      <div className="cnx-hero-panel relative overflow-hidden p-6 sm:p-8 lg:p-9">
        <div className="relative flex flex-wrap items-end justify-between gap-5">
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#DDE4F2] bg-white px-3 py-1.5 text-xs font-semibold text-[#4263EB]">
              <GitCompareArrows className="h-4 w-4" /> Opportunity decision board
            </div>
            <h1 className="mt-4 text-3xl font-semibold tracking-tight text-[#172033] sm:text-4xl">Choose your next build</h1>
            <p className="mt-2 max-w-2xl text-sm leading-7 text-[#65738B]">Compare the details that shape your decision, see where your current skills overlap, and spot the facts you still need to confirm.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to="/explore" className="inline-flex items-center gap-2 rounded-xl border border-[#DDE3EF] bg-white px-4 py-2.5 text-sm font-semibold text-[#34415A] transition hover:border-[#AEBBFA]">
              <ArrowLeft className="h-4 w-4" /> Explore more
            </Link>
            {records.length > 0 ? <button type="button" onClick={clear} className="inline-flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold text-[#7A8498] transition hover:bg-rose-50 hover:text-rose-700"><Trash2 className="h-4 w-4" /> Clear board</button> : null}
          </div>
        </div>
      </div>

      {state === 'loading' ? <p role="status" className="mt-8 text-sm text-[#65738B]">Loading your comparison board…</p> : null}
      {state === 'error' ? <p role="alert" className="mt-8 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">{error}</p> : null}
      {state === 'empty' ? (
        <div className="mt-8 rounded-3xl border border-dashed border-[#CCD5EA] bg-white px-6 py-14 text-center">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-[#EEF2FF] text-[#4263EB]"><GitCompareArrows className="h-7 w-7" /></div>
          <h2 className="mt-5 text-xl font-semibold text-[#172033]">Your decision board is empty</h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-[#65738B]">Save up to three opportunities from Explore, then compare deadline, format, team size, prizes, eligibility and skill overlap here.</p>
          <Link to="/explore" className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[#4263EB] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#3556D8]">Build your shortlist <ArrowRight className="h-4 w-4" /></Link>
        </div>
      ) : null}

      {state === 'ready' ? (
        <>
          <div className="mt-7 grid gap-4 md:grid-cols-3">
            <article className="rounded-2xl border border-[#DCE4F1] bg-white p-5">
              <p className="text-xs font-semibold uppercase tracking-[0.13em] text-[#7A8498]">Shortlist</p>
              <p className="mt-2 text-3xl font-semibold tracking-tight text-[#172033] tabular-nums">{records.length}<span className="ml-1 text-base font-medium text-[#98A2B3]">/ 3</span></p>
              <p className="mt-1 text-xs text-[#65738B]">Opportunities on your board</p>
            </article>
            <article className="rounded-2xl border border-[#DCE4F1] bg-white p-5">
              <p className="text-xs font-semibold uppercase tracking-[0.13em] text-[#7A8498]">Strongest skill overlap</p>
              <p className="mt-2 text-3xl font-semibold tracking-tight text-[#172033] tabular-nums">{bestFit?.skillFit !== null && bestFit?.skillFit !== undefined ? bestFit.skillFit + '%' : '—'}</p>
              <p className="mt-1 truncate text-xs text-[#65738B]">{bestFit ? bestFit.record.title : 'Add skills to your profile to see a fit signal'}</p>
            </article>
            <article className="rounded-2xl border border-[#DCE4F1] bg-white p-5">
              <p className="text-xs font-semibold uppercase tracking-[0.13em] text-[#7A8498]">Nearest deadline</p>
              <p className="mt-2 text-xl font-semibold tracking-tight text-[#172033]">{soonestDeadline ? deadlineLabel(soonestDeadline.record.registration_deadline) : 'No date supplied'}</p>
              <p className="mt-1 truncate text-xs text-[#65738B]">{soonestDeadline?.record.title ?? 'Check organiser pages for updates'}</p>
            </article>
          </div>

          {bestFit ? (
            <section className="mt-6 rounded-3xl border border-[#D5E0F8] bg-[#F5F7FF] p-5 sm:p-6">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white text-[#4263EB]"><Sparkles className="h-5 w-5" /></div>
                  <div><p className="text-xs font-semibold uppercase tracking-[0.13em] text-[#5968BD]">Your strongest skill fit</p><h2 className="mt-1 text-lg font-semibold text-[#172033]">{bestFit.record.title}</h2><p className="mt-1 text-sm leading-6 text-[#65738B]">{bestFit.sharedSkills.length} of {bestFit.eventSkills.length} listed event skills overlap with your profile. This is a skill-tag comparison, not an eligibility decision.</p></div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="relative flex h-16 w-16 shrink-0 items-center justify-center rounded-full" style={{ background: 'conic-gradient(#4263EB ' + (bestFit.skillFit ?? 0) * 3.6 + 'deg, #DDE4F2 0deg)' }}>
                    <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#F5F7FF] text-sm font-bold text-[#253A9B]">{bestFit.skillFit}%</div>
                  </div>
                  <Link to={'/hackathons/' + encodeURIComponent(bestFit.record.slug ?? bestFit.record.id)} className="inline-flex items-center gap-2 rounded-xl bg-[#243B91] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#1B2F78]">View event <ArrowRight className="h-4 w-4" /></Link>
                </div>
              </div>
            </section>
          ) : profileSkills.length === 0 ? (
            <section className="mt-6 flex flex-col gap-3 rounded-3xl border border-[#DCE4F1] bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
              <div><p className="font-semibold text-[#172033]">Want a personal skill-fit signal?</p><p className="mt-1 text-sm text-[#65738B]">Add your skills to your profile. The comparison only scores overlaps when both sides provide skill tags.</p></div>
              <Link to="/profile" className="inline-flex shrink-0 items-center gap-2 text-sm font-semibold text-[#4263EB]">Update profile <ArrowRight className="h-4 w-4" /></Link>
            </section>
          ) : null}

          <section className="mt-8">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div><h2 className="text-xl font-semibold text-[#172033]">Side-by-side decision matrix</h2><p className="mt-1 text-sm text-[#65738B]">Values come from the current verified listing data. Missing facts are shown as not specified.</p></div>
              <label className="inline-flex items-center gap-2 rounded-xl border border-[#DCE4F1] bg-white px-3 py-2 text-xs font-semibold text-[#46546D]">
                <input type="checkbox" checked={differencesOnly} onChange={event => setDifferencesOnly(event.target.checked)} className="h-4 w-4 accent-[#4263EB]" />
                Show differences only
              </label>
            </div>
            <div className="overflow-hidden rounded-3xl border border-[#DCE4F1] bg-white shadow-[0_12px_35px_rgba(30,48,90,0.05)]">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] border-collapse text-left">
                  <thead>
                    <tr className="bg-[#F7F8FC]">
                      <th className="sticky left-0 z-10 min-w-40 border-b border-[#E8ECF3] bg-[#F7F8FC] px-4 py-4 text-xs font-semibold uppercase tracking-wide text-[#7B8799]">Compare by</th>
                      {comparisons.map((item, index) => (
                        <th key={item.record.id} className="min-w-56 border-b border-l border-[#E8ECF3] px-4 py-4 align-top">
                          <div className="flex items-start justify-between gap-3">
                            <span className="rounded-lg bg-[#EAF0FF] px-2 py-1 text-[10px] font-bold text-[#4263EB]">OPTION 0{index + 1}</span>
                            <button type="button" onClick={() => remove(item.record.id)} aria-label={'Remove ' + item.record.title} className="rounded-lg p-1.5 text-[#8A94A8] hover:bg-rose-50 hover:text-rose-700"><Trash2 className="h-4 w-4" /></button>
                          </div>
                          <Link to={'/hackathons/' + encodeURIComponent(item.record.slug ?? item.record.id)} className="mt-3 block text-sm font-semibold leading-5 text-[#172033] hover:text-[#4263EB]">{item.record.title}</Link>
                          <p className="mt-1 text-xs font-medium text-[#7A8498]">{displayText(item.record.organizer_name)}</p>
                          {bestFit?.record.id === item.record.id ? <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-[#E9F8F1] px-2.5 py-1 text-[10px] font-semibold text-[#16744D]"><Check className="h-3 w-3" /> Best skill fit</span> : null}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {matrixRows.map((row, index) => {
                      const values = comparisons.map(item => row.value(item))
                      const allSame = new Set(values).size === 1
                      return (
                        <tr key={row.label} className={index % 2 === 0 ? 'bg-white' : 'bg-[#FAFBFD]'}>
                          <th className="sticky left-0 z-[1] border-b border-[#EDF0F5] bg-inherit px-4 py-3 text-xs font-semibold text-[#65738B]">{row.label}</th>
                          {comparisons.map((item, columnIndex) => (
                            <td key={item.record.id} className={'border-b border-l border-[#EDF0F5] px-4 py-3 text-xs leading-5 ' + (row.label === 'Skill overlap' && bestFit?.record.id === item.record.id ? 'bg-[#F3F6FF] font-semibold text-[#2947B0]' : 'text-[#344158]') + (allSame && differencesOnly ? ' opacity-70' : '')}>
                              {values[columnIndex]}
                            </td>
                          ))}
                        </tr>
                      )
                    })}
                    {matrixRows.length === 0 ? <tr><td colSpan={comparisons.length + 1} className="px-4 py-8 text-center text-sm text-[#65738B]">All available values are the same across this shortlist.</td></tr> : null}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          <section className="mt-8 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {comparisons.map(item => {
              const eventPage = isSafeExternalHttpUrl(item.record.official_event_url)
                ? item.record.official_event_url
                : isSafeExternalHttpUrl(item.record.official_url) ? item.record.official_url : null
              const registrationPage = isSafeExternalHttpUrl(item.record.registration_url) ? item.record.registration_url : null
              const openDateDays = daysUntil(item.record.registration_deadline)
              return (
                <article key={item.record.id} className="cnx-glass-card rounded-3xl p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div><p className="text-xs font-semibold uppercase tracking-[0.13em] text-[#7A8498]">Next steps</p><h3 className="mt-1 text-lg font-semibold text-[#172033]">{item.record.title}</h3></div>
                    {item.skillFit !== null ? <span className="rounded-full bg-[#EEF2FF] px-3 py-1 text-xs font-semibold text-[#4263EB]">{item.skillFit}% skill fit</span> : <span className="rounded-full bg-[#F1F3F6] px-3 py-1 text-xs font-semibold text-[#7A8498]">Fit unknown</span>}
                  </div>
                  <div className="mt-4 space-y-2">
                    <p className="flex items-start gap-2 text-sm text-[#46546D]"><Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-[#4263EB]" />{item.sharedSkills.length ? 'You already list ' + item.sharedSkills.join(', ') + '.' : 'No listed skill overlap is confirmed from the available tags.'}</p>
                    {item.uncoveredSkills.length ? <p className="pl-6 text-xs leading-5 text-[#7A8498]">Explore or develop: {item.uncoveredSkills.slice(0, 6).join(', ')}</p> : null}
                    <p className="flex items-start gap-2 text-sm text-[#46546D]"><Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[#4263EB]" />{openDateDays !== null && openDateDays >= 0 ? deadlineLabel(item.record.registration_deadline) : 'Confirm current availability on the organiser page.'}</p>
                  </div>
                  <div className="mt-5 flex flex-col gap-2 border-t border-[#E8ECF3] pt-4">
                    {eventPage ? <a href={eventPage} target="_blank" rel="noreferrer noopener" className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#DDE3F2] bg-white px-3 py-2.5 text-xs font-semibold text-[#485670] transition hover:border-[#AEBBFA]">Official event page <ExternalLink className="h-3.5 w-3.5" /></a> : <span className="text-center text-xs text-[#8A94A8]">Official event page not available</span>}
                    {registrationPage ? <a href={registrationPage} target="_blank" rel="noreferrer noopener" className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#4263EB] px-3 py-2.5 text-xs font-semibold text-white transition hover:bg-[#3556D8]">Open registration <ExternalLink className="h-3.5 w-3.5" /></a> : <span className="text-center text-xs text-[#8A94A8]">Registration destination not available</span>}
                  </div>
                </article>
              )
            })}
          </section>
        </>
      ) : null}
    </section>
  )
}

export default ComparePage
