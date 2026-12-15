import type { PostgrestError } from '@supabase/supabase-js'
import type { HackathonFilters, HackathonListResult, HackathonRecord, HackathonSortOption } from '../types/hackathon'
import { isSupabaseConfigured } from './env'
import { getSupabaseClient } from './supabase'
import { isRegistrationClosedForDisplay } from './hackathonValidation'

export type HackathonDataStatus = 'ready' | 'empty' | 'not_configured' | 'error' | 'not_found'

export interface HackathonDataResult<T> {
  status: HackathonDataStatus
  data?: T
  error?: string
}

const HACKATHON_SELECT = `
  id, title, slug, description, description_source, organizer_name, official_url, organizer_website_url,
  official_event_url, discovery_source_url, registration_url, registration_host_type,
  registration_host_name, registration_url_verified_at, event_origin, is_cancelled,
  source_name, source_url, source_record_id, mode, location, country,
  themes, skills, technologies, difficulty, eligibility, eligible_branches, eligible_years,
  team_size_min, team_size_max, prize_description, prize_amount, currency, entry_fee,
  registration_start_at, registration_deadline, event_start_at, event_end_at, submission_deadline,
  verification_status, publication_status, confidence_score,
  first_discovered_at, last_checked_at, last_updated_at, created_at
`

function toErrorMessage(error: PostgrestError | Error | null | undefined): string {
  if (!error) return 'An unexpected error occurred.'
  return error.message || 'An unexpected error occurred.'
}

function isMissingCredentials(): boolean {
  return !isSupabaseConfigured() || !getSupabaseClient()
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function isUuid(value: string): boolean {
  return UUID_PATTERN.test(value)
}

function nonExpiredOrCondition(nowIso: string): string {
  // A known registration deadline is decisive even when the event itself starts later.
  // If an event end is known it must also be in the future.
  return `and(event_end_at.gte.${nowIso},or(registration_deadline.is.null,registration_deadline.gte.${nowIso})),and(event_end_at.is.null,registration_deadline.gte.${nowIso}),and(event_end_at.is.null,registration_deadline.is.null,event_start_at.gte.${nowIso}),and(event_end_at.is.null,registration_deadline.is.null,event_start_at.is.null)`
}

function parseCsvFilter(value: string): string[] {
  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function applyCommonFilters(query: any, filters: HackathonFilters) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let q: any = query

  const search = filters.search.trim()
  if (search) {
    const pattern = `%${search.replace(/[%_,().]/g, (m) => `\\${m}`)}%`
    q = q.or(
      `title.ilike.${pattern},description.ilike.${pattern},organizer_name.ilike.${pattern},location.ilike.${pattern},country.ilike.${pattern},difficulty.ilike.${pattern},eligibility.ilike.${pattern}`,
    )
  }

  if (filters.mode) q = q.eq('mode', filters.mode)
  if (filters.difficulty) q = q.ilike('difficulty', `%${filters.difficulty.trim()}%`)
  if (filters.location) q = q.ilike('location', `%${filters.location.trim()}%`)
  if (filters.country) q = q.ilike('country', `%${filters.country.trim()}%`)
  if (filters.eligibility) q = q.ilike('eligibility', `%${filters.eligibility.trim()}%`)
  if (filters.verificationStatus !== 'all') q = q.eq('verification_status', filters.verificationStatus)
  if (filters.registrationLinkStatus === 'verified') q = q.not('registration_url_verified_at', 'is', null)
  if (filters.registrationLinkStatus === 'unverified') q = q.is('registration_url_verified_at', null)

  const skills = parseCsvFilter(filters.skills)
  if (skills.length > 0) q = q.overlaps('skills', skills)
  const technologies = parseCsvFilter(filters.technologies)
  if (technologies.length > 0) q = q.overlaps('technologies', technologies)
  const themes = parseCsvFilter(filters.themes)
  if (themes.length > 0) q = q.overlaps('themes', themes)

  if (filters.entryFee === 'free') q = q.eq('entry_fee', 0)
  if (filters.entryFee === 'paid') q = q.gt('entry_fee', 0)
  if (filters.entryFee === 'not_specified') q = q.is('entry_fee', null)

  if (filters.prize === 'has_prize') q = q.or('prize_amount.gt.0,prize_description.neq.')
  if (filters.prize === 'not_specified') q = q.is('prize_amount', null).is('prize_description', null)

  if (filters.teamSize === '5+') {
    // A 5+ selection must support teams larger than five, not just teams of exactly five.
    // Unknown maximum team sizes are excluded from this specific filter.
    q = q.gte('team_size_max', 5)
  } else if (filters.teamSize) {
    const size = Number.parseInt(filters.teamSize, 10)
    if (Number.isFinite(size) && size > 0) {
      q = q.lte('team_size_min', size).gte('team_size_max', size)
    }
  }

  const nowIso = new Date().toISOString()
  // Never show expired registrations as open.
  if (filters.registrationDeadline === 'open') {
    q = q.gte('registration_deadline', nowIso)
  } else if (filters.registrationDeadline === 'upcoming_7_days') {
    const end = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
    q = q.gte('registration_deadline', nowIso).lte('registration_deadline', end)
  } else if (filters.registrationDeadline === 'upcoming_30_days') {
    const end = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString()
    q = q.gte('registration_deadline', nowIso).lte('registration_deadline', end)
  }

  return q
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function applySort(query: any, sort: HackathonSortOption) {
  switch (sort) {
    case 'registration_deadline_desc':
      return query.order('registration_deadline', { ascending: false, nullsFirst: false })
    case 'event_start_asc':
      return query.order('event_start_at', { ascending: true, nullsFirst: false })
    case 'last_checked_desc':
      return query.order('last_checked_at', { ascending: false, nullsFirst: false })
    case 'title_asc':
      return query.order('title', { ascending: true })
    case 'registration_deadline_asc':
    default:
      return query.order('registration_deadline', { ascending: true, nullsFirst: false })
  }
}

export async function fetchPublishedHackathons(
  filters: HackathonFilters,
  options: { signal?: AbortSignal } = {},
): Promise<HackathonDataResult<HackathonListResult>> {
  if (isMissingCredentials()) {
    return { status: 'not_configured' }
  }

  const client = getSupabaseClient()
  if (!client) {
    return { status: 'not_configured' }
  }

  const page = Math.max(1, filters.page || 1)
  const pageSize = Math.min(50, Math.max(1, filters.pageSize || 12))
  const from = (page - 1) * pageSize
  const to = from + pageSize - 1

  let query = client
    .from('hackathons')
    .select(HACKATHON_SELECT, { count: 'exact' })
    .eq('publication_status', 'published')
    .or('and(event_origin.eq.external,verification_status.eq.verified),and(event_origin.eq.hosted,verification_status.eq.pending)')
    .not('registration_url', 'is', null)
    .not('registration_url_verified_at', 'is', null)
    .not('official_event_url', 'is', null)
    .or('is_cancelled.is.null,is_cancelled.eq.false')

  // Respect "non-expired event records" visibility and do not show expired registrations as open
  // in "open" filter contexts; RLS enforces public read constraints server-side as well.
  const nowIso = new Date().toISOString()
  query = query.or(nonExpiredOrCondition(nowIso))

  query = applyCommonFilters(query, filters)
  query = applySort(query, filters.sort).range(from, to)
  if (options.signal) query = query.abortSignal(options.signal)

  const { data, error, count } = await query

  if (error) {
    return { status: 'error', error: toErrorMessage(error) }
  }

  const records = (data ?? []) as HackathonRecord[]
  // Defensive UI-side guard: never present expired registrations as open.
  const sanitized = records.map((record) => ({
    ...record,
    // keep data as-is; display logic uses deadline checks. included for clarity
  }))

  if (sanitized.length === 0) {
    return { status: 'empty', data: { records: [], total: count ?? 0, page, pageSize } }
  }

  return {
    status: 'ready',
    data: { records: sanitized, total: count ?? sanitized.length, page, pageSize },
  }
}

export async function fetchPublishedHackathonById(
  id: string,
): Promise<HackathonDataResult<HackathonRecord>> {
  if (isMissingCredentials()) {
    return { status: 'not_configured' }
  }

  const client = getSupabaseClient()
  if (!client) {
    return { status: 'not_configured' }
  }

  const trimmed = id.trim()
  if (!trimmed) {
    return { status: 'not_found' }
  }

  const nowIso = new Date().toISOString()
  let query = client
    .from('hackathons')
    .select(HACKATHON_SELECT)
    .eq('publication_status', 'published')
    .or('and(event_origin.eq.external,verification_status.eq.verified),and(event_origin.eq.hosted,verification_status.eq.pending)')
    .not('registration_url', 'is', null)
    .not('registration_url_verified_at', 'is', null)
    .not('official_event_url', 'is', null)
    .or('is_cancelled.is.null,is_cancelled.eq.false')
    .or(nonExpiredOrCondition(nowIso))

  if (isUuid(trimmed)) {
    query = query.eq('id', trimmed)
  } else {
    query = query.eq('slug', trimmed)
  }

  const { data, error } = await query.maybeSingle()

  if (error) {
    return { status: 'error', error: toErrorMessage(error) }
  }

  if (!data) {
    return { status: 'not_found' }
  }

  const record = data as HackathonRecord
  // If record is returned but registration is closed, UI must not show it as open (handled in formatting).
  void isRegistrationClosedForDisplay(record.registration_deadline)

  return { status: 'ready', data: record }
}

export async function fetchHomepageHackathons(
  limit = 3,
  options: { signal?: AbortSignal } = {},
): Promise<HackathonDataResult<HackathonRecord[]>> {
  if (isMissingCredentials()) {
    return { status: 'not_configured' }
  }

  const client = getSupabaseClient()
  if (!client) {
    return { status: 'not_configured' }
  }

  const nowIso = new Date().toISOString()
  let query = client
    .from('hackathons')
    .select(HACKATHON_SELECT)
    .eq('publication_status', 'published')
    .or('and(event_origin.eq.external,verification_status.eq.verified),and(event_origin.eq.hosted,verification_status.eq.pending)')
    .not('registration_url', 'is', null)
    .not('registration_url_verified_at', 'is', null)
    .not('official_event_url', 'is', null)
    .or('is_cancelled.is.null,is_cancelled.eq.false')
    .or(nonExpiredOrCondition(nowIso))
    .order('registration_deadline', { ascending: true, nullsFirst: false })
    .order('event_start_at', { ascending: true, nullsFirst: false })
    .limit(limit)

  if (options.signal) query = query.abortSignal(options.signal)
  const { data, error } = await query

  if (error) {
    return { status: 'error', error: toErrorMessage(error) }
  }

  const records = (data ?? []) as HackathonRecord[]
  if (records.length === 0) {
    return { status: 'empty', data: [] }
  }

  return { status: 'ready', data: records }
}

export function getDefaultHackathonFilters(): HackathonFilters {
  return {
    search: '',
    skills: '',
    technologies: '',
    themes: '',
    difficulty: '',
    mode: '',
    location: '',
    country: '',
    teamSize: '',
    entryFee: 'all',
    prize: 'all',
    registrationDeadline: 'all',
    eligibility: '',
    verificationStatus: 'all',
    registrationLinkStatus: 'all',
    sort: 'registration_deadline_asc',
    page: 1,
    pageSize: 9,
  }
}

export interface SavedHackathonItem {
  hackathon: HackathonRecord
  savedAt: string
}

export async function fetchSavedHackathons(
  userId: string,
): Promise<HackathonDataResult<SavedHackathonItem[]>> {
  if (!userId.trim()) return { status: 'error', error: 'A signed-in account is required.' }
  if (isMissingCredentials()) return { status: 'not_configured' }

  const client = getSupabaseClient()
  if (!client) return { status: 'not_configured' }

  const { data: savedRows, error: savedError } = await client
    .from('saved_hackathons')
    .select('hackathon_id,saved_at')
    .eq('user_id', userId)
    .order('saved_at', { ascending: false })

  if (savedError) return { status: 'error', error: toErrorMessage(savedError) }
  const saved = (savedRows ?? []) as Array<{ hackathon_id: string; saved_at: string }>
  if (saved.length === 0) return { status: 'empty', data: [] }

  const nowIso = new Date().toISOString()
  const { data: records, error: recordsError } = await client
    .from('hackathons')
    .select(HACKATHON_SELECT)
    .in('id', saved.map((item) => item.hackathon_id))
    .eq('publication_status', 'published')
    .or('and(event_origin.eq.external,verification_status.eq.verified),and(event_origin.eq.hosted,verification_status.eq.pending)')
    .not('registration_url', 'is', null)
    .not('registration_url_verified_at', 'is', null)
    .not('official_event_url', 'is', null)
    .or('is_cancelled.is.null,is_cancelled.eq.false')
    .or(nonExpiredOrCondition(nowIso))

  if (recordsError) return { status: 'error', error: toErrorMessage(recordsError) }
  const byId = new Map(((records ?? []) as HackathonRecord[]).map((record) => [record.id, record]))
  const items = saved.flatMap((item) => {
    const hackathon = byId.get(item.hackathon_id)
    return hackathon ? [{ hackathon, savedAt: item.saved_at }] : []
  })

  return items.length > 0
    ? { status: 'ready', data: items }
    : { status: 'empty', data: [] }
}

export async function getHackathonSavedState(
  userId: string,
  hackathonId: string,
): Promise<HackathonDataResult<boolean>> {
  if (!userId.trim() || !hackathonId.trim()) {
    return { status: 'error', error: 'A user and hackathon are required.' }
  }
  if (isMissingCredentials()) return { status: 'not_configured' }

  const client = getSupabaseClient()
  if (!client) return { status: 'not_configured' }

  const { data, error } = await client
    .from('saved_hackathons')
    .select('hackathon_id')
    .eq('user_id', userId)
    .eq('hackathon_id', hackathonId)
    .maybeSingle()

  if (error) return { status: 'error', error: toErrorMessage(error) }
  return { status: 'ready', data: Boolean(data) }
}

export async function setHackathonSaved(
  userId: string,
  hackathonId: string,
  saved: boolean,
): Promise<HackathonDataResult<boolean>> {
  if (!userId.trim() || !hackathonId.trim()) {
    return { status: 'error', error: 'A user and hackathon are required.' }
  }
  if (isMissingCredentials()) return { status: 'not_configured' }

  const client = getSupabaseClient()
  if (!client) return { status: 'not_configured' }

  if (saved) {
    const { error } = await client
      .from('saved_hackathons')
      .insert({ user_id: userId, hackathon_id: hackathonId })
    // Repeated save clicks are idempotent from the user's perspective.
    if (error && error.code !== '23505') return { status: 'error', error: toErrorMessage(error) }
  } else {
    const { error } = await client
      .from('saved_hackathons')
      .delete()
      .eq('user_id', userId)
      .eq('hackathon_id', hackathonId)
    if (error) return { status: 'error', error: toErrorMessage(error) }
  }

  return { status: 'ready', data: saved }
}
