import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Activity, AlertTriangle, CheckCircle2, Clock3, Database, RefreshCw, ShieldCheck, Zap } from 'lucide-react'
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

type EnrichmentAuditResponse = {
  ok: boolean
  candidateCount: number
  counts: {
    processed: number
    succeeded: number
    partial: number
    needsReview: number
    blocked: number
    failed: number
    skipped: number
  }
  results: Array<{ id: string; title?: string; status: string; updatedFields?: string[]; issues?: string[] }>
}

type EnrichmentAuditTotals = EnrichmentAuditResponse['counts']
const emptyAuditTotals: EnrichmentAuditTotals = {
  processed: 0, succeeded: 0, partial: 0, needsReview: 0, blocked: 0, failed: 0, skipped: 0,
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

  const [auditIds, setAuditIds] = useState<string[]>([])
  const [auditOffset, setAuditOffset] = useState(0)
  const [auditPrepared, setAuditPrepared] = useState(false)
  const [auditBusy, setAuditBusy] = useState(false)
  const [auditMessage, setAuditMessage] = useState('')
  const [auditTotals, setAuditTotals] = useState<EnrichmentAuditTotals>(emptyAuditTotals)
  const [auditResults, setAuditResults] = useState<EnrichmentAuditResponse['results']>([])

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

  async function prepareDetailAudit() {
    if (!supabase || auditBusy) return
    setAuditBusy(true)
    setAuditMessage('')
    const { data, error: queryError } = await supabase
      .from('hackathons')
      .select('id')
      .eq('event_origin', 'external')
      .eq('publication_status', 'published')
      .or('is_cancelled.is.null,is_cancelled.eq.false')
      .order('title', { ascending: true })
      .limit(500)
    if (queryError) {
      setAuditMessage('Could not load published listings: ' + queryError.message)
      setAuditBusy(false)
      return
    }
    const ids = (data ?? []).map((row) => row.id)
    setAuditIds(ids)
    setAuditOffset(0)
    setAuditPrepared(true)
    setAuditTotals(emptyAuditTotals)
    setAuditResults([])
    setAuditMessage(ids.length
      ? ids.length + ' published external listing(s) queued. Recheck them in batches of 10.'
      : 'No published external listings are available for a re-audit.')
    setAuditBusy(false)
  }

  async function runNextAuditBatch() {
    if (!supabase || auditBusy || !auditPrepared) return
    const batch = auditIds.slice(auditOffset, auditOffset + 10)
    if (batch.length === 0) {
      setAuditMessage('The prepared listing audit is complete.')
      return
    }
    setAuditBusy(true)
    setAuditMessage('Checking source event pages and separate registration destinations…')
    try {
      const { data, error: invokeError } = await supabase.functions.invoke<EnrichmentAuditResponse>('enrich-events', {
        body: { hackathonIds: batch, limit: batch.length, force: true },
      })
      if (invokeError || !data) {
        setAuditMessage('Audit batch failed: ' + (invokeError?.message ?? 'No response returned.'))
        return
      }
      setAuditTotals((current) => ({
        processed: current.processed + data.counts.processed,
        succeeded: current.succeeded + data.counts.succeeded,
        partial: current.partial + data.counts.partial,
        needsReview: current.needsReview + data.counts.needsReview,
        blocked: current.blocked + data.counts.blocked,
        failed: current.failed + data.counts.failed,
        skipped: current.skipped + data.counts.skipped,
      }))
      setAuditResults((current) => [...current, ...(data.results ?? [])].slice(-30))
      const nextOffset = auditOffset + batch.length
      setAuditOffset(nextOffset)
      setAuditMessage(
        'Checked ' + Math.min(nextOffset, auditIds.length) + ' of ' + auditIds.length +
        '. This batch: ' + data.counts.succeeded + ' complete, ' + data.counts.partial +
        ' partial, ' + data.counts.needsReview + ' needing review, ' + data.counts.failed +
        ' failed. Missing source facts are left blank, not invented.',
      )
      await loadStatus()
    } catch (auditError) {
      setAuditMessage(auditError instanceof Error ? auditError.message : 'The audit batch could not be completed.')
    } finally {
      setAuditBusy(false)
    }
  }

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
    return <section className="mx-auto max-w-5xl px-4 py-16 sm:px-6 lg:px-8"><p role="status" className="text-sm text-[#65738B]">Checking administrator access…</p></section>
  }

  if (access === 'unavailable') {
    return <section className="mx-auto max-w-5xl px-4 py-16 sm:px-6 lg:px-8"><h1 className="text-2xl font-semibold text-[#172033]">Admin dashboard unavailable</h1><p className="mt-2 text-sm text-[#65738B]">Supabase is not configured for this deployment.</p></section>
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
            Run the connected discovery sources and inspect real ingestion results. Scheduled refresh continues independently; this manual action is available only to authorized administrators.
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
          <p className="mt-1 text-xs text-emerald-800">{syncSummary.sourcesAttempted} source(s) attempted · {syncSummary.sourceRunsWithSummary} run summaries received · {syncSummary.failedRuns} failures</p>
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
        </div>
      ) : null}

      <section className="mt-7 rounded-3xl border border-[#E5EAF2] bg-white p-5 shadow-sm shadow-[#172033]/5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="max-w-3xl">
            <div className="flex items-center gap-2 text-[#4263EB]"><ShieldCheck className="h-5 w-5" /><p className="text-xs font-semibold uppercase tracking-[0.14em]">Quality control</p></div>
            <h2 className="mt-2 text-xl font-semibold text-[#172033]">Re-audit published event details</h2>
            <p className="mt-2 text-sm leading-6 text-[#65738B]">Fetch the source event page and verify its separate registration destination again. This bypasses enrichment cooldowns for the selected batch. The audit only fills fields supported by the source; unavailable dates, location or skills remain unspecified.</p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <Button variant="secondary" onClick={() => void prepareDetailAudit()} disabled={auditBusy || syncing}>
              {auditPrepared ? 'Prepare again' : 'Prepare audit'}
            </Button>
            <Button onClick={() => void runNextAuditBatch()} disabled={!auditPrepared || auditBusy || auditOffset >= auditIds.length || auditIds.length === 0}>
              {auditBusy ? 'Auditing…' : 'Recheck next 10'}
            </Button>
          </div>
        </div>
        {auditPrepared ? (
          <>
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-xs text-[#65738B]">
              <span>{Math.min(auditOffset, auditIds.length)} / {auditIds.length} listings checked</span>
              <span>{auditIds.length ? Math.round(Math.min(auditOffset, auditIds.length) / auditIds.length * 100) : 0}% complete</span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#E9EDF5]"><div className="h-full rounded-full bg-[#4263EB] transition-all" style={{ width: (auditIds.length ? Math.min(100, auditOffset / auditIds.length * 100) : 0) + '%' }} /></div>
            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
              {([
                ['Processed', auditTotals.processed],
                ['Complete', auditTotals.succeeded],
                ['Partial', auditTotals.partial],
                ['Review', auditTotals.needsReview],
                ['Blocked', auditTotals.blocked],
                ['Failed', auditTotals.failed],
                ['Skipped', auditTotals.skipped],
              ] as const).map(([label, value]) => <div key={label} className="rounded-xl bg-[#F7F8FC] p-3"><p className="text-xs text-[#65738B]">{label}</p><p className="mt-1 text-lg font-semibold tabular-nums text-[#172033]">{value}</p></div>)}
            </div>
          </>
        ) : null}
        {auditMessage ? <p role="status" aria-live="polite" className="mt-4 rounded-xl bg-[#F4F6FF] px-3 py-2.5 text-sm leading-6 text-[#344A9A]">{auditMessage}</p> : null}
        {auditResults.length ? (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-xs">
              <thead><tr className="border-b border-[#E9EDF4] text-[#65738B]"><th className="py-2 pr-3">Event</th><th className="py-2 pr-3">Result</th><th className="py-2 pr-3">Updated fields</th><th className="py-2">Issues</th></tr></thead>
              <tbody>{auditResults.slice(-10).map((result) => <tr key={result.id} className="border-b border-[#F0F2F6] align-top last:border-0"><td className="max-w-56 py-3 pr-3 font-medium text-[#172033]">{result.title ?? result.id}</td><td className="py-3 pr-3 text-[#46546D]">{result.status}</td><td className="py-3 pr-3 text-[#65738B]">{result.updatedFields?.length ? result.updatedFields.join(', ') : 'No source-confirmed changes'}</td><td className="py-3 text-[#65738B]">{result.issues?.length ? result.issues.join(', ') : 'None reported'}</td></tr>)}</tbody>
            </table>
          </div>
        ) : null}
        {auditPrepared && auditOffset >= auditIds.length && auditIds.length > 0 ? <p className="mt-3 text-sm font-semibold text-emerald-700">All prepared listings have been re-audited.</p> : null}
      </section>

      <div className="mt-7 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric icon={<Database className="h-5 w-5" />} label="Enabled sources" value={sources.filter((source) => source.is_enabled).length} />
        <Metric icon={<Activity className="h-5 w-5" />} label="Latest discovered" value={totals.discovered} />
        <Metric icon={<Zap className="h-5 w-5" />} label="Latest updates" value={totals.updated} />
        <Metric icon={<Clock3 className="h-5 w-5" />} label="Last successful run" value={formatDate(lastSuccessfulRun?.finished_at)} />
      </div>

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

function Metric({ icon, label, value }: { icon: ReactNode; label: string; value: string | number }) {
  return (
    <article className="rounded-2xl border border-[#E5EAF2] bg-white p-4 shadow-sm shadow-[#172033]/5">
      <div className="flex items-center gap-2 text-[#4263EB]">{icon}<span className="text-xs font-semibold text-[#65738B]">{label}</span></div>
      <p className="mt-3 break-words text-2xl font-semibold tracking-tight text-[#172033]">{value}</p>
    </article>
  )
}

export default AdminDashboardPage
