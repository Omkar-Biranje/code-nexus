import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { AlertTriangle, ArrowLeft, ArrowRight, Award, CheckCircle2, CircleHelp, ExternalLink, GitCompareArrows, MapPin, Trash2 } from 'lucide-react'
import type { HackathonRecord } from '../types/hackathon'
import { fetchPublishedHackathonById } from '../lib/hackathons'
import { clearCompareSelection, getCompareSelection, removeCompareSelection } from '../lib/compareSelection'
import { calculateHackathonCompatibility, getCompatibilityRecommendation, isRecommendedCandidate, type CompatibilityProfile, type CompatibilityResult } from '../lib/compareCompatibility'
import { formatDateTime, formatEntryFee, formatMode, formatPrize, formatTeamSize, isSafeExternalHttpUrl, NOT_SPECIFIED } from '../lib/hackathonFormat'
import { getSupabaseClient } from '../lib/supabase'

type CompareState = 'loading' | 'ready' | 'empty' | 'error'
type Comparison = { record: HackathonRecord; compatibility: CompatibilityResult }

function daysUntil(value: string | null) {
  if (!value) return null

  const raw = value.trim()
  const dateOnly = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (dateOnly) {
    const year = Number(dateOnly[1])
    const month = Number(dateOnly[2])
    const day = Number(dateOnly[3])
    const target = new Date(year, month - 1, day)
    if (target.getFullYear() !== year || target.getMonth() !== month - 1 || target.getDate() !== day) return null
    const today = new Date()
    const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate())
    return Math.round((target.getTime() - todayStart.getTime()) / 86_400_000)
  }

  const timestamp = Date.parse(raw)
  if (!Number.isFinite(timestamp)) return null
  return Math.ceil((timestamp - Date.now()) / 86_400_000)
}

function deadlineLabel(value: string | null) {
  const days = daysUntil(value)
  if (days === null) return 'See event page'
  if (days < 0) return 'Registration closed'
  if (days === 0) return 'Closes today'
  if (days === 1) return '1 day left'
  return days + ' days left'
}

function registrationLabel(result: CompatibilityResult) {
  switch (result.registration) {
    case 'open': return 'Registration open'
    case 'upcoming': return 'Registration opens later'
    case 'closed': return 'Registration closed'
    case 'cancelled': return 'Event cancelled'
    default: return 'See event page'
  }
}

function eventFact(value: string | null | undefined) {
  const normalized = value?.trim().toLowerCase() ?? ''
  return !normalized || normalized === NOT_SPECIFIED.toLowerCase() || ['unknown', 'not provided', 'n/a', '—'].includes(normalized)
    ? 'See event page'
    : value ?? 'See event page'
}

function eventLocation(record: HackathonRecord) {
  return eventFact([record.location, record.country].filter(Boolean).join(', '))
}

function eventDateRange(record: HackathonRecord) {
  const values = [record.event_start_at, record.event_end_at]
    .filter((value): value is string => Boolean(value))
    .map((value) => formatDateTime(value))
    .filter((value) => value !== NOT_SPECIFIED)
  return eventFact(values.join(' – '))
}

function signalTone(score: number | null) {
  if (score === null) return 'cnx-compare-signal is-unknown'
  if (score >= 75) return 'cnx-compare-signal is-strong'
  if (score >= 45) return 'cnx-compare-signal is-partial'
  return 'cnx-compare-signal is-low'
}

function CompatibilityCard({ item, index, best }: { item: Comparison; index: number; best: boolean }) {
  const { compatibility: result, record } = item
  const recommendation = getCompatibilityRecommendation(result)
  const definitiveBest = best && recommendation === 'confident'
  const provisionalBest = best && recommendation === 'provisional'
  const cardTitle = definitiveBest
    ? 'Best profile match'
    : provisionalBest
      ? 'Provisional best option — incomplete profile data'
      : result.status === 'not_eligible'
        ? 'Eligibility mismatch'
        : recommendation === 'insufficient'
          ? 'Not enough profile data'
          : recommendation === 'provisional'
            ? 'Provisional fit — incomplete profile data'
            : 'Compatibility estimate'
  const eventPage = isSafeExternalHttpUrl(record.official_event_url)
    ? record.official_event_url
    : isSafeExternalHttpUrl(record.official_url) ? record.official_url : null
  const registrationPage = isSafeExternalHttpUrl(record.registration_url) ? record.registration_url : null

  return (
    <article className={definitiveBest ? 'cnx-compare-card is-best' : provisionalBest ? 'cnx-compare-card is-provisional' : 'cnx-compare-card'}>
      <div className="cnx-compare-card-top">
        <span className="cnx-compare-rank">{best ? <Award className="h-3.5 w-3.5" /> : '0' + (index + 1)}</span>
        <span className={'cnx-compare-status ' + (result.registration === 'open' ? 'is-open' : result.registration === 'closed' || result.registration === 'cancelled' ? 'is-closed' : 'is-neutral')}>{registrationLabel(result)}</span>
      </div>
      <div className="mt-4 min-w-0">
        <h3 className="text-lg font-semibold leading-snug text-[#172033]">{record.title}</h3>
        {record.organizer_name?.trim() ? <p className="mt-1 truncate text-xs text-[#7B8799]" title={record.organizer_name}>{record.organizer_name}</p> : null}
      </div>
      <div className="cnx-compare-score-wrap">
        <div className="cnx-compare-score-ring" style={{ background: 'conic-gradient(#5669d7 ' + (result.score ?? 0) * 3.6 + 'deg, #e1e8f4 0deg)' }}>
          <span>{result.score === null ? '—' : result.score + '%'}</span>
          <small>fit</small>
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold leading-5 text-[#24324B]">{cardTitle}</p>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] leading-5 text-[#65738B]">
            <strong className="rounded-full border border-[#DCE4F1] bg-white px-2 py-0.5 font-semibold text-[#46546D]">Evidence coverage: {result.confidence}%</strong>
            {result.confidence < 50 ? <span className="cnx-compare-low-evidence">Low evidence</span> : null}
          </div>
        </div>
      </div>
      {result.status === 'not_eligible' ? (
        <div className="cnx-compare-warning"><AlertTriangle className="h-4 w-4 shrink-0" /> Your profile does not meet at least one structured branch/year requirement.</div>
      ) : null}
      <div className="mt-4 space-y-3">
        {result.signals.map(signal => (
          <div className="cnx-compare-signal-row" key={signal.key}>
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-semibold text-[#46546D]">{signal.label}</span>
              <span className="inline-flex items-center gap-1.5">
                <span className={signalTone(signal.score)}>{signal.score === null ? 'Unknown' : signal.score + '%'}</span>
                {signal.score === null ? (
                  <span className="cnx-compare-unknown-help" role="img" title="Not enough listing/profile data to score this signal." aria-label="Not enough listing/profile data to score this signal.">
                    <CircleHelp className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                ) : null}
              </span>
            </div>
            {signal.score === null ? null : (
              <div className="cnx-compare-signal-track"><span style={{ width: signal.score + '%' }} /></div>
            )}
            <p className="text-[11px] leading-5 text-[#7B8799]">{signal.explanation}</p>
          </div>
        ))}
      </div>
      {result.missingSkills.length ? (
        <div className="mt-4 rounded-xl bg-[#F7F9FC] p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#718096]">Skills to explore</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {result.missingSkills.slice(0, 5).map(skill => <span key={skill} className="cnx-compare-chip">{skill}</span>)}
            {result.missingSkills.length > 5 ? <span className="cnx-compare-chip">+{result.missingSkills.length - 5} more</span> : null}
          </div>
        </div>
      ) : null}
      <div className="cnx-compare-facts">
        <div><span>Format</span><strong>{eventFact(formatMode(record.mode))}</strong></div>
        <div><span>Team size</span><strong>{eventFact(formatTeamSize(record.team_size_min, record.team_size_max))}</strong></div>
        <div><span>Entry fee</span><strong>{eventFact(formatEntryFee(record.entry_fee, record.currency))}</strong></div>
        <div><span>Prize</span><strong>{eventFact(formatPrize(record))}</strong></div>
        <div><span>Deadline</span><strong>{deadlineLabel(record.registration_deadline)}</strong></div>
        <div><span>Location</span><strong>{eventLocation(record)}</strong></div>
        <div><span>Event dates</span><strong>{eventDateRange(record)}</strong></div>
        <div><span>Eligibility note</span><strong>{eventFact(record.eligibility)}</strong></div>
      </div>
      <div className="mt-5 flex flex-col gap-2 border-t border-[#E8ECF3] pt-4">
        <Link to={'/hackathons/' + encodeURIComponent(record.slug ?? record.id)} className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#334CB4] px-3 py-2.5 text-xs font-semibold text-white transition hover:bg-[#263C9D]">Review event details <ArrowRight className="h-3.5 w-3.5" /></Link>
        {eventPage ? <a href={eventPage} target="_blank" rel="noreferrer noopener" className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#DDE3F2] bg-white px-3 py-2.5 text-xs font-semibold text-[#485670] hover:border-[#AEBBFA]">Official event page <ExternalLink className="h-3.5 w-3.5" /></a> : null}
        {registrationPage && record.registration_url_verified_at ? <a href={registrationPage} target="_blank" rel="noreferrer noopener" className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#DDE3F2] bg-white px-3 py-2.5 text-xs font-semibold text-[#485670] hover:border-[#AEBBFA]">Verified registration destination <ExternalLink className="h-3.5 w-3.5" /></a> : null}
      </div>
    </article>
  )
}
function ComparePage() {
  const [state, setState] = useState<CompareState>('loading')
  const [records, setRecords] = useState<HackathonRecord[]>([])
  const [profile, setProfile] = useState<CompatibilityProfile>({ branch: null, semester: null, country: null, interests: [], skills: [] })
  const [hasProfile, setHasProfile] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const [error, setError] = useState('')
  const [profileWarning, setProfileWarning] = useState('')
  const [selectionNotice, setSelectionNotice] = useState('')
  const [differencesOnly, setDifferencesOnly] = useState(false)

  useEffect(() => {
    let active = true
    const resetProfile = () => {
      setHasProfile(false)
      setProfile({ branch: null, semester: null, country: null, interests: [], skills: [] })
    }

    const load = async () => {
      setState('loading')
      setError('')
      setProfileWarning('')
      setSelectionNotice('')

      try {
        const ids = getCompareSelection()
        if (!ids.length) {
          setRecords([])
          resetProfile()
          setState('empty')
          return
        }

        const eventResults = await Promise.all(ids.map(id => fetchPublishedHackathonById(id)))
        if (!active) return

        const failed = eventResults.find(result => result.status === 'error')
        if (failed?.status === 'error') {
          setError(failed.error ?? 'A shortlisted hackathon could not be loaded.')
          setState('error')
          return
        }

        if (eventResults.some(result => result.status === 'not_configured')) {
          setError('Compare is temporarily unavailable because the event service is not configured. Please try again later.')
          setState('error')
          return
        }

        const unavailableIds = eventResults.flatMap((result, index) =>
          result.status === 'not_found' || result.status === 'empty' ? [ids[index]] : [],
        )
        unavailableIds.forEach(id => removeCompareSelection(id))
        if (unavailableIds.length) {
          setSelectionNotice(
            unavailableIds.length === 1
              ? 'One selected event is no longer available and was removed from your shortlist.'
              : `${unavailableIds.length} selected events are no longer available and were removed from your shortlist.`,
          )
        }

        const next = eventResults.flatMap(result => result.status === 'ready' && result.data ? [result.data] : [])
        setRecords(next)
        if (!next.length) {
          resetProfile()
          setState('empty')
          return
        }

        const supabase = getSupabaseClient()
        if (!supabase) {
          resetProfile()
        } else {
          const { data: auth, error: authError } = await supabase.auth.getUser()
          if (!active) return

          if (authError) {
            resetProfile()
            setProfileWarning('Your events loaded, but your profile could not be checked. Event facts remain available; personal match scores are unavailable until your profile can be loaded.')
          } else if (auth.user) {
            const [profileResult, skillResult] = await Promise.all([
              supabase.from('student_profiles').select('branch,semester,country,interests').eq('user_id', auth.user.id).maybeSingle(),
              supabase.from('student_skills').select('skill_name,proficiency').eq('user_id', auth.user.id),
            ])
            if (!active) return

            if (profileResult.error || skillResult.error) {
              setProfileWarning('Some profile information could not be loaded. Event details remain available, but the personal match may be incomplete. Retry the comparison to try again.')
            }

            const profileData = profileResult.error ? null : profileResult.data
            setHasProfile(Boolean(profileData))
            setProfile({
              branch: profileData?.branch ?? null,
              semester: profileData?.semester ?? null,
              country: profileData?.country ?? null,
              interests: profileData?.interests ?? [],
              skills: skillResult.error ? [] : skillResult.data ?? [],
            })
          } else {
            resetProfile()
          }
        }

        if (active) setState('ready')
      } catch {
        if (active) {
          setError('We could not build your comparison. Check your connection and try again.')
          setState('error')
        }
      }
    }

    void load()
    return () => { active = false }
  }, [reloadKey])

  const comparisons = useMemo<Comparison[]>(() => records.map(record => ({
    record,
    compatibility: calculateHackathonCompatibility(record, profile),
  })), [records, profile])

  const recommended = useMemo(() => comparisons
    .filter(item => isRecommendedCandidate(item.compatibility))
    .sort((a, b) => (b.compatibility.score ?? -1) - (a.compatibility.score ?? -1))[0], [comparisons])
  const soonestDeadline = useMemo(() => comparisons
    .filter(item => item.record.registration_deadline && (daysUntil(item.record.registration_deadline) ?? -1) >= 0)
    .sort((a, b) => Date.parse(a.record.registration_deadline!) - Date.parse(b.record.registration_deadline!))[0], [comparisons])
  const recommendationTier = recommended ? getCompatibilityRecommendation(recommended.compatibility) : null

  const matrixRows = useMemo(() => {
    const rows: Array<{ label: string; value: (item: Comparison) => string }> = [
      { label: 'Profile compatibility', value: item => item.compatibility.score === null ? 'Not enough profile data' : item.compatibility.score + '%' },
      { label: 'Skill overlap', value: item => item.compatibility.sharedSkills.length ? item.compatibility.sharedSkills.join(', ') : 'No confirmed overlap' },
      { label: 'Interest overlap', value: item => item.compatibility.sharedInterests.length ? item.compatibility.sharedInterests.join(', ') : 'No confirmed overlap' },
      { label: 'Structured eligibility', value: item => item.compatibility.status === 'eligible' ? 'Matches supplied rules' : item.compatibility.status === 'not_eligible' ? 'Does not match supplied rules' : 'See organiser eligibility rules' },
      { label: 'Registration', value: item => registrationLabel(item.compatibility) },
      { label: 'Deadline date', value: item => eventFact(formatDateTime(item.record.registration_deadline)) },
      { label: 'Format', value: item => eventFact(formatMode(item.record.mode)) },
      { label: 'Team size', value: item => eventFact(formatTeamSize(item.record.team_size_min, item.record.team_size_max)) },
      { label: 'Entry fee', value: item => eventFact(formatEntryFee(item.record.entry_fee, item.record.currency)) },
      { label: 'Prize', value: item => eventFact(formatPrize(item.record)) },
      { label: 'Location', value: item => eventLocation(item.record) },
      { label: 'Event dates', value: item => eventDateRange(item.record) },
    ]
    return differencesOnly ? rows.filter(row => new Set(comparisons.map(item => row.value(item))).size > 1) : rows
  }, [comparisons, differencesOnly])

  function remove(id: string) {
    removeCompareSelection(id)
    setReloadKey(value => value + 1)
  }
  function clear() {
    clearCompareSelection()
    setRecords([])
    setSelectionNotice('')
    setProfileWarning('')
    setState('empty')
  }

  return (
    <section className="cnx-page-shell cnx-compare-page mx-auto w-full max-w-7xl px-4 py-9 sm:px-6 lg:px-8 lg:py-12">
      <div className="cnx-hero-panel cnx-compare-hero relative overflow-hidden p-6 sm:p-8 lg:p-9">
        <div className="relative flex flex-wrap items-end justify-between gap-5">
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#DDE4F2] bg-white px-3 py-1.5 text-xs font-semibold text-[#4263EB]"><GitCompareArrows className="h-4 w-4" /> Profile-aware decision board</div>
            <h1 className="mt-4 text-3xl font-semibold tracking-tight text-[#172033] sm:text-4xl">Which hackathon fits your next move?</h1>
            <p className="mt-2 max-w-2xl text-sm leading-7 text-[#65738B]">Compare up to four opportunities against your skills, interests, study details and event requirements. The recommendation explains the evidence behind it.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to="/explore" className="inline-flex items-center gap-2 rounded-xl border border-[#DDE3EF] bg-white px-4 py-2.5 text-sm font-semibold text-[#34415A] transition hover:border-[#AEBBFA]"><ArrowLeft className="h-4 w-4" /> Explore more</Link>
            {records.length > 0 ? <button type="button" onClick={clear} className="inline-flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold text-[#7A8498] transition hover:bg-rose-50 hover:text-rose-700"><Trash2 className="h-4 w-4" /> Clear shortlist</button> : null}
          </div>
        </div>
        <div className="cnx-compare-stepper mt-7">
          <div><span>01</span><strong>Select</strong><small>Shortlist up to four</small></div>
          <div><span>02</span><strong>Match</strong><small>Check profile signals</small></div>
          <div><span>03</span><strong>Decide</strong><small>Review trade-offs</small></div>
        </div>
      </div>

      {state === 'loading' ? <p role="status" className="mt-8 text-sm text-[#65738B]">Building your profile comparison…</p> : null}
      {selectionNotice ? <p role="status" className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">{selectionNotice}</p> : null}
      {state === 'error' ? (
        <div role="alert" className="mt-8 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
          <p>{error}</p>
          <button type="button" onClick={() => setReloadKey(value => value + 1)} className="rounded-lg border border-rose-200 bg-white px-3 py-2 font-semibold text-rose-800 hover:bg-rose-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-500">Try again</button>
        </div>
      ) : null}
      {profileWarning && state === 'ready' ? (
        <div role="status" className="mt-6 flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          <p className="max-w-3xl leading-6">{profileWarning}</p>
          <button type="button" onClick={() => setReloadKey(value => value + 1)} className="shrink-0 rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500">Retry</button>
        </div>
      ) : null}
      {state === 'empty' ? (
        <div className="cnx-compare-empty mt-8 rounded-3xl border border-dashed border-[#CCD5EA] bg-white px-6 py-14 text-center">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-[#EEF2FF] text-[#4263EB]"><GitCompareArrows className="h-7 w-7" /></div>
          <h2 className="mt-5 text-xl font-semibold text-[#172033]">Your decision board is empty</h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-[#65738B]">Choose one to four published events in Explore. Compare their key facts and, when your profile is available, see how their requirements fit your skills and interests.</p>
          <p className="mx-auto mt-3 max-w-md text-xs leading-5 text-[#8793A7]">Your shortlist is saved in this browser only. It does not currently sync between devices.</p>
          <Link to="/explore" className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[#4263EB] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#3556D8]">Build your shortlist <ArrowRight className="h-4 w-4" /></Link>
        </div>
      ) : null}

      {state === 'ready' ? (
        <>
          <div className="mt-7 grid gap-4 md:grid-cols-3">
            <article className="cnx-compare-stat"><p>On your shortlist</p><strong>{records.length}<small> / 4</small></strong><span>Opportunities compared</span></article>
            <article className="cnx-compare-stat"><p>{recommendationTier === 'provisional' ? 'Top provisional fit' : 'Best profile compatibility'}</p><strong>{recommended?.compatibility.score == null ? '—' : recommended.compatibility.score + '%'}</strong><span className="truncate">{recommended?.record.title ?? 'Not enough profile data to recommend an event'}</span></article>
            <article className="cnx-compare-stat"><p>Nearest registration deadline</p><strong className="text-xl">{soonestDeadline ? deadlineLabel(soonestDeadline.record.registration_deadline) : 'See event page'}</strong><span className="truncate">{soonestDeadline?.record.title ?? 'Check organiser pages for updates'}</span></article>
          </div>

          {!profileWarning && (!hasProfile || profile.skills.length === 0 || profile.interests?.length === 0) ? (
            <section className="cnx-compare-profile-hint mt-6" aria-label="Profile completeness">
              <div>
                <p className="font-semibold text-[#24324B]">Your profile is incomplete</p>
                <p className="mt-1 text-sm leading-6 text-[#6F7D92]">Add skills and interests so Compare can assess opportunities more accurately. Add your branch and semester too, so structured eligibility can be checked. Unknown facts are never guessed.</p>
              </div>
              <Link to="/profile" className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-[#3F58C7] shadow-sm">Complete profile <ArrowRight className="h-4 w-4" /></Link>
            </section>
          ) : null}

          {recommended ? (
            <section className={recommendationTier === 'confident' ? 'cnx-recommendation mt-6' : 'cnx-recommendation is-provisional mt-6'}>
              <div className="cnx-recommendation-glow" aria-hidden="true" />
              <div className="relative flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
                <div className="flex items-start gap-3">
                  <span className="cnx-recommendation-icon"><Award className="h-5 w-5" /></span>
                  <div>
                    <p className="text-xs font-bold uppercase tracking-[.15em] text-[#3D56C0]">{recommendationTier === 'confident' ? 'Your best compatible option' : 'Provisional best option — incomplete profile data'}</p>
                    <h2 className="mt-1 text-xl font-semibold text-[#172033]">{recommended.record.title}</h2>
                    <p className="mt-1 max-w-2xl text-sm leading-6 text-[#64738A]">{recommendationTier === 'confident'
                      ? 'Highest profile score among shortlisted events that are not explicitly ineligible, closed or cancelled. Unknown signals count as 0%. Evidence coverage shows how much profile and listing data was available.'
                      : 'This is a provisional comparison because the fit score is below 50% or evidence coverage is below 50%. Add skills, interests and study details before relying on this ranking.'}</p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <div className="cnx-recommendation-score">{recommended.compatibility.score}%<small>fit</small></div>
                  {recommendationTier !== 'confident' ? (
                    <Link to="/profile" className="inline-flex items-center gap-2 rounded-xl bg-[#D99732] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#BB7D20]">Complete profile <ArrowRight className="h-4 w-4" /></Link>
                  ) : null}
                  <Link to={'/hackathons/' + encodeURIComponent(recommended.record.slug ?? recommended.record.id)} className={recommendationTier === 'confident' ? 'inline-flex items-center gap-2 rounded-xl bg-[#283F9C] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#20347F]' : 'inline-flex items-center gap-2 rounded-xl border border-[#D5DDEC] bg-white px-4 py-3 text-sm font-semibold text-[#44536B] transition hover:bg-[#F8FAFF]'}>{recommendationTier === 'confident' ? 'View recommendation' : 'View event details'} <ArrowRight className="h-4 w-4" /></Link>
                </div>
              </div>
            </section>
          ) : (
            <section className="cnx-compare-profile-hint mt-6">
              <div>
                <p className="font-semibold text-[#24324B]">{profileWarning ? 'Personal match is temporarily unavailable' : 'No event can be recommended yet'}</p>
                <p className="mt-1 text-sm leading-6 text-[#6F7D92]">{profileWarning ? 'You can still compare the event facts above. Retry profile loading to restore the personalised compatibility estimate.' : 'Add profile details or review the event rules. The selected events may be closed, cancelled, explicitly ineligible, or missing enough information for a fair comparison.'}</p>
              </div>
              {profileWarning
                ? <button type="button" onClick={() => setReloadKey(value => value + 1)} className="inline-flex items-center gap-2 text-sm font-semibold text-[#3F58C7]">Retry profile <ArrowRight className="h-4 w-4" /></button>
                : <Link to="/profile" className="inline-flex items-center gap-2 text-sm font-semibold text-[#3F58C7]">Review profile <ArrowRight className="h-4 w-4" /></Link>}
            </section>
          )}

          <details className="cnx-compare-method mt-6">
            <summary>How the profile compatibility estimate is calculated</summary>
            <div className="cnx-compare-method-grid">
              <div><strong>45%</strong><span>Skills and self-reported proficiency</span></div>
              <div><strong>25%</strong><span>Profile interests vs event themes</span></div>
              <div><strong>20%</strong><span>Structured branch and study-year eligibility</span></div>
              <div><strong>10%</strong><span>Participation format and location</span></div>
            </div>
            <p>Each signal keeps its original weight: Skills 45%, Interests 25%, Branch/year eligibility 20%, and Format/location 10%. Unknown signals count as 0 points and are not removed from the denominator. Evidence coverage equals the total weight of known signals divided by 100. The fit score is a planning estimate—not a guarantee of eligibility, acceptance or winning. Organiser-written rules still need to be checked.</p>
          </details>

          <section className="mt-8">
            <div className="mb-4"><h2 className="text-xl font-semibold text-[#172033]">Compatibility breakdown</h2><p className="mt-1 text-sm text-[#65738B]">A transparent estimate using self-reported skill levels, not a guarantee of acceptance or winning.</p></div>
            <div className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
              {comparisons.map((item, index) => <CompatibilityCard key={item.record.id} item={item} index={index} best={recommended?.record.id === item.record.id} />)}
            </div>
          </section>

          <section className="mt-8">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-xl font-semibold text-[#172033]">Quick decision matrix</h2><p className="mt-1 text-sm text-[#65738B]">Use the details below to understand the trade-offs before you register.</p></div><label className="inline-flex items-center gap-2 rounded-xl border border-[#DCE4F1] bg-white px-3 py-2 text-xs font-semibold text-[#46546D]"><input type="checkbox" checked={differencesOnly} onChange={event => setDifferencesOnly(event.target.checked)} className="h-4 w-4 accent-[#4263EB]" /> Show differing facts only</label></div>
            <div className="overflow-hidden rounded-3xl border border-[#DCE4F1] bg-white shadow-[0_12px_35px_rgba(30,48,90,0.05)]">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] border-collapse text-left">
                  <thead><tr className="bg-[#F7F8FC]"><th className="sticky left-0 z-10 min-w-40 border-b border-[#E8ECF3] bg-[#F7F8FC] px-4 py-4 text-xs font-semibold uppercase tracking-wide text-[#7B8799]">Compare by</th>
                    {comparisons.map((item,index)=><th key={item.record.id} className="min-w-56 border-b border-l border-[#E8ECF3] px-4 py-4 align-top"><div className="flex items-start justify-between gap-3"><span className="rounded-lg bg-[#EAF0FF] px-2 py-1 text-[10px] font-bold text-[#4263EB]">OPTION 0{index+1}</span><button type="button" onClick={()=>remove(item.record.id)} aria-label={'Remove '+item.record.title} className="rounded-lg p-1.5 text-[#8A94A8] hover:bg-rose-50 hover:text-rose-700"><Trash2 className="h-4 w-4"/></button></div><p className="mt-3 text-sm font-semibold leading-5 text-[#172033]">{item.record.title}</p>{recommended?.record.id===item.record.id?<span className={recommendationTier === 'confident' ? "mt-2 inline-flex items-center gap-1 rounded-full bg-[#E9F8F1] px-2.5 py-1 text-[10px] font-semibold text-[#16744D]" : "mt-2 inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-semibold text-amber-800"}><CheckCircle2 className="h-3 w-3"/>{recommendationTier === 'confident' ? 'Best profile match' : 'Provisional option'}</span>:null}</th>)}
                  </tr></thead>
                  <tbody>{matrixRows.map((row,index)=>{const values=comparisons.map(item=>row.value(item));return <tr key={row.label} className={index%2===0?'bg-white':'bg-[#FAFBFD]'}><th className="sticky left-0 z-[1] border-b border-[#EDF0F5] bg-inherit px-4 py-3 text-xs font-semibold text-[#65738B]">{row.label}</th>{comparisons.map((item,col)=><td key={item.record.id} className={'border-b border-l border-[#EDF0F5] px-4 py-3 text-xs leading-5 '+(recommended?.record.id===item.record.id?'font-semibold text-[#2947B0]':'text-[#344158]')}>{values[col]}</td>)}</tr>})}{matrixRows.length===0?<tr><td colSpan={comparisons.length+1} className="px-4 py-8 text-center text-sm text-[#65738B]">No differing details in the available data.</td></tr>:null}</tbody>
                </table>
              </div>
            </div>
            <p className="mt-3 flex items-start gap-2 text-xs leading-5 text-[#8995A9]"><MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" /> Organiser rules and final selection decisions always apply. Use the official event page to review the full terms before registering.</p>
          </section>
        </>
      ) : null}
    </section>
  )
}

export default ComparePage
