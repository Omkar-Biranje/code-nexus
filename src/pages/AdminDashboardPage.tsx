import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Activity, AlertTriangle, CheckCircle2, Clock3, Database, RefreshCw, ShieldCheck, Zap, Building2, XCircle, ExternalLink } from 'lucide-react'
import Button from '../components/ui/Button'
import { getSupabaseClient } from '../lib/supabase'
import type { Database as DatabaseSchema } from '../types/database'

type AccessState = 'checking' | 'authorized' | 'signed_out' | 'forbidden' | 'unavailable'
type Source = Pick<DatabaseSchema['public']['Tables']['ingestion_sources']['Row'], 'id' | 'name' | 'source_type' | 'base_url' | 'is_enabled'>
type Run = Pick<DatabaseSchema['public']['Tables']['ingestion_runs']['Row'], 'id' | 'source_id' | 'status' | 'started_at' | 'finished_at' | 'records_discovered' | 'records_created' | 'records_updated' | 'records_skipped' | 'error_message' | 'created_at'>

type RefreshSummary = {
  ok: boolean
  sourcesAttempted: number
  sourceRunsWithSummary: number
  runsWithoutSummary: number
  sourcesSkipped: number
  sourcesAlreadyRunning: number
  sourceResults: Array<{
    sourceId: string
    sourceName: string
    status: 'succeeded' | 'failed' | 'already_running'
    reason?: string
    discovered: number
    created: number
    updated: number
    review: number
    failed: number
  }>
  failedRuns: number
  counts: {
    discovered: number
    created: number
    updated: number
    published: number
    review: number
    duplicate: number
    skipped: number
    failed: number
  }
}

function formatDate(value: string | null | undefined): string {
  if (!value) return 'Not yet recorded'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Unknown' : date.toLocaleString()
}

function statusClass(status: string | null | undefined): string {
  if (status === 'succeeded') return 'bg-emerald-50 text-emerald-700'
  if (status === 'failed') return 'bg-rose-50 text-rose-700'
  if (status === 'running') return 'bg-amber-50 text-amber-700'
  return 'bg-slate-100 text-slate-600'
}

function AdminDashboardPage() {
  const supabase = getSupabaseClient()
  const [access, setAccess] = useState<AccessState>('checking')
  const [sources, setSources] = useState<Source[]>([])
  const [runs, setRuns] = useState<Run[]>([])
  const [loading, setLoading] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [error, setError] = useState('')
  const [syncSummary, setSyncSummary] = useState<RefreshSummary | null>(null)

  const loadStatus = useCallback(async () => {
    if (!supabase) return
    setLoading(true)
    const [sourceResult, runResult] = await Promise.all([
      supabase
        .from('ingestion_sources')
        .select('id,name,source_type,base_url,is_enabled')
        .order('name', { ascending: true }),
      supabase
        .from('ingestion_runs')
        .select('id,source_id,status,started_at,finished_at,records_discovered,records_created,records_updated,records_skipped,error_message,created_at')
        .order('created_at', { ascending: false })
        .limit(30),
    ])

    if (sourceResult.error || runResult.error) {
      setError(sourceResult.error?.message ?? runResult.error?.message ?? 'Could not load ingestion status.')
    } else {
      setSources(sourceResult.data ?? [])
      setRuns(runResult.data ?? [])
    }
    setLoading(false)
  }, [supabase])

  useEffect(() => {
    let active = true
    const authorize = async () => {
      if (!supabase) {
        if (active) setAccess('unavailable')
        return
      }

      const { data: userData, error: authError } = await supabase.auth.getUser()
      if (!active) return
      if (authError || !userData.user) {
        setAccess('signed_out')
        return
      }

      const { data: isAdmin, error: adminError } = await supabase.rpc('is_admin', { uid: userData.user.id })
      if (!active) return
      if (adminError) {
        setError(adminError.message)
        setAccess('forbidden')
        return
      }
      if (isAdmin !== true) {
        setAccess('forbidden')
        return
      }

      setAccess('authorized')
      await loadStatus()
    }

    void authorize()
    return () => {
      active = false
    }
  }, [supabase, loadStatus])

  const latestRunsBySource = useMemo(() => {
    const latest = new Map<string, Run>()
    for (const run of runs) {
      if (!latest.has(run.source_id)) latest.set(run.source_id, run)
    }
    return [...latest.values()]
  }, [runs])

  const totals = useMemo(() => latestRunsBySource.reduce(
    (sum, run) => ({
      discovered: sum.discovered + run.records_discovered,
      created: sum.created + run.records_created,
      updated: sum.updated + run.records_updated,
      skipped: sum.skipped + run.records_skipped,
    }),
    { discovered: 0, created: 0, updated: 0, skipped: 0 },
  ), [latestRunsBySource])

  const lastSuccessfulRun = runs.find((run) => run.status === 'succeeded')

  async function syncSources() {
    if (!supabase || syncing) return
    setSyncing(true)
    setError('')
    setSyncSummary(null)

    try {
      const { data, error: invokeError } = await supabase.functions.invoke<RefreshSummary>('refresh-events', {
        body: {},
      })

      if (invokeError) {
        let detail = invokeError.message
        const context = 'context' in invokeError ? invokeError.context : undefined
        if (context instanceof Response) {
          try {
            const payload = await context.clone().json() as { error?: string }
            if (payload.error) detail = payload.error
          } catch {
            // Keep the SDK error when the response body is not JSON.
          }
        }
        setError(`Source sync failed: ${detail}`)
        await loadStatus()
        return
      }

      if (!data) {
        setError('The refresh function returned an empty response. Check the latest source run details below.')
        await loadStatus()
        return
      }

      setSyncSummary(data)
      if (!data.ok || data.failedRuns > 0) {
        setError(`${data.failedRuns} source run(s) failed or did not return a summary. Review the source status below.`)
      }
      await loadStatus()
    } catch (syncError) {
      setError(syncError instanceof Error ? syncError.message : 'An unexpected source-sync error occurred.')
      await loadStatus()
    } finally {
      setSyncing(false)
    }
  }

  if (access === 'checking') {
    return <section className="cnx-page-shell mx-auto max-w-5xl px-4 py-16 sm:px-6 lg:px-8"><p role="status" className="text-sm text-[#65738B]">Checking administrator access…</p></section>
  }

  if (access === 'unavailable') {
    return <section className="mx-auto max-w-5xl px-4 py-16 sm:px-6 lg:px-8"><h1 className="text-2xl font-semibold text-[#172033]">Admin dashboard unavailable</h1><p className="mt-2 text-sm text-[#65738B]">This workspace is temporarily unavailable. Please try again later.</p></section>
  }

  if (access === 'signed_out') {
    return <section className="mx-auto max-w-5xl px-4 py-16 sm:px-6 lg:px-8"><h1 className="text-2xl font-semibold text-[#172033]">Sign in required</h1><p className="mt-2 text-sm text-[#65738B]">Sign in with an authorized Code Nexus administrator account.</p></section>
  }

  if (access === 'forbidden') {
    return (
      <section className="mx-auto max-w-3xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="rounded-3xl border border-amber-200 bg-amber-50 p-7">
          <ShieldCheck className="h-8 w-8 text-amber-700" aria-hidden="true" />
          <h1 className="mt-4 text-2xl font-semibold text-[#172033]">Administrator access required</h1>
          <p className="mt-2 text-sm leading-6 text-[#65738B]">
            This account is not registered in the protected admin user list. Source syncing and ingestion records remain restricted to authorized administrators.
          </p>
          {error ? <p role="alert" className="mt-4 text-sm text-rose-700">{error}</p> : null}
        </div>
      </section>
    )
  }

  return (
    <section className="mx-auto w-full max-w-7xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
      <div className="cnx-hero-panel flex flex-col gap-5 p-6 sm:p-8 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-3xl">
          <p className="text-sm font-semibold tracking-wide text-[#4263EB]">Protected operations</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#172033] sm:text-4xl">Discovery Operations</h1>
          <p className="mt-3 text-sm leading-7 text-[#65738B]">
            Discovery runs automatically on a schedule. This protected page monitors source health and offers an optional immediate sync; the platform does not depend on manual review to keep verified listings current.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Button variant="secondary" onClick={() => { setError(''); void loadStatus() }} disabled={loading || syncing}>
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh status
          </Button>
          <Button onClick={() => void syncSources()} disabled={syncing || loading}>
            <Zap className={`h-4 w-4 ${syncing ? 'animate-pulse' : ''}`} aria-hidden="true" />
            {syncing ? 'Syncing sources…' : 'Sync sources now'}
          </Button>
        </div>
      </div>

      {error ? <div role="alert" className="mt-6 flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"><AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" /><p>{error}</p></div> : null}

      {syncSummary ? (
        <div className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-emerald-800"><CheckCircle2 className="h-5 w-5" aria-hidden="true" /> Source sync completed {syncSummary.ok ? 'successfully' : 'with issues'}</div>
          <p className="mt-1 text-xs text-emerald-800">{syncSummary.sourcesAttempted} source(s) attempted · {syncSummary.sourceRunsWithSummary} run summaries received · {syncSummary.sourcesAlreadyRunning} already syncing · {syncSummary.failedRuns} failures</p>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
            {[
              ['Discovered', syncSummary.counts.discovered],
              ['Created', syncSummary.counts.created],
              ['Updated', syncSummary.counts.updated],
              ['Published', syncSummary.counts.published],
              ['Sent to review', syncSummary.counts.review],
              ['Duplicates', syncSummary.counts.duplicate],
              ['Failed', syncSummary.counts.failed],
            ].map(([label, value]) => <div key={label} className="rounded-xl bg-white/80 p-3"><p className="text-xs text-[#65738B]">{label}</p><p className="mt-1 text-xl font-semibold tabular-nums text-[#172033]">{value}</p></div>)}
          </div>
          {syncSummary.sourceResults.length ? (
            <div className="mt-4 flex flex-wrap gap-2">
              {syncSummary.sourceResults.map((source) => (
                <span key={source.sourceId} className={`rounded-lg px-3 py-2 text-xs font-semibold ${source.status === 'succeeded' ? 'bg-white text-emerald-700' : source.status === 'already_running' ? 'bg-amber-100 text-amber-800' : 'bg-rose-100 text-rose-800'}`}>
                  {source.sourceName}: {source.status === 'already_running' ? 'already syncing' : source.status}
                  {source.status === 'failed' && source.reason ? ' · ' + source.reason : ''}
                </span>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      <section className="mt-7 rounded-3xl border border-[#E5EAF2] bg-white p-5 shadow-sm shadow-[#172033]/5 sm:p-6">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EEF2FF] text-[#4263EB]"><ShieldCheck className="h-5 w-5" /></div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#4263EB]">Automatic quality control</p>
            <h2 className="mt-1 text-xl font-semibold text-[#172033]">Event details are rechecked automatically</h2>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-[#65738B]">The scheduled enrichment worker checks up to 20 incomplete public listings every five minutes. It verifies the event page and registration destination separately, retries unresolved source fields daily, and archives closed registrations through the scheduled expiry job. No manual audit or approval is needed for records that meet the automated verification rules.</p>
            <p className="mt-3 text-xs leading-5 text-[#8995A9]">A source may not publish an event date, venue, skills or prize details. Those fields stay marked as unavailable rather than being guessed. Listings that fail identity or registration checks remain out of public discovery.</p>
          </div>
        </div>
      </section>

      <div className="mt-7 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric icon={<Database className="h-5 w-5" />} label="Enabled sources" value={sources.filter((source) => source.is_enabled).length} />
        <Metric icon={<Activity className="h-5 w-5" />} label="Latest discovered" value={totals.discovered} />
        <Metric icon={<Zap className="h-5 w-5" />} label="Latest updates" value={totals.updated} />
        <Metric icon={<Clock3 className="h-5 w-5" />} label="Last successful run" value={formatDate(lastSuccessfulRun?.finished_at)} />
      </div>

      <OrganizerVerificationQueue />

      <div className="mt-8 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section className="rounded-3xl border border-[#E5EAF2] bg-white p-5 shadow-sm shadow-[#172033]/5">
          <h2 className="text-base font-semibold text-[#172033]">Connected sources</h2>
          <p className="mt-1 text-sm text-[#65738B]">Source configuration and latest result, read directly from protected database tables.</p>
          <div className="mt-4 space-y-3">
            {sources.map((source) => {
              const latest = latestRunsBySource.find((run) => run.source_id === source.id)
              return (
                <article key={source.id} className="rounded-2xl border border-[#E9EDF4] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-semibold text-[#172033]">{source.name}</h3>
                    <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${source.is_enabled ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>{source.is_enabled ? 'Enabled' : 'Disabled'}</span>
                  </div>
                  <p className="mt-1 text-xs text-[#8995A9]">{source.source_type} · {source.base_url ?? 'No source URL'}</p>
                  <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                    <span className={`rounded-full px-2.5 py-1 font-semibold ${statusClass(latest?.status)}`}>{latest?.status ?? 'No run yet'}</span>
                    <span className="text-[#8995A9]">{formatDate(latest?.finished_at ?? latest?.started_at)}</span>
                  </div>
                  {latest?.error_message ? <p role="alert" className="mt-3 rounded-lg bg-rose-50 p-2 text-xs leading-5 text-rose-700">{latest.error_message}</p> : null}
                </article>
              )
            })}
            {!sources.length && !loading ? <p className="text-sm text-[#65738B]">No source configurations are available.</p> : null}
          </div>
        </section>

        <section className="rounded-3xl border border-[#E5EAF2] bg-white p-5 shadow-sm shadow-[#172033]/5">
          <h2 className="text-base font-semibold text-[#172033]">Recent ingestion runs</h2>
          <p className="mt-1 text-sm text-[#65738B]">Latest run history with source-level counts and failure details.</p>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[620px] text-left text-xs">
              <thead><tr className="border-b border-[#E9EDF4] text-[#65738B]"><th className="py-3 pr-3 font-semibold">Source</th><th className="py-3 pr-3 font-semibold">Status</th><th className="py-3 pr-3 font-semibold">Found</th><th className="py-3 pr-3 font-semibold">Created</th><th className="py-3 pr-3 font-semibold">Updated</th><th className="py-3 font-semibold">Started</th></tr></thead>
              <tbody>
                {runs.map((run) => {
                  const source = sources.find((item) => item.id === run.source_id)
                  return <tr key={run.id} className="border-b border-[#F0F2F6] align-top last:border-0">
                    <td className="py-3 pr-3 font-medium text-[#172033]">{source?.name ?? 'Unknown source'}{run.error_message ? <p className="mt-1 max-w-44 text-rose-700">{run.error_message}</p> : null}</td>
                    <td className="py-3 pr-3"><span className={`rounded-full px-2 py-1 font-semibold ${statusClass(run.status)}`}>{run.status}</span></td>
                    <td className="py-3 pr-3 tabular-nums">{run.records_discovered}</td>
                    <td className="py-3 pr-3 tabular-nums">{run.records_created}</td>
                    <td className="py-3 pr-3 tabular-nums">{run.records_updated}</td>
                    <td className="py-3 text-[#65738B]">{formatDate(run.started_at)}</td>
                  </tr>
                })}
              </tbody>
            </table>
            {!runs.length && !loading ? <p className="py-6 text-sm text-[#65738B]">No ingestion runs recorded yet.</p> : null}
          </div>
        </section>
      </div>

      <p className="mt-6 text-xs leading-5 text-[#8995A9]">
        Manual sync uses the signed-in session and the backend administrator check. The cron secret and service-role key are never sent to the browser.
      </p>
    </section>
  )
}

type OrganizerQueueStatus = 'pending' | 'verified' | 'rejected' | 'suspended'
type OrganizerReviewDecision = 'verified' | 'rejected' | 'suspended'

function OrganizerVerificationQueue() {
  const supabase = getSupabaseClient()
  const [queueStatus, setQueueStatus] = useState<OrganizerQueueStatus>('pending')
  const [profiles, setProfiles] = useState<Array<{
    id: string
    display_name: string
    organizer_type: string
    website_url: string | null
    verification_evidence_url: string | null
    description: string | null
    verification_status: string
    verification_review_note: string | null
    created_at: string
    created_by: string
  }>>([])
  const [reviews, setReviews] = useState<Array<{
    id: string
    organizer_profile_id: string
    reviewer_user_id: string
    previous_status: string
    decision: string
    review_note: string | null
    evidence_url_snapshot: string | null
    reviewed_at: string
  }>>([])
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    if (!supabase) {
      setLoading(false)
      return
    }
    setLoading(true)
    setError('')
    const [profileResult, reviewResult] = await Promise.all([
      supabase.from('organizer_profiles')
        .select('id,display_name,organizer_type,website_url,verification_evidence_url,description,verification_status,verification_review_note,created_at,created_by')
        .eq('verification_status', queueStatus)
        .order('created_at', { ascending: true }),
      supabase.from('organizer_verification_reviews')
        .select('id,organizer_profile_id,reviewer_user_id,previous_status,decision,review_note,evidence_url_snapshot,reviewed_at')
        .order('reviewed_at', { ascending: false })
        .limit(12),
    ])
    if (profileResult.error) setError(profileResult.error.message)
    else setProfiles(profileResult.data ?? [])
    if (reviewResult.error) setError((current) => current || reviewResult.error.message)
    else setReviews(reviewResult.data ?? [])
    setLoading(false)
  }, [supabase, queueStatus])

  useEffect(() => {
    let active = true
    void Promise.resolve().then(() => { if (active) return load() })
    return () => { active = false }
  }, [load])

  async function review(profile: (typeof profiles)[number], decision: OrganizerReviewDecision) {
    if (!supabase) return
    const note = reviewNotes[profile.id]?.trim() || null
    if ((decision === 'rejected' || decision === 'suspended') && !note) {
      setError('Add a reason before rejecting or suspending an organiser.')
      return
    }
    if (decision === 'verified' && !profile.verification_evidence_url) {
      setError('This application has no verification evidence link. Ask the applicant to resubmit with public HTTPS evidence before verifying.')
      return
    }

    setBusy(profile.id)
    setError('')
    setNotice('')
    const { error: reviewError } = await supabase.rpc('review_organizer_profile', {
      p_organizer_profile_id: profile.id,
      p_decision: decision,
      p_note: note ?? undefined,
    })
    if (reviewError) {
      setError(reviewError.message)
    } else {
      setNotice(`${profile.display_name} marked ${decision}. The decision has been recorded in the organiser review history.`)
      setReviewNotes((current) => ({ ...current, [profile.id]: '' }))
      await load()
    }
    setBusy('')
  }

  return (
    <section className="mt-8 rounded-3xl border border-[#E5EAF2] bg-white p-5 shadow-sm shadow-[#172033]/5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EEF2FF] text-[#4263EB]"><Building2 className="h-5 w-5" /></div>
          <div><h2 className="text-base font-semibold text-[#172033]">Organiser verification</h2><p className="mt-1 text-sm text-[#65738B]">Review public identity evidence before enabling hosted-event publication. Every decision is audited.</p></div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs font-semibold text-[#65738B]" htmlFor="organizer-review-status">Applications</label>
          <select id="organizer-review-status" value={queueStatus} onChange={(event) => setQueueStatus(event.target.value as OrganizerQueueStatus)} className="rounded-xl border border-[#DCE3EF] bg-white px-3 py-2 text-sm text-[#172033]">
            <option value="pending">Pending review</option>
            <option value="verified">Verified</option>
            <option value="rejected">Rejected</option>
            <option value="suspended">Suspended</option>
          </select>
          <Button variant="secondary" onClick={() => void load()} disabled={loading || Boolean(busy)}><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />Refresh</Button>
        </div>
      </div>
      {error ? <p role="alert" className="mt-4 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p> : null}
      {notice ? <p role="status" className="mt-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p> : null}
      {loading ? <p className="mt-5 text-sm text-[#65738B]">Loading organiser applications…</p> : profiles.length === 0 ? <p className="mt-5 rounded-xl bg-[#F7F9FC] p-4 text-sm text-[#65738B]">No {queueStatus} organiser applications.</p> : (
        <div className="mt-5 grid gap-3 lg:grid-cols-2">
          {profiles.map((profile) => (
            <article key={profile.id} className="rounded-2xl border border-[#E5EAF2] p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div><h3 className="font-semibold text-[#172033]">{profile.display_name}</h3><p className="mt-1 text-xs capitalize text-[#8995A9]">{profile.organizer_type.replaceAll('_',' ')} · Applied {formatDate(profile.created_at)}</p></div>
                <span className={`rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${profile.verification_status === 'verified' ? 'bg-emerald-50 text-emerald-700' : profile.verification_status === 'pending' ? 'bg-amber-50 text-amber-800' : 'bg-rose-50 text-rose-700'}`}>{profile.verification_status}</span>
              </div>
              {profile.description ? <p className="mt-3 text-sm leading-6 text-[#65738B]">{profile.description}</p> : <p className="mt-3 text-xs text-[#8995A9]">No organisation description supplied.</p>}
              <div className="mt-3 flex flex-col gap-2">
                {profile.website_url ? <a href={profile.website_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm font-semibold text-[#4263EB]">Official website <ExternalLink className="h-3.5 w-3.5" /></a> : <p className="text-xs text-[#8995A9]">No official website supplied.</p>}
                {profile.verification_evidence_url ? <a href={profile.verification_evidence_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm font-semibold text-[#16866B]">Open verification evidence <ExternalLink className="h-3.5 w-3.5" /></a> : <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">No verification evidence link. Do not approve this application.</p>}
              </div>
              {profile.verification_review_note ? <p className="mt-3 rounded-lg bg-[#F7F9FC] p-3 text-sm leading-5 text-[#65738B]"><strong className="text-[#172033]">Latest review note:</strong> {profile.verification_review_note}</p> : null}
              <p className="mt-3 break-all text-[11px] text-[#8995A9]">Applicant account: {profile.created_by}</p>

              {(queueStatus === 'pending' || queueStatus === 'verified' || queueStatus === 'suspended') ? (
                <div className="mt-4 space-y-3 border-t border-[#EEF1F6] pt-4">
                  <label className="block text-xs font-semibold text-[#65738B]" htmlFor={`organizer-review-note-${profile.id}`}>
                    Review note {queueStatus === 'pending' ? '(required if rejecting)' : '(required if suspending)'}
                    <textarea id={`organizer-review-note-${profile.id}`} value={reviewNotes[profile.id] ?? ''} onChange={(event) => setReviewNotes((current) => ({ ...current, [profile.id]: event.target.value }))} rows={2} maxLength={1200} className="mt-2 w-full rounded-xl border border-[#DCE3EF] bg-white px-3 py-2 text-sm font-normal text-[#172033] outline-none focus:border-[#4263EB] focus:ring-4 focus:ring-[#4263EB]/10" placeholder="Record what you checked or why the application needs changes." />
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {queueStatus === 'pending' ? <>
                      <Button onClick={() => void review(profile, 'verified')} disabled={Boolean(busy) || !profile.verification_evidence_url}><CheckCircle2 className="h-4 w-4" />{busy === profile.id ? 'Saving…' : 'Verify organiser'}</Button>
                      <Button variant="secondary" onClick={() => void review(profile, 'rejected')} disabled={Boolean(busy) || !(reviewNotes[profile.id] ?? '').trim()}><XCircle className="h-4 w-4" />Request changes / Reject</Button>
                    </> : queueStatus === 'verified' ? (
                      <Button variant="secondary" onClick={() => void review(profile, 'suspended')} disabled={Boolean(busy) || !(reviewNotes[profile.id] ?? '').trim()}><ShieldCheck className="h-4 w-4" />Suspend organiser</Button>
                    ) : (
                      <Button onClick={() => void review(profile, 'verified')} disabled={Boolean(busy) || !profile.verification_evidence_url}><CheckCircle2 className="h-4 w-4" />Restore verification</Button>
                    )}
                  </div>
                </div>
              ) : <p className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900">The applicant must update the evidence and resubmit this rejected application. The previous decision remains in the audit history.</p>}
            </article>
          ))}
        </div>
      )}

      <section className="mt-6 border-t border-[#EEF1F6] pt-5">
        <h3 className="text-sm font-semibold text-[#172033]">Recent verification decisions</h3>
        {reviews.length === 0 ? <p className="mt-2 text-xs text-[#8995A9]">No organiser decisions have been recorded yet.</p> : <div className="mt-3 divide-y divide-[#EEF1F6]">{reviews.map((item) => <div key={item.id} className="flex flex-wrap items-start justify-between gap-2 py-3 text-xs"><div><p className="font-semibold capitalize text-[#34445E]">{item.previous_status} → {item.decision}</p>{item.review_note ? <p className="mt-1 max-w-xl text-[#65738B]">{item.review_note}</p> : null}<p className="mt-1 break-all text-[#8995A9]">Profile {item.organizer_profile_id} · Reviewer {item.reviewer_user_id}</p></div><time className="text-[#8995A9]" dateTime={item.reviewed_at}>{formatDate(item.reviewed_at)}</time></div>)}</div>}
      </section>

      <p className="mt-4 text-xs leading-5 text-[#8995A9]">Verification confirms the organisation identity only. Each event still has its own completeness and event-facts checks. Approval, rejection and suspension are stored in a protected review history.</p>
    </section>
  )
}

function Metric({ icon, label, value }: { icon: ReactNode; label: string; value: string | number }) {
  return (
    <article className="rounded-2xl border border-[#E5EAF2] bg-white p-4 shadow-sm shadow-[#172033]/5">
      <div className="flex items-center gap-2 text-[#4263EB]">{icon}<span className="text-xs font-semibold text-[#65738B]">{label}</span></div>
      <p className="mt-3 break-words text-2xl font-semibold tracking-tight text-[#172033]">{value}</p>
    </article>
  )
}

export default AdminDashboardPage
