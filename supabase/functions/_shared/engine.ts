import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.119.2'
import {
  BrabbleJsonApiAdapter,
  ConfiguredJsonApiAdapter,
  HackalendarJsonApiAdapter,
  RssFeedAdapter,
  parseJsonResponse,
  type AdapterConfig,
  type AdapterTransport,
} from '../../../src/lib/ingestionAdapters.ts'
import {
  runSourceIngestion,
  type PersistIngestionRecordInput,
  type PipelineDependencies,
  type RunSourceResult,
} from '../../../src/lib/ingestionPipeline.ts'
import type {
  ExistingHackathonIdentity,
} from '../../../src/lib/ingestion.ts'
import { isValidHttpUrl } from '../../../src/lib/hackathonValidation.ts'
import {
  createHostRateLimiter,
  createPinnedEgressProxyFetch,
  fetchSecureSource,
  validateSourceUrl,
  type SecureFetchDependencies,
} from './secureFetch.ts'

const MAX_SOURCES_PER_REFRESH = 25
const MAX_EVENTS_PER_SOURCE = 1_500
const DB_PAGE_SIZE = 500
const MAX_EXISTING_HACKATHONS = 10_000
const MAX_RESPONSE_BYTES = 1_000_000
const SOURCE_TIMEOUT_MS = 8_000

export interface ConfiguredSource {
  id: string
  name: string
  source_type: string
  base_url: string | null
  is_enabled: boolean
  config: Record<string, unknown>
}

export interface RunSummary {
  runId: string
  sourceId: string
  status: 'succeeded' | 'failed'
  discovered: number
  created: number
  updated: number
  published: number
  review: number
  duplicate: number
  skipped: number
  failed: number
  errors: string[]
}

export interface EngineRuntime {
  fetchDependencies: SecureFetchDependencies
}

export async function listEnabledSources(client: SupabaseClient): Promise<{
  sources: ConfiguredSource[]
  skippedSourceCount: number
}> {
  const { data, error } = await client
    .from('ingestion_sources')
    .select('id,name,source_type,base_url,is_enabled,config')
    .eq('is_enabled', true)
    .order('name', { ascending: true })
    .limit(MAX_SOURCES_PER_REFRESH + 1)
  if (error || !Array.isArray(data)) throw new Error('source_lookup_failed')
  if (data.length > MAX_SOURCES_PER_REFRESH) throw new Error('source_limit_exceeded')
  const parsed = data.map(parseSource)
  if (parsed.some((source) => source === null)) throw new Error('source_configuration_invalid')
  const sources = parsed.filter((source): source is ConfiguredSource => source !== null)
  const verified = sources.filter(isSourceVerifiedForRetrieval)
  return { sources: verified, skippedSourceCount: sources.length - verified.length }
}

export async function loadSource(client: SupabaseClient, sourceId: string): Promise<ConfiguredSource | null> {
  const { data, error } = await client
    .from('ingestion_sources')
    .select('id,name,source_type,base_url,is_enabled,config')
    .eq('id', sourceId)
    .maybeSingle()
  if (error) throw new Error('source_lookup_failed')
  return parseSource(data)
}

export async function ingestConfiguredSource(
  client: SupabaseClient,
  source: ConfiguredSource,
  runtime: EngineRuntime,
  signal?: AbortSignal,
): Promise<RunSummary> {
  const { data: claim, error: claimError } = await client.rpc('claim_ingestion_run', {
    p_source_id: source.id,
    p_lease_seconds: 300,
  })
  if (claimError || !isRecord(claim) || typeof claim.acquired !== 'boolean') {
    throw new Error('run_claim_failed')
  }
  if (claim.acquired !== true || typeof claim.runId !== 'string') {
    throw new Error('source_already_running')
  }

  const runId = claim.runId
  let result: RunSourceResult | null = null
  const heartbeat = startRunHeartbeat(client, runId, signal)
  try {
    if (!source.is_enabled) throw new Error('source_disabled')
    const adapter = createConfiguredAdapter(source, runtime.fetchDependencies)
    result = await runSourceIngestion({
      sourceId: source.id,
      adapter,
      deps: createPipelineDependencies(client, runId),
      signal: heartbeat.signal,
    })
    const status = isSuccessfulResult(result) ? 'succeeded' : 'failed'
    const summary = toRunSummary(runId, source.id, status, result)
    if (status === 'failed') {
      await finishRun(client, summary, result.sourceHealth, result.errors.length)
      return summary
    }

    const { error: sourceUpdateError } = await client
      .from('ingestion_sources')
      .update({
        config: { ...source.config, lastSuccessfulSyncAt: new Date().toISOString() },
      })
      .eq('id', source.id)
    if (sourceUpdateError) {
      await markRunFailed(client, runId, 'source_sync_metadata_failed', result)
      return { ...summary, status: 'failed', failed: summary.failed + 1 }
    }

    await finishRun(client, summary, result.sourceHealth, result.errors.length)
    return summary
  } catch {
    await markRunFailed(client, runId, 'ingestion_failed', result)
    return toRunSummary(runId, source.id, 'failed', result)
  } finally {
    heartbeat.stop()
  }
}

export async function createServiceClient(): Promise<SupabaseClient> {
  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!supabaseUrl || !serviceRoleKey) throw new Error('server_configuration_missing')
  return createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

export function createEngineRuntime(): EngineRuntime {
  const proxyUrl = Deno.env.get('PHASE5B_EGRESS_PROXY_URL')
  const proxyToken = Deno.env.get('PHASE5B_EGRESS_PROXY_TOKEN')
  return {
    fetchDependencies: {
      pinnedFetch: proxyUrl && proxyToken
        ? createPinnedEgressProxyFetch({ url: proxyUrl, token: proxyToken })
        : undefined,
      resolveHost: resolvePublicAddresses,
      rateLimit: createHostRateLimiter(1_000),
    },
  }
}

function startRunHeartbeat(
  client: SupabaseClient,
  runId: string,
  parentSignal?: AbortSignal,
): { signal: AbortSignal; stop: () => void } {
  const controller = new AbortController()
  const abortFromParent = () => controller.abort()
  if (parentSignal?.aborted) controller.abort()
  else parentSignal?.addEventListener('abort', abortFromParent, { once: true })

  let inFlight = false
  const timer = setInterval(() => {
    if (inFlight || controller.signal.aborted) return
    inFlight = true
    void (async () => {
      try {
        const { data, error } = await client.rpc('heartbeat_ingestion_run', {
          p_run_id: runId,
          p_lease_seconds: 300,
        })
        if (error || data !== true) controller.abort()
      } catch {
        controller.abort()
      } finally {
        inFlight = false
      }
    })()
  }, 60_000)

  return {
    signal: controller.signal,
    stop: () => {
      clearInterval(timer)
      parentSignal?.removeEventListener('abort', abortFromParent)
    },
  }
}

function createConfiguredAdapter(
  source: ConfiguredSource,
  dependencies: SecureFetchDependencies,
): RssFeedAdapter | ConfiguredJsonApiAdapter | HackalendarJsonApiAdapter | BrabbleJsonApiAdapter {
  const config = source.config
  if (config.accessVerified !== true || config.termsReviewed !== true) {
    throw new Error('source_access_not_verified')
  }
  const allowedHosts = readStringArray(config.allowedHosts)
  const sourceUrl =
    source.source_type === 'rss'
      ? readOptionalString(config.feedUrl) ?? source.base_url
      : readOptionalString(config.apiUrl) ?? source.base_url
  if (!sourceUrl || !allowedHosts || allowedHosts.length === 0) throw new Error('source_configuration_invalid')

  const parsedUrl = validateSourceUrl(sourceUrl, allowedHosts)
  const documentationUrl = readOptionalString(config.documentationUrl)
  if (source.source_type === 'official_api' && !isHttpsUrl(documentationUrl)) {
    throw new Error('official_api_documentation_required')
  }
  const trustedOfficial =
    config.trustedOfficial === true &&
    (source.source_type === 'rss' || source.source_type === 'official_api') &&
    (source.source_type !== 'official_api' || isHttpsUrl(documentationUrl))
  const trustedCurated =
    source.source_type === 'curated_api' &&
    config.trustedCurated === true &&
    isHttpsUrl(documentationUrl) &&
    ((config.adapterType === 'hackalendar_json' && parsedUrl.hostname === 'hackalendar.com') ||
      (config.adapterType === 'brabble_json' && parsedUrl.hostname === 'brabble.ai' && Boolean(sourceApiKey(source.id))))
  const transport: AdapterTransport = {
    fetchText: async (url, signal) =>
      fetchSecureSource(
        {
          url,
          allowedHosts,
          kind: 'xml',
          maxBytes: MAX_RESPONSE_BYTES,
          timeoutMs: SOURCE_TIMEOUT_MS,
          signal,
        },
        dependencies,
      ),
    fetchJson: async (url, signal) => {
      const body = await fetchSecureSource(
        {
          url,
          allowedHosts,
          kind: 'json',
          maxBytes: MAX_RESPONSE_BYTES,
          timeoutMs: SOURCE_TIMEOUT_MS,
          signal,
          apiKey: sourceApiKey(source.id),
        },
        dependencies,
      )
      return parseJsonResponse(body)
    },
  }

  const adapterConfig: AdapterConfig = {
    name: source.name,
    baseUrl: source.base_url ?? sourceUrl,
    feedUrl: source.source_type === 'rss' ? parsedUrl.toString() : undefined,
    apiUrl: source.source_type === 'official_api' || source.source_type === 'curated_api' ? parsedUrl.toString() : undefined,
    trustedOfficial,
    trustedCurated,
    maxRecords: Math.min(
      Math.max(1, Math.trunc(readOptionalNumber(config.maxRecords) ?? MAX_EVENTS_PER_SOURCE)),
      MAX_EVENTS_PER_SOURCE,
    ),
    pageSize: readOptionalNumber(config.pageSize),
    maxPages: readOptionalNumber(config.maxPages),
  }

  if (source.source_type === 'curated_api' && config.adapterType === 'hackalendar_json' && trustedCurated) {
    return new HackalendarJsonApiAdapter(adapterConfig, transport)
  }
  if (source.source_type === 'curated_api' && config.adapterType === 'brabble_json' && trustedCurated) {
    return new BrabbleJsonApiAdapter(adapterConfig, transport)
  }
  if (source.source_type === 'rss') {
    if (config.adapterType !== 'rss' && config.adapterType !== 'atom') throw new Error('unsupported_source_type')
    return new RssFeedAdapter(adapterConfig, transport)
  }
  if (source.source_type === 'official_api' && config.adapterType === 'official_json_api') {
    const recordsPath = readOptionalString(config.recordsPath) ?? 'items'
    return new ConfiguredJsonApiAdapter({ ...adapterConfig, recordsPath }, transport)
  }
  throw new Error('unsupported_source_type')
}

function createPipelineDependencies(client: SupabaseClient, runId: string): PipelineDependencies {
  return {
    listExistingHackathons: () => listExistingHackathons(client),
    persistRecord: async (input: PersistIngestionRecordInput) => {
      const { data, error } = await client.rpc('persist_ingestion_record', {
        p_run_id: runId,
        p_record: input,
      })
      if (error || !isRecord(data) || typeof data.discoveredEventId !== 'string') {
        throw new Error('atomic_record_write_failed')
      }
      return {
        discoveredEventId: data.discoveredEventId,
        hackathonId: typeof data.hackathonId === 'string' ? data.hackathonId : null,
      }
    },
    upsertDiscoveredEvent: (input) => upsertDiscoveredEvent(client, input),
    createHackathon: async (payload) => {
      const { data, error } = await client.from('hackathons').insert(payload).select('id').single()
      if (error || typeof data?.id !== 'string') throw new Error('hackathon_insert_failed')
      return { id: data.id }
    },
    updateHackathon: async (id, payload) => {
      const { data, error } = await client.from('hackathons').update(payload).eq('id', id).select('id').maybeSingle()
      if (error || typeof data?.id !== 'string') throw new Error('hackathon_update_failed')
    },
    logVerification: async (input) => {
      const { error } = await client.from('event_verification_logs').insert({
        hackathon_id: input.hackathonId,
        previous_verification_status: input.previousVerificationStatus,
        new_verification_status: input.newVerificationStatus,
        previous_publication_status: input.previousPublicationStatus,
        new_publication_status: input.newPublicationStatus,
        notes: input.notes,
      })
      if (error) throw new Error('verification_log_failed')
    },
    recordSourceHistory: async (input) => {
      const { error } = await client.from('event_source_history').upsert(
        {
          hackathon_id: input.hackathonId,
          source_id: input.sourceId,
          discovered_event_id: input.discoveredEventId,
          source_name: input.sourceName,
          source_url: input.sourceUrl,
          source_record_id: input.sourceRecordId,
          confidence_score: input.confidenceScore,
          last_seen_at: new Date().toISOString(),
          notes: input.notes,
        },
        { onConflict: 'hackathon_id,discovered_event_id' },
      )
      if (error) throw new Error('source_history_write_failed')
    },
  }
}

async function listExistingHackathons(client: SupabaseClient): Promise<ExistingHackathonIdentity[]> {
  const rows: ExistingHackathonIdentity[] = []
  for (let offset = 0; offset < MAX_EXISTING_HACKATHONS; offset += DB_PAGE_SIZE) {
    const { data, error } = await client
      .from('hackathons')
      .select('id,title,slug,event_origin,organizer_name,official_url,source_name,source_record_id,publication_status,verification_status,registration_url,registration_url_verified_at,registration_host_type,registration_host_name')
      .range(offset, offset + DB_PAGE_SIZE - 1)
    if (error || !Array.isArray(data)) throw new Error('hackathon_lookup_failed')
    for (const row of data) {
      const identity = parseHackathonIdentity(row)
      if (!identity) throw new Error('invalid_hackathon_identity')
      rows.push(identity)
    }
    if (data.length < DB_PAGE_SIZE) return rows
  }
  throw new Error('hackathon_lookup_limit_exceeded')
}

async function upsertDiscoveredEvent(
  client: SupabaseClient,
  input: Parameters<PipelineDependencies['upsertDiscoveredEvent']>[0],
): Promise<{ id: string }> {
  const sourceRecordId = input.normalized?.sourceRecordId ?? input.raw.sourceRecordId
  const externalUrl = input.raw.externalUrl && isValidHttpUrl(input.raw.externalUrl) ? input.raw.externalUrl : null
  if (!sourceRecordId && !externalUrl) throw new Error('discovered_event_identity_missing')

  const byRecordId = sourceRecordId
    ? await findDiscoveredEvent(client, input.sourceId, 'source_record_id', sourceRecordId)
    : null
  const byExternalUrl = externalUrl
    ? await findDiscoveredEvent(client, input.sourceId, 'external_url', externalUrl)
    : null
  if (byRecordId && byExternalUrl && byRecordId !== byExternalUrl) {
    throw new Error('discovered_event_identity_conflict')
  }

  const payload = {
    source_id: input.sourceId,
    source_record_id: sourceRecordId,
    external_url: externalUrl,
    title: input.normalized?.title ?? input.raw.title,
    raw_payload: input.raw.rawPayload,
    normalized_payload: input.normalized,
    discovery_status: input.status,
    linked_hackathon_id: input.linkedHackathonId,
    confidence_score: input.confidenceScore,
    last_seen_at: new Date().toISOString(),
  }
  const existingId = byRecordId ?? byExternalUrl
  if (existingId) {
    const { data, error } = await client
      .from('discovered_events')
      .update(payload)
      .eq('id', existingId)
      .select('id')
      .single()
    if (error || typeof data?.id !== 'string') throw new Error('discovered_event_update_failed')
    return { id: data.id }
  }

  const { data, error } = await client.from('discovered_events').insert(payload).select('id').single()
  if (error || typeof data?.id !== 'string') throw new Error('discovered_event_insert_failed')
  return { id: data.id }
}

async function findDiscoveredEvent(
  client: SupabaseClient,
  sourceId: string,
  field: 'source_record_id' | 'external_url',
  value: string,
): Promise<string | null> {
  const { data, error } = await client
    .from('discovered_events')
    .select('id')
    .eq('source_id', sourceId)
    .eq(field, value)
    .maybeSingle()
  if (error) throw new Error('discovered_event_lookup_failed')
  if (data === null) return null
  return typeof data.id === 'string' ? data.id : null
}

async function finishRun(
  client: SupabaseClient,
  summary: RunSummary,
  sourceHealth: RunSourceResult['sourceHealth'],
  errorCount: number,
): Promise<void> {
  const { data, error } = await client
    .from('ingestion_runs')
    .update({
      status: summary.status,
      finished_at: new Date().toISOString(),
      lease_expires_at: null,
      records_discovered: summary.discovered,
      records_created: summary.created,
      records_updated: summary.updated,
      records_skipped: summary.skipped,
      error_message: summary.status === 'failed' ? 'One or more source or record operations failed.' : null,
      metadata: {
        published: summary.published,
        review: summary.review,
        duplicate: summary.duplicate,
        failed: summary.failed,
        sourceHealth,
        errorCount,
        errors: summary.errors.slice(0, 5),
      },
    })
    .eq('id', summary.runId)
    .eq('status', 'running')
    .select('id')
    .maybeSingle()
  if (error || !data) throw new Error('run_finish_failed')
}

async function markRunFailed(
  client: SupabaseClient,
  runId: string,
  failureCode: string,
  result: RunSourceResult | null = null,
): Promise<void> {
  const { data, error } = await client
    .from('ingestion_runs')
    .update({
      status: 'failed',
      finished_at: new Date().toISOString(),
      lease_expires_at: null,
      records_discovered: result?.discovered ?? 0,
      records_created: result?.created ?? 0,
      records_updated: result?.updated ?? 0,
      records_skipped: result?.skipped ?? 0,
      error_message: failureCode,
      metadata: result
        ? {
            published: result.published,
            review: result.review,
            duplicate: result.duplicate,
            failed: Math.max(1, result.failed),
            sourceHealth: result.sourceHealth,
            errorCount: result.errors.length,
          }
        : { failed: 1 },
    })
    .eq('id', runId)
    .eq('status', 'running')
    .select('id')
    .maybeSingle()
  if (error || !data) throw new Error('run_failure_persist_failed')
}

function toRunSummary(
  runId: string,
  sourceId: string,
  status: RunSummary['status'],
  result: RunSourceResult | null,
): RunSummary {
  return {
    runId,
    sourceId,
    status,
    discovered: result?.discovered ?? 0,
    created: result?.created ?? 0,
    updated: result?.updated ?? 0,
    published: result?.published ?? 0,
    review: result?.review ?? 0,
    duplicate: result?.duplicate ?? 0,
    skipped: result?.skipped ?? 0,
    failed: result?.failed ?? 1,
    errors: result?.errors.slice(0, 5) ?? [],
  }
}

function isSuccessfulResult(result: RunSourceResult): boolean {
  return (
    result.failed === 0 &&
    result.errors.length === 0 &&
    result.sourceHealth === 'healthy'
  )
}

function parseSource(value: unknown): ConfiguredSource | null {
  if (!isRecord(value) || typeof value.id !== 'string' || typeof value.name !== 'string') return null
  if (typeof value.source_type !== 'string' || typeof value.is_enabled !== 'boolean') return null
  if (value.base_url !== null && typeof value.base_url !== 'string') return null
  if (!isRecord(value.config)) return null
  return {
    id: value.id,
    name: value.name,
    source_type: value.source_type,
    base_url: value.base_url,
    is_enabled: value.is_enabled,
    config: value.config,
  }
}

function parseHackathonIdentity(value: unknown): ExistingHackathonIdentity | null {
  if (!isRecord(value) || typeof value.id !== 'string') return null
  return {
    id: value.id,
    title: nullableString(value.title),
    slug: nullableString(value.slug),
    event_origin: value.event_origin === 'hosted' ? 'hosted' : value.event_origin === 'external' ? 'external' : null,
    organizer_name: nullableString(value.organizer_name),
    official_url: nullableString(value.official_url),
    source_name: nullableString(value.source_name),
    source_record_id: nullableString(value.source_record_id),
    publication_status: value.publication_status === 'published' || value.publication_status === 'archived'
      ? value.publication_status
      : 'draft',
    verification_status: nullableString(value.verification_status),
    registration_url: nullableString(value.registration_url),
    registration_url_verified_at: nullableString(value.registration_url_verified_at),
    registration_host_type: nullableString(value.registration_host_type),
    registration_host_name: nullableString(value.registration_host_name),
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function nullableString(value: unknown): string | null {
  return typeof value === 'string' ? value : null
}

function readOptionalString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

function readOptionalNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

function readStringArray(value: unknown): string[] | null {
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string')) return null
  return value.map((item) => item.trim()).filter(Boolean)
}

function isSourceVerifiedForRetrieval(source: ConfiguredSource): boolean {
  if (source.config.accessVerified !== true || source.config.termsReviewed !== true) return false

  const allowedHosts = readStringArray(source.config.allowedHosts)
  if (!allowedHosts?.length) return false

  const sourceUrl =
    source.source_type === 'rss'
      ? readOptionalString(source.config.feedUrl) ?? source.base_url
      : source.source_type === 'official_api' || source.source_type === 'curated_api'
        ? readOptionalString(source.config.apiUrl) ?? source.base_url
        : null
  if (!sourceUrl) return false

  try {
    validateSourceUrl(sourceUrl, allowedHosts)
  } catch {
    return false
  }

  if (source.source_type === 'rss') {
    return source.config.adapterType === 'rss' || source.config.adapterType === 'atom'
  }
  if (source.source_type === 'official_api') {
    return (
      source.config.adapterType === 'official_json_api' &&
      isHttpsUrl(readOptionalString(source.config.documentationUrl))
    )
  }
  if (source.source_type === 'curated_api') {
    const host = new URL(sourceUrl).hostname
    const adapterType = source.config.adapterType
    return (
      source.config.trustedCurated === true &&
      isHttpsUrl(readOptionalString(source.config.documentationUrl)) &&
      ((adapterType === 'hackalendar_json' && host === 'hackalendar.com') ||
        (adapterType === 'brabble_json' && host === 'brabble.ai' && Boolean(sourceApiKey(source.id))))
    )
  }
  return false
}

function isHttpsUrl(value: string | undefined): boolean {
  if (!value) return false
  try {
    return new URL(value).protocol === 'https:'
  } catch {
    return false
  }
}

async function resolvePublicAddresses(hostname: string): Promise<string[]> {
  const answers = await Promise.all(
    (['A', 'AAAA'] as const).map(async (recordType) => {
      try {
        return await Deno.resolveDns(hostname, recordType)
      } catch {
        return []
      }
    }),
  )
  const addresses = answers.flat()
  if (addresses.length === 0) throw new Error('dns_resolution_failed')
  return addresses
}

function sourceApiKey(sourceId: string): string | undefined {
  const keyName = `SOURCE_API_KEY_${sourceId.toUpperCase().replace(/[^A-Z0-9]/g, '_')}`
  return Deno.env.get(keyName) ?? undefined
}
