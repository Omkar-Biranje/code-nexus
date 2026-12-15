import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Filter, RefreshCw, Search, Zap } from 'lucide-react'
import HackathonListCard from '../components/hackathons/HackathonListCard'
import {
  HackathonConfigState,
  HackathonEmptyState,
  HackathonErrorState,
  HackathonLoadingState,
} from '../components/hackathons/HackathonStates'
import Button from '../components/ui/Button'
import type { HackathonFilters, HackathonRecord } from '../types/hackathon'
import { fetchPublishedHackathons, getDefaultHackathonFilters } from '../lib/hackathons'
import { getSupabaseClient } from '../lib/supabase'
import { RequestTimeoutError, withRequestTimeout } from '../lib/requestTimeout'

type LoadState = 'loading' | 'ready' | 'empty' | 'error' | 'not_configured'

const PAGE_SIZE = 9

type SourceSyncSummary = {
  ok: boolean
  sourcesAttempted: number
  failedRuns: number
  sourcesSkipped: number
  sourcesAlreadyRunning: number
  sourceResults: Array<{ sourceName: string; status: 'succeeded' | 'failed' | 'already_running'; reason?: string }>
  counts: { discovered: number; created: number; updated: number; published: number; review: number; duplicate: number; skipped: number; failed: number }
}

function ExplorePage() {
  const [draftFilters, setDraftFilters] = useState<HackathonFilters>(() => ({
    ...getDefaultHackathonFilters(),
    pageSize: PAGE_SIZE,
  }))
  const [appliedFilters, setAppliedFilters] = useState<HackathonFilters>(() => ({
    ...getDefaultHackathonFilters(),
    pageSize: PAGE_SIZE,
  }))
  const [state, setState] = useState<LoadState>('loading')
  const [records, setRecords] = useState<HackathonRecord[]>([])
  const [total, setTotal] = useState(0)
  const [error, setError] = useState<string | undefined>()
  const [reloadKey, setReloadKey] = useState(0)
  const [lastRefreshedAt, setLastRefreshedAt] = useState<Date | null>(null)
  const [isAdmin, setIsAdmin] = useState(false)
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [refreshNotice, setRefreshNotice] = useState('')
  const [liveStatus, setLiveStatus] = useState<'connecting' | 'connected' | 'polling' | 'offline'>(() =>
    getSupabaseClient() ? 'connecting' : 'offline',
  )
  const filterDebounceRef = useRef<number | null>(null)
  const appliedFiltersRef = useRef(appliedFilters)
  const requestSequenceRef = useRef(0)
  const recordsRef = useRef(records)
  const loadStateRef = useRef<LoadState>('loading')
  const activeRequestRef = useRef<AbortController | null>(null)

  const updateLoadState = useCallback((nextState: LoadState) => {
    loadStateRef.current = nextState
    setState(nextState)
  }, [])

  const updateRecords = useCallback((nextRecords: HackathonRecord[]) => {
    recordsRef.current = nextRecords
    setRecords(nextRecords)
  }, [])

  useEffect(() => { recordsRef.current = records }, [records])

  useEffect(() => {
    const supabase = getSupabaseClient()
    if (!supabase) return
    let active = true
    const checkAdmin = async () => {
      const { data: auth } = await supabase.auth.getUser()
      if (!auth.user) return
      const { data: authorized } = await supabase.rpc('is_admin', { uid: auth.user.id })
      if (active) setIsAdmin(authorized === true)
    }
    void checkAdmin()
    return () => { active = false }
  }, [])

  async function refreshListings() {
    if (syncing) return
    setRefreshNotice('')
    if (!isAdmin) {
      setReloadKey((key) => key + 1)
      setRefreshNotice('Listings reloaded from the database. New source discoveries are handled by the scheduled sync or an administrator in Discovery Operations.')
      return
    }
    const supabase = getSupabaseClient()
    if (!supabase) {
      setRefreshNotice('Database connection is unavailable. Please try again.')
      return
    }
    setSyncing(true)
    try {
      const { data, error: invokeError } = await supabase.functions.invoke<SourceSyncSummary>('refresh-events', { body: {} })
      if (invokeError) {
        let detail = invokeError.message
        const context = 'context' in invokeError ? invokeError.context : undefined
        if (context instanceof Response) {
          try {
            const payload = await context.clone().json() as { error?: string; message?: string }
            detail = payload.error ?? payload.message ?? detail
          } catch {
            // Preserve the SDK error when the response is not JSON.
          }
        }
        setRefreshNotice('The source sync could not complete: ' + detail + '. Your existing listings have been reloaded; the scheduled sync remains active.')
      } else if (!data) {
        setRefreshNotice('The source sync returned no summary. Your existing listings have been reloaded; check Discovery Operations for the latest run.')
      } else {
        const counts = data.counts
        const alreadyRunning = data.sourcesAlreadyRunning
          ? ' ' + data.sourcesAlreadyRunning + ' source(s) were already syncing and were left alone.'
          : ''
        const failures = data.sourceResults
          .filter((source) => source.status === 'failed')
          .map((source) => source.sourceName + ': ' + (source.reason ?? 'source failed'))
        const failureText = failures.length
          ? ' Needs attention — ' + failures.join('; ') + '.'
          : ''
        setRefreshNotice('Source check finished: ' + counts.discovered + ' records checked, ' +
          counts.created + ' new, ' + counts.updated + ' updated, ' + counts.duplicate +
          ' unchanged duplicates, ' + counts.review + ' sent to review, ' + data.failedRuns +
          ' failures.' + alreadyRunning + failureText)
      }
    } catch (syncError) {
      setRefreshNotice(syncError instanceof Error ? syncError.message : 'Source sync could not be completed.')
    } finally {
      setSyncing(false)
      setReloadKey((key) => key + 1)
    }
  }

  const load = useCallback(async (filters: HackathonFilters, quiet = false) => {
    // Realtime/polling must never replace or supersede the first visible request.
    // Also avoid spawning overlapping quiet refreshes during a busy source update.
    if (quiet && (loadStateRef.current === 'loading' || activeRequestRef.current)) return

    activeRequestRef.current?.abort()
    const controller = new AbortController()
    activeRequestRef.current = controller
    const requestId = ++requestSequenceRef.current

    if (!quiet) {
      updateLoadState('loading')
      setError(undefined)
      setRefreshNotice('')
    }

    try {
      const result = await withRequestTimeout(
        signal => fetchPublishedHackathons(filters, { signal }),
        8_000,
        'The event database did not respond within 8 seconds. Please try again.',
        { signal: controller.signal },
      )

      if (requestId !== requestSequenceRef.current) return
      setLastRefreshedAt(new Date())

      if (result.status === 'not_configured') {
        updateRecords([])
        setTotal(0)
        updateLoadState('not_configured')
        return
      }

      if (result.status === 'error') {
        if (quiet && recordsRef.current.length > 0) {
          setRefreshNotice('Could not refresh listings. Your current results are still shown; try Refresh listings again.')
          return
        }
        updateRecords([])
        setTotal(0)
        setError('We could not load hackathons right now. Check your connection and try again.')
        updateLoadState('error')
        return
      }

      if (result.status === 'empty') {
        updateRecords(result.data?.records ?? [])
        setTotal(result.data?.total ?? 0)
        updateLoadState('empty')
        return
      }

      if (result.status === 'ready' && result.data) {
        updateRecords(result.data.records)
        setTotal(result.data.total)
        updateLoadState(result.data.records.length === 0 ? 'empty' : 'ready')
        return
      }

      updateRecords([])
      setTotal(0)
      updateLoadState('empty')
    } catch (caught) {
      if (requestId !== requestSequenceRef.current) return

      const timedOut = caught instanceof RequestTimeoutError
      const message = timedOut
        ? caught.message
        : 'We could not load hackathons right now. Check your connection and try again.'

      if (quiet && recordsRef.current.length > 0) {
        setRefreshNotice(timedOut
          ? 'The latest refresh took too long. Your current results are still shown.'
          : 'Could not refresh listings. Your current results are still shown.')
        return
      }

      updateRecords([])
      setTotal(0)
      setError(message)
      updateLoadState('error')
    } finally {
      if (activeRequestRef.current === controller) activeRequestRef.current = null
    }
  }, [updateLoadState, updateRecords])

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      void load(appliedFilters)
    }, 0)

    return () => window.clearTimeout(timeoutId)
  }, [appliedFilters, load, reloadKey])

  useEffect(() => () => {
    requestSequenceRef.current += 1
    activeRequestRef.current?.abort()
    activeRequestRef.current = null
  }, [])

  useEffect(() => () => {
    if (filterDebounceRef.current !== null) window.clearTimeout(filterDebounceRef.current)
  }, [])

  useEffect(() => {
    appliedFiltersRef.current = appliedFilters
  }, [appliedFilters])

  useEffect(() => {
    const supabase = getSupabaseClient()
    if (!supabase) return

    let active = true
    let refreshTimeout: number | null = null
    const scheduleRefresh = () => {
      if (refreshTimeout !== null) window.clearTimeout(refreshTimeout)
      refreshTimeout = window.setTimeout(() => {
        refreshTimeout = null
        void load(appliedFiltersRef.current, true)
      }, 800)
    }

    const channel = supabase
      .channel('explore-hackathons-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'hackathons' }, scheduleRefresh)
      .subscribe((status) => {
        if (!active) return
        if (status === 'SUBSCRIBED') setLiveStatus('connected')
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          setLiveStatus('polling')
        }
      })

    // A 60-second database check remains active as a fallback if Realtime disconnects.
    // The load function skips background reads while the first request is still pending.
    const pollingId = window.setInterval(() => {
      void load(appliedFiltersRef.current, true)
    }, 60_000)

    return () => {
      active = false
      if (refreshTimeout !== null) window.clearTimeout(refreshTimeout)
      window.clearInterval(pollingId)
      void supabase.removeChannel(channel)
    }
  }, [load])

  const totalPages = Math.max(1, Math.ceil(total / appliedFilters.pageSize))
  const canPrev = appliedFilters.page > 1
  const canNext = appliedFilters.page < totalPages

  const activeFilterCount = useMemo(() => {
    let count = 0
    if (appliedFilters.search.trim()) count += 1
    if (appliedFilters.skills.trim()) count += 1
    if (appliedFilters.technologies.trim()) count += 1
    if (appliedFilters.themes.trim()) count += 1
    if (appliedFilters.difficulty.trim()) count += 1
    if (appliedFilters.mode) count += 1
    if (appliedFilters.location.trim()) count += 1
    if (appliedFilters.country.trim()) count += 1
    if (appliedFilters.teamSize) count += 1
    if (appliedFilters.entryFee !== 'all') count += 1
    if (appliedFilters.prize !== 'all') count += 1
    if (appliedFilters.registrationDeadline !== 'all') count += 1
    if (appliedFilters.eligibility.trim()) count += 1
    if (appliedFilters.verificationStatus !== 'all') count += 1
    if (appliedFilters.registrationLinkStatus !== 'all') count += 1
    return count
  }, [appliedFilters])

  function updateDraft<K extends keyof HackathonFilters>(key: K, value: HackathonFilters[K]) {
    const nextDraft = { ...draftFilters, [key]: value }
    setDraftFilters(nextDraft)
    if (filterDebounceRef.current !== null) window.clearTimeout(filterDebounceRef.current)
    filterDebounceRef.current = window.setTimeout(() => {
      setAppliedFilters({ ...nextDraft, page: 1 })
      filterDebounceRef.current = null
    }, 350)
  }

  function applyFilters() {
    if (filterDebounceRef.current !== null) window.clearTimeout(filterDebounceRef.current)
    filterDebounceRef.current = null
    setAppliedFilters({ ...draftFilters, page: 1 })
    setMobileFiltersOpen(false)
  }

  function resetFilters() {
    if (filterDebounceRef.current !== null) window.clearTimeout(filterDebounceRef.current)
    filterDebounceRef.current = null
    const defaults = { ...getDefaultHackathonFilters(), pageSize: PAGE_SIZE }
    setDraftFilters(defaults)
    setAppliedFilters(defaults)
  }

  function setPage(page: number) {
    setAppliedFilters((prev) => ({ ...prev, page }))
  }

  function setSort(sort: HackathonFilters['sort']) {
    if (filterDebounceRef.current !== null) window.clearTimeout(filterDebounceRef.current)
    filterDebounceRef.current = null
    const nextDraft = { ...draftFilters, sort }
    setDraftFilters(nextDraft)
    setAppliedFilters({ ...nextDraft, page: 1 })
  }

  return (
    <section className="cnx-page-shell mx-auto w-full max-w-7xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
      <div className="cnx-hero-panel flex flex-col gap-4 p-6 sm:p-8 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-3xl">
          <p className="text-sm font-semibold tracking-wide text-[#4263EB]">Database-driven discovery</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#172033] sm:text-4xl">Explore Hackathons</h1>
          <p className="mt-3 text-base leading-7 text-[#65738B]">
            Find opportunities with checked event pages and registration destinations. A closed registration is removed even when the event itself takes place later. Details that organisers have not published remain unavailable rather than guessed.
          </p>
          <p className="mt-2 text-xs text-[#8995A9]" aria-live="polite">
            {lastRefreshedAt ? `Latest database check: ${lastRefreshedAt.toLocaleTimeString()}` : 'Loading the latest database records…'}
          </p>
          <p className="mt-1 text-xs text-[#8995A9]" aria-live="polite">
            {liveStatus === 'connected'
              ? 'Live updates connected · automatic 60-second safety refresh active.'
              : liveStatus === 'polling'
                ? 'Live connection unavailable · automatically checking the database every 60 seconds.'
                : liveStatus === 'offline'
                  ? 'Live updates unavailable because Supabase is not configured.'
                  : 'Connecting to live updates · automatic 60-second safety refresh active.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="secondary" onClick={() => void refreshListings()} disabled={state === 'loading' || syncing}>
            {isAdmin ? <Zap className={syncing ? 'h-4 w-4 animate-pulse' : 'h-4 w-4'} aria-hidden="true" /> : <RefreshCw className={state === 'loading' ? 'h-4 w-4 animate-spin' : 'h-4 w-4'} aria-hidden="true" />}
            {syncing ? 'Syncing sources…' : isAdmin ? 'Sync & refresh' : 'Refresh listings'}
          </Button>
          <div className="max-w-60">
            <p className="text-xs leading-5 text-[#8995A9]">{isAdmin ? 'Checks the connected sources, then reloads the verified public feed.' : 'Reloads the current database feed. Source discovery runs on schedule.'}</p>
            {refreshNotice ? <p role="status" aria-live="polite" className="mt-2 max-w-72 text-xs leading-5 text-[#4263EB]">{refreshNotice}</p> : null}
          </div>
          <label htmlFor="sort" className="text-sm font-medium text-[#172033]">
            Sort
          </label>
          <select
            id="sort"
            value={appliedFilters.sort}
            onChange={(e) => setSort(e.target.value as HackathonFilters['sort'])}
            className="rounded-xl border border-[#D7DEEA] bg-white px-3 py-2 text-sm text-[#172033] shadow-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4263EB]"
          >
            <option value="registration_deadline_asc">Registration deadline (soonest)</option>
            <option value="registration_deadline_desc">Registration deadline (latest)</option>
            <option value="event_start_asc">Event start (soonest)</option>
            <option value="last_checked_desc">Recently checked</option>
            <option value="title_asc">Title (A–Z)</option>
          </select>
        </div>
      </div>

      <div className="mt-6 flex justify-end lg:hidden">
        <button type="button" className="cnx-filter-toggle" aria-expanded={mobileFiltersOpen} aria-controls="explore-filters" onClick={() => setMobileFiltersOpen((open) => !open)}>
          <Filter className="h-4 w-4" aria-hidden="true" />
          {mobileFiltersOpen ? 'Hide filters' : 'Filters'}
          {activeFilterCount > 0 ? <span className="rounded-full bg-[#EEF2FF] px-2 py-0.5 text-xs text-[#4263EB]">{activeFilterCount}</span> : null}
        </button>
      </div>
      <div className="mt-6 grid gap-8 lg:grid-cols-[20rem_minmax(0,1fr)] lg:items-start">
        <aside id="explore-filters" className={`cnx-filter-panel rounded-3xl border border-[#E5EAF2] bg-white p-5 shadow-sm shadow-[#172033]/5 ${mobileFiltersOpen ? "block" : "hidden"} lg:sticky lg:top-24 lg:block`}>
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Filter className="h-4.5 w-4.5 text-[#4263EB]" aria-hidden="true" />
              <h2 className="text-base font-semibold text-[#172033]">Filters</h2>
            </div>
            {activeFilterCount > 0 ? (
              <span className="rounded-full bg-[#EEF2FF] px-2.5 py-1 text-xs font-medium text-[#4263EB]">{activeFilterCount} active</span>
            ) : null}
          </div>

          <form
            className="mt-5 space-y-4"
            onSubmit={(e) => {
              e.preventDefault()
              applyFilters()
            }}
          >
            <div>
              <label htmlFor="search" className="block text-sm font-medium text-[#172033]">Search</label>
              <div className="relative mt-1.5">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#65738B]" aria-hidden="true" />
                <input
                  id="search"
                  value={draftFilters.search}
                  onChange={(e) => updateDraft('search', e.target.value)}
                  placeholder="Title, organizer, location…"
                  className="w-full rounded-xl border border-[#D7DEEA] bg-white py-2 pl-9 pr-3 text-sm text-[#172033] placeholder:text-[#65738B] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4263EB]"
                />
              </div>
            </div>

            <details className="rounded-2xl border border-[#E8EDF5] bg-[#F8FAFD] p-3">
              <summary className="cursor-pointer select-none text-sm font-semibold text-[#34445E] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#4263EB]">
                Advanced filters
                <span className="mt-1 block text-xs font-normal text-[#8995A9]">Skills, technology, team size, fees, dates and eligibility</span>
              </summary>
              <div className="mt-4 space-y-4">
            <FilterInput id="skills" label="Skills (comma-separated)" value={draftFilters.skills} onChange={(v) => updateDraft('skills', v)} placeholder="React, Python" />
            <FilterInput id="technologies" label="Technologies (comma-separated)" value={draftFilters.technologies} onChange={(v) => updateDraft('technologies', v)} placeholder="AI, Web3" />
            <FilterInput id="themes" label="Themes (comma-separated)" value={draftFilters.themes} onChange={(v) => updateDraft('themes', v)} placeholder="Health, Sustainability" />
            <FilterInput id="difficulty" label="Difficulty" value={draftFilters.difficulty} onChange={(v) => updateDraft('difficulty', v)} placeholder="Beginner, Intermediate" />

            <div>
              <label htmlFor="mode" className="block text-sm font-medium text-[#172033]">Event mode</label>
              <select id="mode" value={draftFilters.mode} onChange={(e) => updateDraft('mode', e.target.value)} className={selectClassName}>
                <option value="">All modes</option>
                <option value="online">Online</option>
                <option value="in_person">In person</option>
                <option value="hybrid">Hybrid</option>
                <option value="unknown">Unknown</option>
              </select>
            </div>

            <FilterInput id="location" label="Location" value={draftFilters.location} onChange={(v) => updateDraft('location', v)} placeholder="City or venue" />
            <FilterInput id="country" label="Country" value={draftFilters.country} onChange={(v) => updateDraft('country', v)} placeholder="Country" />

            <div>
              <label htmlFor="teamSize" className="block text-sm font-medium text-[#172033]">Team size</label>
              <select id="teamSize" value={draftFilters.teamSize} onChange={(e) => updateDraft('teamSize', e.target.value)} className={selectClassName}>
                <option value="">Any</option>
                <option value="1">1 (solo-friendly)</option>
                <option value="2">2</option>
                <option value="3">3</option>
                <option value="4">4</option>
                <option value="5+">5 or more</option>
              </select>
            </div>

            <div>
              <label htmlFor="entryFee" className="block text-sm font-medium text-[#172033]">Entry fee</label>
              <select id="entryFee" value={draftFilters.entryFee} onChange={(e) => updateDraft('entryFee', e.target.value as HackathonFilters['entryFee'])} className={selectClassName}>
                <option value="all">All</option>
                <option value="free">Free</option>
                <option value="paid">Paid</option>
                <option value="not_specified">Not specified</option>
              </select>
            </div>

            <div>
              <label htmlFor="prize" className="block text-sm font-medium text-[#172033]">Prize</label>
              <select id="prize" value={draftFilters.prize} onChange={(e) => updateDraft('prize', e.target.value as HackathonFilters['prize'])} className={selectClassName}>
                <option value="all">All</option>
                <option value="has_prize">Has prize info</option>
                <option value="not_specified">Not specified</option>
              </select>
            </div>

            <div>
              <label htmlFor="registrationDeadline" className="block text-sm font-medium text-[#172033]">Registration deadline</label>
              <select id="registrationDeadline" value={draftFilters.registrationDeadline} onChange={(e) => updateDraft('registrationDeadline', e.target.value as HackathonFilters['registrationDeadline'])} className={selectClassName}>
                <option value="all">All (non-expired records)</option>
                <option value="open">Registration open</option>
                <option value="upcoming_7_days">Within 7 days</option>
                <option value="upcoming_30_days">Within 30 days</option>
              </select>
            </div>

            <FilterInput id="eligibility" label="Eligibility" value={draftFilters.eligibility} onChange={(v) => updateDraft('eligibility', v)} placeholder="Students, region, etc." />

            <div>
              <label htmlFor="verificationStatus" className="block text-sm font-medium text-[#172033]">Event verification</label>
              <select id="verificationStatus" value={draftFilters.verificationStatus} onChange={(e) => updateDraft('verificationStatus', e.target.value as HackathonFilters['verificationStatus'])} className={selectClassName}>
                <option value="all">All published events</option>
                <option value="verified">Verified event details</option>
                <option value="pending">Pending review</option>
                <option value="unverified">Unverified</option>
                <option value="rejected">Rejected</option>
              </select>
            </div>

            <div>
              <label htmlFor="registrationLinkStatus" className="block text-sm font-medium text-[#172033]">Registration link</label>
              <select id="registrationLinkStatus" value={draftFilters.registrationLinkStatus} onChange={(e) => updateDraft('registrationLinkStatus', e.target.value as HackathonFilters['registrationLinkStatus'])} className={selectClassName}>
                <option value="all">All link statuses</option>
                <option value="verified">Verified destination</option>
                <option value="unverified">Unverified or unknown</option>
              </select>
            </div>

              </div>
            </details>
            <div className="flex flex-col gap-2 pt-2 sm:flex-row lg:flex-col">
              <Button type="submit" className="w-full justify-center">Apply filters</Button>
              <Button type="button" variant="secondary" className="w-full justify-center" onClick={resetFilters}>Reset</Button>
            </div>
          </form>
        </aside>

        <div className="min-w-0">
          {state === 'loading' ? <HackathonLoadingState label="Loading hackathon records…" /> : null}
          {state === 'not_configured' ? <HackathonConfigState /> : null}
          {state === 'error' ? <HackathonErrorState message={error} onRetry={() => setReloadKey((k) => k + 1)} /> : null}
          {state === 'empty' ? (
            <HackathonEmptyState
              title={activeFilterCount > 0 ? 'No matching hackathons found' : 'No hackathons discovered yet'}
              message={
                activeFilterCount > 0
                  ? 'No published, non-expired hackathon records match your current filters. Try adjusting or clearing filters.'
                  : 'No published hackathon records are available in the database yet. This is not a placeholder—records will appear here only when real events are discovered, reviewed, and published.'
              }
              action={
                activeFilterCount > 0 ? (
                  <Button variant="secondary" onClick={resetFilters}>
                    <RefreshCw className="h-4 w-4" aria-hidden="true" />
                    Clear filters
                  </Button>
                ) : undefined
              }
            />
          ) : null}
          {state === 'ready' ? (
            <>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3 text-sm text-[#65738B]">
                <p>
                  Showing <span className="font-medium text-[#172033]">{records.length}</span> of{' '}
                  <span className="font-medium text-[#172033]">{total}</span> published records
                </p>
                <p>Expired registrations are not shown as open.</p>
              </div>
              <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
                {records.map((hackathon) => (
                  <HackathonListCard key={hackathon.id} hackathon={hackathon} />
                ))}
              </div>
              <nav className="mt-8 flex flex-col items-center justify-between gap-4 border-t border-[#E5EAF2] pt-6 sm:flex-row" aria-label="Pagination">
                <p className="text-sm text-[#65738B]">
                  Page <span className="font-medium text-[#172033]">{appliedFilters.page}</span> of{' '}
                  <span className="font-medium text-[#172033]">{totalPages}</span>
                </p>
                <div className="flex items-center gap-2">
                  <Button variant="secondary" disabled={!canPrev} onClick={() => setPage(appliedFilters.page - 1)}>
                    Previous
                  </Button>
                  <Button variant="secondary" disabled={!canNext} onClick={() => setPage(appliedFilters.page + 1)}>
                    Next
                  </Button>
                </div>
              </nav>
            </>
          ) : null}
        </div>
      </div>
    </section>
  )
}

const selectClassName =
  'mt-1.5 w-full rounded-xl border border-[#D7DEEA] bg-white px-3 py-2 text-sm text-[#172033] shadow-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4263EB]'

function FilterInput({
  id,
  label,
  value,
  onChange,
  placeholder,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
}) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-[#172033]">{label}</label>
      <input
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="mt-1.5 w-full rounded-xl border border-[#D7DEEA] bg-white px-3 py-2 text-sm text-[#172033] placeholder:text-[#65738B] shadow-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4263EB]"
      />
    </div>
  )
}

export default ExplorePage
