import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { ArrowLeftRight, ArrowRight, CheckCircle2, GitCompareArrows, Sparkles, Trash2 } from 'lucide-react'
import type { HackathonRecord } from '../types/hackathon'
import { fetchPublishedHackathonById } from '../lib/hackathons'
import { clearCompareSelection, getCompareSelection, removeCompareSelection } from '../lib/compareSelection'
import { displayText, formatDateTime, formatEntryFee, formatMode, formatPrize, formatTeamSize } from '../lib/hackathonFormat'
import { getSupabaseClient } from '../lib/supabase'

type CompareState = 'loading' | 'ready' | 'empty' | 'error'

const rows: Array<{ label: string; value: (record: HackathonRecord) => string }> = [
  { label: 'Organizer', value: record => displayText(record.organizer_name) },
  { label: 'Mode', value: record => formatMode(record.mode) },
  { label: 'Location', value: record => [record.location, record.country].filter(Boolean).join(', ') || 'Not specified' },
  { label: 'Registration deadline', value: record => formatDateTime(record.registration_deadline) },
  { label: 'Event start', value: record => formatDateTime(record.event_start_at) },
  { label: 'Team size', value: record => formatTeamSize(record.team_size_min, record.team_size_max) },
  { label: 'Eligibility', value: record => displayText(record.eligibility) },
  { label: 'Entry fee', value: record => formatEntryFee(record.entry_fee, record.currency) },
  { label: 'Prize', value: record => formatPrize(record) },
  { label: 'Event skills & technologies', value: record => [...(record.skills ?? []), ...(record.technologies ?? [])].slice(0, 8).join(', ') || 'Not specified' },
  { label: 'Event verification', value: record => record.verification_status === 'verified' ? 'Independently verified' : 'Published · not independently verified' },
  { label: 'Registration destination', value: record => record.registration_url_verified_at ? 'Destination checked' : record.registration_url ? 'Provided · not independently verified' : 'Not provided' },
  { label: 'Source', value: record => displayText(record.source_name) },
]

function normalized(value: string) {
  return value.trim().toLocaleLowerCase()
}

function skillAlignment(record: HackathonRecord, profileSkills: string[], loaded: boolean) {
  const expected = [...new Set([...(record.skills ?? []), ...(record.technologies ?? [])].map(value => value.trim()).filter(Boolean))]
  if (expected.length === 0) return 'Event skills are not listed'
  if (!loaded) return 'Loading your skill profile…'
  if (profileSkills.length === 0) return 'Add skills to your profile to see personal alignment'
  const known = new Set(profileSkills.map(normalized))
  const matched = expected.filter(skill => known.has(normalized(skill)))
  const missing = expected.filter(skill => !known.has(normalized(skill)))
  if (matched.length === 0) return `No exact skill overlap found · review: ${missing.slice(0, 4).join(', ')}`
  return `You have: ${matched.slice(0, 4).join(', ')}${missing.length ? ` · Other listed skills: ${missing.slice(0, 3).join(', ')}` : ' · All listed skills match'}`
}

function ComparePage() {
  const [state, setState] = useState<CompareState>('loading')
  const [records, setRecords] = useState<HackathonRecord[]>([])
  const [reloadKey, setReloadKey] = useState(0)
  const [error, setError] = useState<string | undefined>()
  const [profileSkills, setProfileSkills] = useState<string[]>([])
  const [skillsLoaded, setSkillsLoaded] = useState(false)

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
      setState(next.length > 0 ? 'ready' : 'empty')
    }
    void load()
    return () => { active = false }
  }, [reloadKey])

  useEffect(() => {
    let active = true
    const loadProfileSkills = async () => {
      const supabase = getSupabaseClient()
      if (!supabase) { setSkillsLoaded(true); return }
      const { data: auth } = await supabase.auth.getUser()
      if (!auth.user) { setSkillsLoaded(true); return }
      const { data, error: skillError } = await supabase
        .from('student_skills')
        .select('skill_name')
        .eq('user_id', auth.user.id)
      if (!active) return
      if (!skillError) setProfileSkills((data ?? []).map(row => row.skill_name))
      setSkillsLoaded(true)
    }
    void loadProfileSkills()
    return () => { active = false }
  }, [])

  const hasPersonalSkills = profileSkills.length > 0
  const alignedCount = useMemo(() => records.filter(record => {
    const listed = [...(record.skills ?? []), ...(record.technologies ?? [])]
    const known = new Set(profileSkills.map(normalized))
    return listed.some(skill => known.has(normalized(skill)))
  }).length, [records, profileSkills])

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
    <section className="cnx-page-shell mx-auto w-full max-w-7xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
      <div className="cnx-hero-panel p-6 sm:p-8 lg:p-10">
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div className="max-w-3xl">
            <p className="cnx-kicker">Decision cockpit · Opportunity fit</p>
            <h1 className="mt-3 text-3xl font-semibold tracking-tight text-[#172033] sm:text-4xl">Compare hackathons</h1>
            <p className="mt-3 max-w-2xl text-sm leading-7 text-[#65738B] sm:text-base">Compare up to three opportunities across deadlines, team rules, eligibility, prizes and listed skills. Missing facts stay visible instead of being guessed.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to="/explore" className="inline-flex items-center gap-2 rounded-xl border border-[#D9DDF4] bg-white/85 px-4 py-2.5 text-sm font-semibold text-[#4D5AC6] shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"><ArrowLeftRight className="h-4 w-4" /> Add opportunities</Link>
            <Link to="/skill-gaps" className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#465DE5] to-[#7563E8] px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-[#5968DB]/20 transition hover:-translate-y-0.5"><Sparkles className="h-4 w-4" /> Skill gap analysis</Link>
          </div>
        </div>
      </div>

      {state === 'loading' ? <p role="status" className="mt-8 text-sm text-[#65738B]">Loading your comparison…</p> : null}
      {state === 'error' ? <p role="alert" className="mt-8 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">{error}</p> : null}
      {state === 'empty' ? (
        <div className="cnx-glass-card mt-8 rounded-3xl px-6 py-12 text-center sm:py-16">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-[#EDEBFF] to-[#DFF9FB] text-[#625EE0] shadow-inner"><GitCompareArrows className="h-8 w-8" /></div>
          <h2 className="mt-5 text-xl font-semibold text-[#172033]">Build your comparison</h2>
          <p className="mx-auto mt-2 max-w-xl text-sm leading-6 text-[#65738B]">Open Explore, add up to three events using the Compare control on each card, then return here for a side-by-side decision view.</p>
          <Link to="/explore" className="mt-6 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#465DE5] to-[#7563E8] px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-[#5968DB]/20 transition hover:-translate-y-0.5">Explore hackathons <ArrowLeftRight className="h-4 w-4" /></Link>
        </div>
      ) : null}

      {state === 'ready' ? (
        <div className="mt-8">
          <div className="mb-5 grid gap-4 sm:grid-cols-3">
            <div className="cnx-metric-tile p-5"><p className="text-xs font-semibold uppercase tracking-wider text-[#65738B]">Selected events</p><p className="mt-2 text-3xl font-semibold text-[#465DE5]">{records.length}<span className="ml-1 text-sm font-medium text-[#8995A9]">/ 3</span></p></div>
            <div className="cnx-metric-tile p-5"><p className="text-xs font-semibold uppercase tracking-wider text-[#65738B]">Your skill profile</p><p className="mt-2 text-lg font-semibold text-[#172033]">{skillsLoaded ? hasPersonalSkills ? `${profileSkills.length} skills added` : 'Not added yet' : 'Loading…'}</p></div>
            <div className="cnx-metric-tile p-5"><p className="text-xs font-semibold uppercase tracking-wider text-[#65738B]">Events with skill overlap</p><p className="mt-2 text-3xl font-semibold text-emerald-700">{hasPersonalSkills ? alignedCount : '—'}</p></div>
          </div>
          {!hasPersonalSkills && skillsLoaded ? <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#D9DDF4] bg-white/85 p-4 text-sm text-[#65738B]"><span>Add your skills to see which event requirements overlap with your profile.</span><Link to="/profile" className="font-semibold text-[#555ED3]">Complete profile <ArrowRight className="ml-1 inline h-3.5 w-3.5" /></Link></div> : null}
          <div className="mb-4 flex justify-end">
            <button type="button" onClick={clear} className="inline-flex items-center gap-2 text-sm font-semibold text-[#65738B] transition hover:text-rose-700"><Trash2 className="h-4 w-4" /> Clear comparison</button>
          </div>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {records.map((record, index) => (
              <article key={record.id} className="cnx-glass-card cnx-card-3d rounded-3xl p-5 sm:p-6">
                <div className="flex items-start justify-between gap-3"><span className="rounded-full bg-[#EEF0FF] px-3 py-1 text-xs font-bold text-[#5961CF]">OPTION 0{index + 1}</span><button type="button" onClick={() => remove(record.id)} aria-label={`Remove ${record.title} from comparison`} className="rounded-lg p-2 text-[#8995A9] transition hover:bg-rose-50 hover:text-rose-700"><Trash2 className="h-4 w-4" /></button></div>
                <Link to={`/hackathons/${encodeURIComponent(record.slug ?? record.id)}`} className="mt-4 block text-lg font-semibold leading-snug text-[#172033] transition hover:text-[#555ED3]">{record.title}</Link>
                <p className="mt-2 text-sm text-[#65738B]">{displayText(record.organizer_name)}</p>
                <div className="mt-4 rounded-2xl border border-[#E3E6F5] bg-white/75 p-3">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#7B83A0]">Your skill alignment</p>
                  <p className="mt-1.5 text-sm leading-6 text-[#4C5870]">{skillAlignment(record, profileSkills, skillsLoaded)}</p>
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <span className="rounded-lg bg-[#F0F3FA] px-2.5 py-1 text-xs font-medium text-[#556178]">{formatMode(record.mode)}</span>
                  <span className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${record.verification_status === 'verified' ? 'bg-emerald-50 text-emerald-800' : 'bg-violet-50 text-violet-800'}`}>{record.verification_status === 'verified' ? 'Verified event' : 'Not independently verified'}</span>
                </div>
                <div className="mt-4 flex flex-wrap gap-3 border-t border-[#E6E9F3] pt-4 text-xs font-semibold">
                  <Link to={`/hackathons/${encodeURIComponent(record.slug ?? record.id)}`} className="text-[#555ED3] hover:text-[#343EAA]">Full event details</Link>
                  {record.registration_url ? <a href={record.registration_url} target="_blank" rel="noreferrer noopener" className="text-[#65738B] hover:text-[#172033]">Registration ↗</a> : <span className="text-[#8995A9]">No registration URL</span>}
                </div>
              </article>
            ))}
          </div>

          <div className="cnx-glass-card mt-6 overflow-hidden rounded-3xl">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5EAF2] px-5 py-4 sm:px-6">
              <div><p className="cnx-kicker">Side-by-side facts</p><h2 className="mt-1 text-lg font-semibold text-[#172033]">Compare the details</h2></div>
              <span className="text-xs text-[#8995A9]">Unknown facts are labelled, not inferred</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] border-collapse text-left text-sm">
                <thead className="bg-[#F4F6FC]">
                  <tr><th scope="col" className="w-48 px-4 py-4 font-semibold text-[#65738B]">Criteria</th>{records.map(record => <th scope="col" key={record.id} className="min-w-56 px-4 py-4 font-semibold text-[#172033]">{record.title}</th>)}</tr>
                </thead>
                <tbody>{rows.map(row => <tr key={row.label} className="border-t border-[#E8EBF4]"><th scope="row" className="bg-[#F8F9FD] px-4 py-3 font-semibold text-[#48546B]">{row.label}</th>{records.map(record => <td key={record.id} className="px-4 py-3 leading-6 text-[#65738B]">{row.value(record)}</td>)}</tr>)}</tbody>
              </table>
            </div>
          </div>
          <p className="mt-4 flex items-center gap-2 text-xs text-[#7B879D]"><CheckCircle2 className="h-4 w-4 text-[#25A987]" /> Compare selections are stored in this browser. Your private skill profile is only used to show exact listed-skill overlap.</p>
        </div>
      ) : null}
    </section>
  )
}

export default ComparePage
