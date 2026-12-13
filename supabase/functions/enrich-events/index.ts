import { createClient } from 'npm:@supabase/supabase-js@2.119.2'
import type { Database, Json } from '../../../src/types/database.ts'
import {
  authorizeAdminOrCron,
  corsHeaders,
  isOriginAllowed,
  jsonResponse,
  parseOriginAllowlist,
  readJsonRequest,
} from '../_shared/http.ts'
import {
  isGenericAccountRegistrationUrl,
  registrationUrlMatchesFetchedPage,
  resolveRegistrationUrlVerifiedAt,
  sameHttpsPageUrl,
} from '../_shared/registrationVerification.ts'
import {
  discoverOrganizerEventLinks,
  extractEventDescription,
  extractPrizeFromText,
  isBoilerplateDescription,
  titlesMatch,
  unstopEventIdentityMatches,
  unstopEventPageUrl,
} from '../_shared/eventPageExtraction.ts'
import {
  createHostRateLimiter,
  createPinnedEgressProxyFetch,
  fetchSecureSource,
  SafeFetchError,
  validateSourceUrl,
  type SecureFetchDependencies,
} from '../_shared/secureFetch.ts'
import { hasRegistrationUrlGap, shouldSkipEnrichment } from '../_shared/enrichmentPolicy.ts'
import { isManualFieldOverride, mergeFieldSourcesPreservingManual } from '../_shared/enrichmentProvenance.ts'

type HackathonRow = Record<string, unknown> & {
  id: string
  title: string
  official_event_url: string | null
  official_url: string | null
  registration_url: string | null
  discovery_source_url: string | null
  source_name: string | null
  source_record_id: string | null
}

type ServiceClient = ReturnType<typeof createClient<Database>>
type EnrichmentStatus = Database['public']['Tables']['hackathon_enrichment']['Row']['status']

type EnrichmentIssue = { code: string; fields?: string[]; detail?: string }

type EventFacts = {
  pageTitle: string | null
  title: string | null
  description: string | null
  organizerName: string | null
  organizerWebsiteUrl: string | null
  canonicalUrl: string | null
  registrationUrl: string | null
  registrationUrlCandidates: string[]
  mode: 'online' | 'in_person' | 'hybrid' | null
  location: string | null
  country: string | null
  themes: string[]
  skills: string[]
  technologies: string[]
  eligibility: string | null
  teamSizeMin: number | null
  teamSizeMax: number | null
  prizeDescription: string | null
  prizeAmount: number | null
  currency: string | null
  eventStartAt: string | null
  eventEndAt: string | null
  registrationStartAt: string | null
  registrationDeadline: string | null
  yearsOnPage: number[]
  methods: Record<string, string>
}

const MAX_HTML_BYTES = 1_000_000
const MAX_PAGE_TEXT = 60_000
const MAX_BATCH = 20
const LIST_PAGE_SIZE = 100

// Cross-host registration redirects are restricted to known event platforms.
// The egress service maintains a second independent server-side allowlist.
export const REGISTRATION_REDIRECT_ALLOWED_HOSTS = [
  'lu.ma', 'luma.com',
  'unstop.com', '*.unstop.com',
  'devpost.com', '*.devpost.com',
  'devfolio.co', '*.devfolio.co',
  'ethglobal.com', '*.ethglobal.com',
  'mlh.io', '*.mlh.io',
  'hackclub.com', '*.hackclub.com',
  'teenhacks.org',
  'internshala.com', '*.internshala.com',
  'bemyapp.com', '*.bemyapp.com',
  'agorize.com', '*.agorize.com',
  'apartresearch.com',
  'eventbrite.com', '*.eventbrite.com',
  'hackerearth.com', '*.hackerearth.com',
  'hack2skill.com', '*.hack2skill.com',
  'hack2skill.in', '*.hack2skill.in',
  'bevy.com', '*.bevy.com',
  'hacktherex.com', 'www.hacktherex.com',
]

const allowedOrigins = parseOriginAllowlist(Deno.env.get('CORS_ALLOWED_ORIGINS'))
const proxyUrl = Deno.env.get('PHASE5B_EGRESS_PROXY_URL')
const proxyToken = Deno.env.get('PHASE5B_EGRESS_PROXY_TOKEN')
const fetchDependencies: SecureFetchDependencies =
  proxyUrl && proxyToken
    ? {
        pinnedFetch: createPinnedEgressProxyFetch({ url: proxyUrl, token: proxyToken }),
        resolveHost: resolvePublicAddresses,
        rateLimit: createHostRateLimiter(1_000),
      }
    : {}

Deno.serve(async (request: Request) => {
  if (!isOriginAllowed(request, allowedOrigins)) {
    return jsonResponse(request, allowedOrigins, { error: 'Forbidden origin' }, 403)
  }
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders(request, allowedOrigins) })
  }
  if (request.method !== 'POST') {
    return jsonResponse(request, allowedOrigins, { error: 'Method not allowed' }, 405)
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const cronSecret = Deno.env.get('PHASE5B_CRON_SECRET')
  if (!supabaseUrl || !anonKey || !serviceRoleKey || !cronSecret) {
    return jsonResponse(request, allowedOrigins, { error: 'Server configuration is incomplete' }, 500)
  }

  try {
    const caller = await authorizeAdminOrCron(request, { supabaseUrl, anonKey, cronSecret })
    if (caller === 'forbidden') return jsonResponse(request, allowedOrigins, { error: 'Forbidden' }, 403)
    if (!caller) return jsonResponse(request, allowedOrigins, { error: 'Unauthorized' }, 401)

    let body: unknown
    try {
      body = await readJsonRequest(request, 8_192)
    } catch {
      return jsonResponse(request, allowedOrigins, { error: 'Invalid or oversized request body' }, 400)
    }
    if (!isRecord(body)) return jsonResponse(request, allowedOrigins, { error: 'Expected a JSON object' }, 400)

    const requestedLimit = typeof body.limit === 'number' ? Math.trunc(body.limit) : 10
    if (!Number.isInteger(requestedLimit) || requestedLimit < 1 || requestedLimit > MAX_BATCH) {
      return jsonResponse(request, allowedOrigins, { error: 'limit must be between 1 and 20' }, 400)
    }
    const hackathonIds = parseHackathonIds(body.hackathonIds)
    if (body.hackathonIds !== undefined && hackathonIds === null) {
      return jsonResponse(request, allowedOrigins, { error: 'hackathonIds must contain up to 20 UUIDs' }, 400)
    }
    const force = body.force === true
    if (force && caller !== 'admin') {
      return jsonResponse(request, allowedOrigins, { error: 'Forced batch enrichment is restricted to admins' }, 403)
    }
    if (!fetchDependencies.pinnedFetch) {
      return jsonResponse(request, allowedOrigins, { error: 'Secure event-page egress is not configured' }, 503)
    }

    const client = createClient<Database>(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })
    const existingState = await loadEnrichmentState(client)
    const candidates = await loadCandidates(client, requestedLimit, hackathonIds, existingState, force)
    const results: Array<Record<string, unknown>> = []

    for (const record of candidates) {
      const prior = existingState.get(record.id)
      if (!force && shouldSkip(prior, record)) {
        continue
      }
      results.push(await enrichOne(client, record, prior))
    }

    const counts = {
      processed: results.length,
      succeeded: results.filter((r) => r.status === 'succeeded').length,
      partial: results.filter((r) => r.status === 'partial').length,
      needsReview: results.filter((r) => r.status === 'needs_review').length,
      blocked: results.filter((r) => r.status === 'blocked').length,
      failed: results.filter((r) => r.status === 'failed').length,
      skipped: candidates.length - results.length,
    }
    return jsonResponse(request, allowedOrigins, {
      ok: counts.failed === 0 && counts.blocked === 0,
      caller,
      candidateCount: candidates.length,
      counts,
      results,
    })
  } catch {
    return jsonResponse(request, allowedOrigins, { error: 'Event enrichment request failed' }, 500)
  }
})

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

async function loadEnrichmentState(client: ServiceClient) {
  const map = new Map<string, { status: string; attempted_at: string | null; enriched_at: string | null; attempts: number; error_code: string | null; field_sources: unknown }>()
  const { data, error } = await client
    .from('hackathon_enrichment')
    .select('hackathon_id,status,attempted_at,enriched_at,attempts,error_code,field_sources')
    .limit(2_000)
  if (error) throw new Error('enrichment_state_lookup_failed')
  for (const row of data ?? []) map.set(row.hackathon_id, row)
  return map
}

async function loadCandidates(
  client: ServiceClient,
  limit: number,
  hackathonIds: string[] | null,
  existingState: Map<string, { status: string; attempted_at: string | null; enriched_at: string | null; attempts: number; error_code: string | null }>,
  force: boolean,
): Promise<HackathonRow[]> {
  if (hackathonIds && hackathonIds.length > 0) {
    const { data, error } = await client
      .from('hackathons')
      .select('*')
      .in('id', hackathonIds)
      .eq('event_origin', 'external')
      .eq('publication_status', 'published')
      .or('is_cancelled.is.null,is_cancelled.eq.false')
    if (error) throw new Error('target_hackathon_lookup_failed')
    return ((data ?? []) as HackathonRow[]).filter((row) =>
      force || !shouldSkip(existingState.get(row.id), row),
    )
  }

  const candidates: HackathonRow[] = []
  for (let offset = 0; offset < 2_000 && candidates.length < limit; offset += LIST_PAGE_SIZE) {
    const { data, error } = await client
      .from('hackathons')
      .select('*')
      .eq('event_origin', 'external')
      .eq('publication_status', 'published')
      .or('is_cancelled.is.null,is_cancelled.eq.false')
      .order('created_at', { ascending: true })
      .range(offset, offset + LIST_PAGE_SIZE - 1)
    if (error) throw new Error('hackathon_candidate_lookup_failed')
    const page = (data ?? []) as HackathonRow[]
    for (const row of page) {
      if (
        hasEnrichmentGaps(row) &&
        (force || !shouldSkip(existingState.get(row.id), row))
      ) candidates.push(row)
      if (candidates.length >= limit) break
    }
    if (page.length < LIST_PAGE_SIZE) break
  }
  return candidates
}

function shouldSkip(
  prior: { status: string; attempted_at: string | null; enriched_at: string | null; attempts?: number } | undefined,
  row: HackathonRow,
) {
  return shouldSkipEnrichment(prior, Date.now(), hasEnrichmentGaps(row))
}

function hasEnrichmentGaps(row: HackathonRow): boolean {
  return (
    isBlank(row.description) ||
    isBlank(row.organizer_name) ||
    isBlank(row.organizer_website_url) ||
    isBlank(row.official_event_url) ||
    isBlank(row.registration_url) ||
    isBlank(row.registration_deadline) ||
    isBlank(row.country) ||
    isBlank(row.location) ||
    isBlank(row.mode) ||
    isBlank(row.eligibility) ||
    isBlank(row.registration_start_at) ||
    isBlank(row.event_start_at) ||
    isBlank(row.event_end_at) ||
    isBlank(row.submission_deadline) ||
    !hasArrayValues(row.themes) ||
    !hasArrayValues(row.skills) ||
    !hasArrayValues(row.technologies) ||
    row.team_size_min == null ||
    row.team_size_max == null ||
    row.prize_description == null ||
    (row.registration_url != null && (
      sameHttpsPageUrl(row.registration_url, row.discovery_source_url) ||
      sameHttpsPageUrl(row.registration_url, row.official_event_url) ||
      sameHttpsPageUrl(row.registration_url, row.official_url)
    )) ||
    (row.registration_url != null && row.registration_url_verified_at == null)
  )
}

async function enrichOne(
  client: ServiceClient,
  row: HackathonRow,
  prior?: { status: string; attempted_at: string | null; enriched_at: string | null; attempts: number; error_code: string | null; field_sources: unknown },
): Promise<Record<string, unknown>> {
  const now = new Date().toISOString()
  const pageUrls = choosePageUrls(row)
  const pageUrl = pageUrls[0] ?? null
  const attempts = (prior?.attempts ?? 0) + 1
  await client.from('hackathon_enrichment').upsert({
    hackathon_id: row.id,
    status: 'processing',
    attempts,
    attempted_at: now,
    page_url: pageUrl,
    error_code: null,
    updated_at: now,
  }, { onConflict: 'hackathon_id' })

  if (pageUrls.length === 0) {
    await finishEnrichment(client, row.id, {
      status: 'partial',
      attempts,
      pageUrl: null,
      extracted: {},
      fieldSources: {},
      issues: [{ code: 'event_page_url_missing' }],
      errorCode: null,
    })
    return { id: row.id, title: row.title, status: 'partial', updatedFields: [], issues: ['event_page_url_missing'] }
  }

  try {
    const candidateIssues: EnrichmentIssue[] = []
    let selectedPage: { parsed: URL; facts: EventFacts } | null = null
    let mismatchFacts: EventFacts | null = null
    let mismatchPageUrl: string | null = null
    let lastFetchError: unknown = null

    // Try the event-specific page first, then the registration page, then the source's
    // event-specific record. This stays within the configured exact-host allowlist.
    for (const candidateUrl of pageUrls) {
      try {
        const parsed = validatePageUrl(candidateUrl)
        const html = await fetchSecureSource({
          url: parsed.toString(),
          allowedHosts: [parsed.hostname],
          kind: 'html',
          maxBytes: MAX_HTML_BYTES,
          timeoutMs: 10_000,
          maxAttempts: 1,
          redirectMode: 'allowlisted',
          redirectAllowedHosts: REGISTRATION_REDIRECT_ALLOWED_HOSTS,
        }, fetchDependencies)
        const isDiscoveryPage =
          normalizeUrlForCompare(parsed.toString()) === normalizeUrlForCompare(row.discovery_source_url ?? '')
        const facts = extractEventFacts(html, parsed.toString(), isDiscoveryPage)

        const titleMatches =
          Boolean(facts.title && titlesMatch(row.title, facts.title)) ||
          Boolean(facts.pageTitle && titlesMatch(row.title, facts.pageTitle)) ||
          unstopEventIdentityMatches(
            parsed.toString(),
            row.source_record_id,
            row.official_event_url,
            row.official_url,
            row.registration_url,
          )
        if (!titleMatches) {
          mismatchFacts = facts
          mismatchPageUrl = parsed.toString()
          candidateIssues.push({
            code: 'event_title_mismatch',
            fields: ['title'],
            detail: parsed.hostname,
          })
          continue
        }

        selectedPage = { parsed, facts }
        break
      } catch (error) {
        lastFetchError = error
        const code = error instanceof SafeFetchError ? error.code : 'event_page_fetch_failed'
        const detail = error instanceof SafeFetchError
          ? (error.upstreamCode ?? error.message)
          : 'unexpected_fetch_error'
        let host = 'unknown_host'
        try {
          host = new URL(candidateUrl).hostname
        } catch {
          // The URL validator rejects malformed candidates.
        }
        candidateIssues.push({
          code: 'page_candidate_unavailable',
          detail: `${host}:${code}:${detail}`.slice(0, 240),
        })
      }
    }

    const organizerHomepageUrl =
      (typeof row.organizer_website_url === 'string' ? row.organizer_website_url : null) ??
      selectedPage?.facts.organizerWebsiteUrl ??
      mismatchFacts?.organizerWebsiteUrl ??
      null

    if (organizerHomepageUrl && isTrustedOrganizerWebsite(organizerHomepageUrl) &&
        (!selectedPage || hasCoreEventFactGaps(selectedPage.facts))) {
      try {
        const organizerHomepage = validatePageUrl(organizerHomepageUrl)
        const organizerHtml = await fetchSecureSource({
          url: organizerHomepage.toString(),
          allowedHosts: [organizerHomepage.hostname],
          kind: 'html',
          maxBytes: MAX_HTML_BYTES,
          timeoutMs: 8_000,
          maxAttempts: 1,
          redirectMode: 'same_host',
        }, fetchDependencies)
        const discoveredPages = discoverOrganizerEventLinks(
          organizerHtml, organizerHomepage.toString(), row.title, 4,
        )
        let bestScore = selectedPage ? scoreEventFacts(selectedPage.facts) : -1
        const attemptedPages = new Set(pageUrls.map(normalizeUrlForCompare))

        for (const candidateUrl of discoveredPages) {
          const normalizedCandidate = normalizeUrlForCompare(candidateUrl)
          if (attemptedPages.has(normalizedCandidate)) continue
          attemptedPages.add(normalizedCandidate)
          try {
            const candidatePage = validatePageUrl(candidateUrl)
            if (candidatePage.hostname.toLowerCase() !== organizerHomepage.hostname.toLowerCase()) continue
            const candidateHtml = await fetchSecureSource({
              url: candidatePage.toString(),
              allowedHosts: [candidatePage.hostname],
              kind: 'html',
              maxBytes: MAX_HTML_BYTES,
              timeoutMs: 10_000,
              maxAttempts: 1,
              redirectMode: 'same_host',
            }, fetchDependencies)
            const candidateFacts = extractEventFacts(candidateHtml, candidatePage.toString())
            const titleMatches = Boolean(candidateFacts.title && titlesMatch(row.title, candidateFacts.title)) ||
              Boolean(candidateFacts.pageTitle && titlesMatch(row.title, candidateFacts.pageTitle))
            if (!titleMatches) continue
            const candidateScore = scoreEventFacts(candidateFacts)
            if (candidateScore > bestScore) {
              selectedPage = { parsed: candidatePage, facts: candidateFacts }
              bestScore = candidateScore
            }
          } catch {
            // One unavailable subpage must not discard existing event facts.
          }
        }
      } catch {
        // Organiser discovery is best-effort; existing trusted sources remain usable.
      }
    }

    if (!selectedPage) {
      if (mismatchFacts) {
        await finishEnrichment(client, row.id, {
          status: 'needs_review',
          attempts,
          pageUrl: mismatchPageUrl,
          pageTitle: mismatchFacts.pageTitle,
          extracted: safeFacts(mismatchFacts),
          fieldSources: {},
          issues: candidateIssues,
          errorCode: null,
        })
        return {
          id: row.id,
          title: row.title,
          status: 'needs_review',
          updatedFields: [],
          issues: candidateIssues.map((issue) => issue.code),
        }
      }
      if (lastFetchError) throw lastFetchError
      throw new Error('event_page_fetch_failed')
    }

    const { parsed, facts } = selectedPage
    const issues: EnrichmentIssue[] = [...candidateIssues]
    if (facts.yearsOnPage.length > 1) {
      issues.push({
        code: 'conflicting_years_on_event_page',
        fields: ['event_start_at', 'event_end_at', 'registration_deadline'],
        detail: facts.yearsOnPage.join(','),
      })
    }

    const patch: Record<string, unknown> = {}
    const fieldSources: Record<string, unknown> = {}
    if (
      row.description_source === 'metadata_summary' &&
      facts.description &&
      facts.methods.description &&
      !isBoilerplateDescription(facts.description)
    ) {
      patch.description = facts.description
      patch.description_source = 'enriched_page'
      fieldSources.description = sourceEvidence(parsed.toString(), facts.methods.description)
    } else {
      applyTextField(patch, fieldSources, 'description', row.description, facts.description, facts.methods.description, parsed.toString())
      if (typeof patch.description === 'string') patch.description_source = 'enriched_page'
    }
    applyTextField(patch, fieldSources, 'organizer_name', row.organizer_name, facts.organizerName, facts.methods.organizerName, parsed.toString(), true)
    applyTextField(patch, fieldSources, 'organizer_website_url', row.organizer_website_url, facts.organizerWebsiteUrl, facts.methods.organizerWebsiteUrl, parsed.toString())
    applyTextField(patch, fieldSources, 'official_event_url', row.official_event_url, facts.canonicalUrl, facts.methods.canonicalUrl, parsed.toString())
    const currentRegistrationIsEventPage = Boolean(
      row.registration_url &&
      (
        sameHttpsPageUrl(row.registration_url, row.official_event_url) ||
        sameHttpsPageUrl(row.registration_url, row.official_url)
      )
    )
    const extractedRegistrationUrl = facts.registrationUrl
    if (
      currentRegistrationIsEventPage &&
      extractedRegistrationUrl &&
      facts.methods.registrationUrl &&
      !isGenericAccountRegistrationUrl(extractedRegistrationUrl) &&
      !sameHttpsPageUrl(row.registration_url, extractedRegistrationUrl)
    ) {
      // Curated sources may provide the event page in both URL columns.
      // When the fetched, title-matched event page exposes a distinct registration
      // anchor/Offer URL, promote that evidenced destination without overwriting
      // an independently supplied registration URL.
      patch.registration_url = extractedRegistrationUrl
      fieldSources.registration_url = sourceEvidence(parsed.toString(), facts.methods.registrationUrl)
    } else {
      applyTextField(patch, fieldSources, 'registration_url', row.registration_url, facts.registrationUrl, facts.methods.registrationUrl, parsed.toString(), false, true, pageUrl)
    }
    applyTextField(patch, fieldSources, 'eligibility', row.eligibility, facts.eligibility, facts.methods.eligibility, parsed.toString())
    applyTextField(patch, fieldSources, 'location', row.location, facts.location, facts.methods.location, parsed.toString())
    applyTextField(patch, fieldSources, 'country', row.country, facts.country, facts.methods.country, parsed.toString())
    applyTextField(patch, fieldSources, 'mode', row.mode, facts.mode, facts.methods.mode, parsed.toString())
    const datesAreConsistent = !issues.some((issue) => issue.code === 'conflicting_years_on_event_page')
    applyTextField(patch, fieldSources, 'event_start_at', row.event_start_at, facts.eventStartAt, facts.methods.eventStartAt, parsed.toString(), false, false, undefined, datesAreConsistent)
    applyTextField(patch, fieldSources, 'event_end_at', row.event_end_at, facts.eventEndAt, facts.methods.eventEndAt, parsed.toString(), false, false, undefined, datesAreConsistent)
    applyTextField(patch, fieldSources, 'registration_start_at', row.registration_start_at, facts.registrationStartAt, facts.methods.registrationStartAt, parsed.toString())
    applyTextField(patch, fieldSources, 'registration_deadline', row.registration_deadline, facts.registrationDeadline, facts.methods.registrationDeadline, parsed.toString(), false, false, undefined, datesAreConsistent)

    if (row.team_size_min == null && facts.teamSizeMin != null) {
      patch.team_size_min = facts.teamSizeMin
      fieldSources.team_size_min = sourceEvidence(parsed.toString(), facts.methods.teamSizeMin)
    }
    if (row.team_size_max == null && facts.teamSizeMax != null) {
      patch.team_size_max = facts.teamSizeMax
      fieldSources.team_size_max = sourceEvidence(parsed.toString(), facts.methods.teamSizeMax)
    }
    if (!hasArrayValues(row.themes) && facts.themes.length > 0) {
      patch.themes = facts.themes.slice(0, 20)
      fieldSources.themes = sourceEvidence(parsed.toString(), facts.methods.themes)
    }
    if (!hasArrayValues(row.skills) && facts.skills.length > 0) {
      patch.skills = facts.skills.slice(0, 20)
      fieldSources.skills = sourceEvidence(parsed.toString(), facts.methods.skills)
    }
    if (!hasArrayValues(row.technologies) && facts.technologies.length > 0) {
      patch.technologies = facts.technologies.slice(0, 20)
      fieldSources.technologies = sourceEvidence(parsed.toString(), facts.methods.technologies)
    }
    if (row.prize_description == null && facts.prizeDescription) {
      patch.prize_description = facts.prizeDescription
      fieldSources.prize_description = sourceEvidence(parsed.toString(), facts.methods.prizeDescription)
    }
    if (row.prize_amount == null && facts.prizeAmount != null) {
      patch.prize_amount = facts.prizeAmount
      fieldSources.prize_amount = sourceEvidence(parsed.toString(), facts.methods.prizeAmount)
    }
    if (row.currency == null && facts.currency) {
      patch.currency = facts.currency
      fieldSources.currency = sourceEvidence(parsed.toString(), facts.methods.currency)
    }
    if (row.mode == null && facts.mode) {
      patch.mode = facts.mode
      fieldSources.mode = sourceEvidence(parsed.toString(), facts.methods.mode)
    }
    const eventPageUrls = [parsed.toString(), row.official_event_url, row.official_url]
    const proposedRegistrationUrl =
      typeof patch.registration_url === 'string' ? patch.registration_url : row.registration_url
    if (
      proposedRegistrationUrl &&
      eventPageUrls.some((eventPageUrl) => sameHttpsPageUrl(proposedRegistrationUrl, eventPageUrl))
    ) {
      patch.registration_url = null
      fieldSources.registration_url = sourceEvidence(parsed.toString(), 'event_page_not_registration_destination')
    }
    let finalRegistrationUrl = Object.prototype.hasOwnProperty.call(patch, 'registration_url')
      ? (typeof patch.registration_url === 'string' ? patch.registration_url : null)
      : row.registration_url
    let registrationUrlChanged = !sameHttpsPageUrl(row.registration_url, finalRegistrationUrl)
    let fetchedRegistrationPageUrl: string | null = (
      finalRegistrationUrl &&
      facts.registrationUrl &&
      sameHttpsPageUrl(facts.registrationUrl, finalRegistrationUrl) &&
      registrationUrlMatchesFetchedPage(
        finalRegistrationUrl,
        parsed.toString(),
        row.discovery_source_url,
        eventPageUrls,
      )
    ) ? parsed.toString() : null
    const storedRegistrationVerifiedAt =
      typeof row.registration_url_verified_at === 'string' ? row.registration_url_verified_at : null
    const existingRegistrationVerifiedAt =
      finalRegistrationUrl && eventPageUrls.some((eventPageUrl) => sameHttpsPageUrl(finalRegistrationUrl, eventPageUrl))
        ? null
        : storedRegistrationVerifiedAt
    const registrationCandidates = [...new Set([
      ...(finalRegistrationUrl ? [finalRegistrationUrl] : []),
      ...facts.registrationUrlCandidates,
    ])].filter((candidate) =>
      !isGenericAccountRegistrationUrl(candidate) &&
      !sameHttpsPageUrl(candidate, row.discovery_source_url) &&
      !eventPageUrls.some((eventPageUrl) => sameHttpsPageUrl(candidate, eventPageUrl))
    ).slice(0, 5)
    const mayNeedRegistrationFetch = Boolean(
      registrationCandidates.length > 0 &&
      !fetchedRegistrationPageUrl &&
      (registrationUrlChanged || !existingRegistrationVerifiedAt || hasRegistrationUrlGap(row))
    )

    if (mayNeedRegistrationFetch) {
      for (const registrationCandidate of registrationCandidates) {
        try {
          const registrationPage = validatePageUrl(registrationCandidate)
          let resolvedDestinationUrl = registrationPage.toString()
          const registrationHtml = await fetchSecureSource({
            url: registrationPage.toString(),
            allowedHosts: [registrationPage.hostname],
            kind: 'html',
            maxBytes: MAX_HTML_BYTES,
            timeoutMs: 10_000,
            maxAttempts: 1,
            redirectMode: 'allowlisted',
            redirectAllowedHosts: REGISTRATION_REDIRECT_ALLOWED_HOSTS,
            onResolvedUrl: (value) => { resolvedDestinationUrl = value },
          }, fetchDependencies)
          const registrationFacts = extractEventFacts(registrationHtml, resolvedDestinationUrl)
          const destinationIsEventPage = eventPageUrls.some((eventPageUrl) =>
            sameHttpsPageUrl(resolvedDestinationUrl, eventPageUrl)
          )
          const titleMatches = Boolean(
            registrationFacts.title && titlesMatch(row.title, registrationFacts.title)
          ) || unstopEventIdentityMatches(
            resolvedDestinationUrl,
            row.source_record_id,
            row.official_event_url,
            row.official_url,
            registrationCandidate,
          )

          if (titleMatches && !destinationIsEventPage && !isGenericAccountRegistrationUrl(resolvedDestinationUrl)) {
            finalRegistrationUrl = resolvedDestinationUrl
            registrationUrlChanged = !sameHttpsPageUrl(row.registration_url, finalRegistrationUrl)
            if (registrationUrlChanged) {
              patch.registration_url = finalRegistrationUrl
              fieldSources.registration_url = {
                ...sourceEvidence(parsed.toString(), 'verified_registration_destination'),
                originalUrl: registrationCandidate,
                destinationUrl: finalRegistrationUrl,
              }
            }
            fetchedRegistrationPageUrl = resolvedDestinationUrl
            break
          }

          issues.push({
            code: 'registration_page_title_mismatch',
            fields: ['registration_url'],
            detail: new URL(resolvedDestinationUrl).hostname,
          })
        } catch (error) {
          const code = error instanceof SafeFetchError ? error.code : 'registration_page_fetch_failed'
          const detail = error instanceof SafeFetchError ? (error.upstreamCode ?? error.message) : 'unexpected_fetch_error'
          let host = 'unknown_host'
          try { host = new URL(registrationCandidate).hostname } catch { /* invalid URL */ }
          issues.push({
            code: 'registration_page_unavailable',
            detail: `${host}:${code}:${detail}`.slice(0, 240),
          })
        }
      }
    }

    const resolvedRegistrationVerifiedAt = resolveRegistrationUrlVerifiedAt({
      currentRegistrationUrl: row.registration_url,
      finalRegistrationUrl,
      currentVerifiedAt: existingRegistrationVerifiedAt,
      fetchedRegistrationPageUrl,
      discoverySourceUrl: row.discovery_source_url,
      eventPageUrls,
      now,
    })
    if (resolvedRegistrationVerifiedAt !== existingRegistrationVerifiedAt || registrationUrlChanged) {
      patch.registration_url_verified_at = resolvedRegistrationVerifiedAt
      if (resolvedRegistrationVerifiedAt && fetchedRegistrationPageUrl) {
        fieldSources.registration_url_verified_at = sourceEvidence(
          fetchedRegistrationPageUrl,
          'http_200_title_match',
        )
      } else {
        delete fieldSources.registration_url_verified_at
      }
    }

    // Descriptive enrichment and destination verification are separate outcomes.
    // Never call an event fully enriched when its registration link is missing or
    // was not fetched and matched to this event.
    if (!finalRegistrationUrl || !resolvedRegistrationVerifiedAt) {
      issues.push({
        code: 'registration_destination_unverified',
        fields: ['registration_url'],
        detail: finalRegistrationUrl ? 'destination_not_verified' : 'destination_missing',
      })
    }

    // A manual source marker is an explicit, field-level override. Keep those
    // values even when an event page later exposes a conflicting or stale value.
    for (const field of Object.keys(patch)) {
      if (isManualFieldOverride(prior?.field_sources, field)) delete patch[field]
    }
    if (isManualFieldOverride(prior?.field_sources, 'description')) {
      delete patch.description_source
    }
    if (isManualFieldOverride(prior?.field_sources, 'registration_url')) {
      delete patch.registration_url_verified_at
    }

    if (Object.keys(patch).length > 0) {
      patch.last_updated_at = now
      const { error } = await client.from('hackathons').update(patch as Database['public']['Tables']['hackathons']['Update']).eq('id', row.id)
      if (error) throw new Error('hackathon_enrichment_update_failed')
    }

    const requiresReview = issues.some((issue) =>
      issue.code === 'event_title_mismatch' || issue.code === 'conflicting_years_on_event_page'
    )
    const status = requiresReview
      ? 'needs_review'
      : Object.keys(patch).length > 0 && issues.length === 0
        ? 'succeeded'
        : 'partial'
    await finishEnrichment(client, row.id, {
      status,
      attempts,
      pageUrl: parsed.toString(),
      pageTitle: facts.pageTitle,
      extracted: safeFacts(facts),
      fieldSources,
      issues,
      errorCode: null,
    })
    return {
      id: row.id,
      title: row.title,
      status,
      updatedFields: Object.keys(patch).filter((key) => key !== 'last_updated_at'),
      issues: issues.map((issue) => issue.code),
    }
  } catch (error) {
    const code = error instanceof SafeFetchError ? error.code : 'event_page_fetch_failed'
    const safeDetail = error instanceof SafeFetchError ? (error.upstreamCode ?? error.message) : 'unexpected_fetch_error'
    const accessDenied = code === 'http_status' && /^source_upstream_status_(401|403|406|410|451)$/.test(safeDetail)
    const status = code === 'blocked_host' || code === 'redirect' || accessDenied ? 'blocked' : 'failed'
    await finishEnrichment(client, row.id, {
      status,
      attempts,
      pageUrl,
      extracted: {},
      fieldSources: {},
      issues: [{ code, detail: safeDetail }],
      errorCode: code + ':' + safeDetail.slice(0, 80),
    })
    return { id: row.id, title: row.title, status, updatedFields: [], issues: [code] }
  }
}

function isTrustedOrganizerWebsite(value: string): boolean {
  const excludedHosts = [
    'hackalendar.com', 'brabble.ai', 'devpost.com', 'devfolio.co', 'unstop.com',
    'hack2skill.com', 'hack2skill.in', 'lu.ma', 'luma.com', 'ethglobal.com',
    'mlh.io', 'agorize.com', 'apartresearch.com', 'eventbrite.com',
    'linkedin.com', 'facebook.com', 'instagram.com', 'x.com', 'twitter.com',
    'discord.com', 'github.com', 'whatsapp.com', 'wa.me', 'telegram.org',
  ]
  try {
    const url = new URL(value)
    const hostname = url.hostname.toLowerCase()
    return url.protocol === 'https:' &&
      !excludedHosts.some((host) => hostname === host || hostname.endsWith('.' + host))
  } catch { return false }
}

function hasCoreEventFactGaps(facts: EventFacts): boolean {
  return !facts.description || !facts.eligibility ||
    facts.teamSizeMin == null || facts.teamSizeMax == null ||
    !facts.prizeDescription ||
    (!facts.registrationDeadline && !facts.eventStartAt)
}

function scoreEventFacts(facts: EventFacts): number {
  return [
    facts.description ? 2 : 0,
    facts.organizerName ? 1 : 0,
    facts.eligibility ? 2 : 0,
    facts.teamSizeMin != null && facts.teamSizeMax != null ? 1 : 0,
    facts.prizeDescription ? 2 : 0,
    facts.registrationDeadline ? 2 : 0,
    facts.eventStartAt ? 1 : 0,
    facts.eventEndAt ? 1 : 0,
    facts.mode ? 1 : 0,
    facts.location ? 1 : 0,
    facts.themes.length ? 1 : 0,
    facts.skills.length ? 1 : 0,
    facts.technologies.length ? 1 : 0,
  ].reduce((total, score) => total + score, 0)
}

function choosePageUrls(row: HackathonRow): string[] {
  const organizerHomepage = typeof row.organizer_website_url === 'string' && isTrustedOrganizerWebsite(row.organizer_website_url)
    ? row.organizer_website_url
    : null
  const sourceCandidates = [row.official_event_url, row.official_url, row.registration_url, row.discovery_source_url, organizerHomepage]
  const candidates: string[] = []
  for (const value of sourceCandidates) {
    if (typeof value !== 'string' || !value.trim()) continue
    const alternate = unstopEventPageUrl(value.trim())
    if (alternate) candidates.push(alternate)
    candidates.push(value.trim())
  }

  const seen = new Set<string>()
  const result: string[] = []
  for (const value of candidates) {
    const normalized = normalizeUrlForCompare(value)
    if (seen.has(normalized)) continue
    seen.add(normalized)
    result.push(value)
    if (result.length >= 6) break
  }
  return result
}

function validatePageUrl(value: string): URL {
  const parsed = new URL(value)
  return validateSourceUrl(parsed.toString(), [parsed.hostname])
}

function applyTextField(
  patch: Record<string, unknown>,
  fieldSources: Record<string, unknown>,
  field: string,
  current: unknown,
  candidate: string | null,
  method: string | undefined,
  url: string,
  replaceIfSamePage = false,
  replaceRegistrationPage = false,
  originalPageUrl?: string,
  allowDate = true,
) {
  if (!candidate || !method) return
  const currentText = typeof current === 'string' ? current.trim() : ''
  let shouldSet = current == null || currentText === ''
  if (replaceIfSamePage && currentText.toLowerCase() === candidate.toLowerCase()) shouldSet = false
  if (
    replaceRegistrationPage &&
    currentText &&
    originalPageUrl &&
    normalizeUrlForCompare(currentText) === normalizeUrlForCompare(originalPageUrl) &&
    normalizeUrlForCompare(candidate) !== normalizeUrlForCompare(originalPageUrl)
  ) {
    shouldSet = true
  }
  if (field === 'event_start_at' || field === 'event_end_at' || field === 'registration_start_at' || field === 'registration_deadline') {
    if (!allowDate) return
  }
  if (!shouldSet) return
  patch[field] = candidate
  fieldSources[field] = sourceEvidence(url, method)
}

function sourceEvidence(url: string, method?: string) {
  return { url, method: method ?? 'event_page', retrievedAt: new Date().toISOString() }
}

async function finishEnrichment(
  client: ServiceClient,
  hackathonId: string,
  input: {
    status: EnrichmentStatus
    attempts: number
    pageUrl: string | null
    pageTitle?: string | null
    extracted: Record<string, unknown>
    fieldSources: Record<string, unknown>
    issues: EnrichmentIssue[]
    errorCode: string | null
  },
) {
  const now = new Date().toISOString()
  const { data: previous, error: previousError } = await client
    .from('hackathon_enrichment')
    .select('field_sources')
    .eq('hackathon_id', hackathonId)
    .maybeSingle()
  if (previousError) throw new Error('enrichment_source_lookup_failed')
  const fieldSources = mergeFieldSourcesPreservingManual(previous?.field_sources, input.fieldSources)
  const { error } = await client.from('hackathon_enrichment').upsert({
    hackathon_id: hackathonId,
    status: input.status,
    attempts: input.attempts,
    attempted_at: now,
    enriched_at: input.status === 'succeeded' ? now : null,
    page_url: input.pageUrl,
    page_title: input.pageTitle ?? null,
    extracted_fields: input.extracted as Exclude<Json, null>,
    field_sources: fieldSources as Exclude<Json, null>,
    issues: input.issues,
    error_code: input.errorCode,
    updated_at: now,
  }, { onConflict: 'hackathon_id' })
  if (error) throw new Error('enrichment_audit_write_failed')
}

function extractEventFacts(html: string, pageUrl: string, isDiscoveryPage = false): EventFacts {
  const pageTitle = cleanText(readTagText(html, 'title'))
  const rawMetaDescription = readMeta(html, 'description') ??
    readMeta(html, 'og:description') ??
    readMeta(html, 'twitter:description')
  const metaDescription = rawMetaDescription && !isBoilerplateDescription(rawMetaDescription)
    ? rawMetaDescription
    : null
  const metaTitle = readMeta(html, 'og:title') ?? pageTitle
  const jsonLd = findEventJsonLd(html)
  const event = jsonLd?.event ?? null
  const eventName = readString(event?.name)
  const eventDescription = readString(event?.description)
  const organizerObject = firstObject(event?.organizer)
  const organizerName = readString(event?.organizer) ?? readString(organizerObject?.name)
  const structuredOrganizerUrl = safePageLink(
    readString(organizerObject?.url) ?? readStringArray(organizerObject?.sameAs)[0] ?? null,
    pageUrl,
  )
  const place = firstObject(event?.location)
  const address = firstObject(place?.address)
  const location =
    readString(place?.name) ??
    readString(address?.streetAddress) ??
    readString(event?.location)
  const country = readString(address?.addressCountry) ?? readString(place?.addressCountry)
  const canonicalHref = readLinkRel(html, 'canonical')
  const ogUrl = readMeta(html, 'og:url')
  const pageCanonicalUrl = safePageLink(canonicalHref ?? ogUrl, pageUrl)
  const jsonEventUrl = safePageLink(readString(event?.url), pageUrl)
  const pageText = htmlToText(html).slice(0, MAX_PAGE_TEXT)
  const bodyDescription = extractEventDescription(html, !isDiscoveryPage)
  const detailText = [pageTitle, metaTitle, metaDescription, pageText].filter((part): part is string => Boolean(part)).join(' ')
  const description = eventDescription ?? bodyDescription ?? metaDescription
  const jsonStart = readString(event?.startDate)
  const jsonEnd = readString(event?.endDate)
  const eventStartAt = normalizeIsoDate(jsonStart)
  const eventEndAt = normalizeIsoDate(jsonEnd)
  const pageYears = extractEventYears(detailText, eventStartAt, eventEndAt)
  const dateYears = pageYears
  const team = extractTeamSize(detailText)
  const prize = extractPrizeFromText(detailText) ?? { description: null, amount: null, currency: null }
  const links = extractLinks(html, pageUrl)
  // A directory page is discovery provenance, never the registration destination.
  const registrationLinks = isDiscoveryPage ? [] : links.filter((link) =>
    (
      /\b(register|registration|apply now|application|join hackathon|sign up)\b/i.test(link.text) ||
      /\bregistration\s+link\b/i.test(link.context)
    ) && !isGenericAccountRegistrationUrl(link.href)
  )
  const offer = firstObject(event?.offers)
  const rawOfferUrl = safePageLink(readString(offer?.url), pageUrl)
  const offerUrl = rawOfferUrl && !isGenericAccountRegistrationUrl(rawOfferUrl) ? rawOfferUrl : null
  const registrationUrlCandidates = [...new Set([
    ...registrationLinks.map((link) => link.href),
    ...(offerUrl ? [offerUrl] : []),
  ])].slice(0, 8)
  const registration = registrationLinks[0]
  const organizerWebsite = links.find((link) =>
    /\b(organizer website|organiser website|official website|visit website|website|homepage|official site)\b/i.test(link.text) &&
    isLikelyOrganizerWebsite(link.href, pageUrl),
  )
  const structuredOrganizerWebsite = structuredOrganizerUrl && isLikelyOrganizerWebsite(structuredOrganizerUrl, pageUrl)
    ? structuredOrganizerUrl
    : null
  const externalEventLink = links.find((link) =>
    /\b(official event|official hackathon|event page|hackathon page)\b/i.test(link.text) &&
    isExternalPageUrl(link.href, pageUrl),
  )
  const canonicalUrl = isDiscoveryPage
    ? [jsonEventUrl, externalEventLink?.href ?? null].find((value) => value && isExternalPageUrl(value, pageUrl)) ?? null
    : pageCanonicalUrl ?? jsonEventUrl ?? externalEventLink?.href ?? null
  const eventMode = normalizeMode(readString(event?.eventAttendanceMode), detailText)
  const structuredKeywords = readStringArray(event?.keywords)
  const metaKeywords = readStringArrayFromText(readMeta(html, 'keywords'))
  const keywords = structuredKeywords.length > 0 ? structuredKeywords : metaKeywords
  const themes = keywords.length > 0 ? keywords : extractLabeledItems(detailText, /\b(?:themes?|tracks?|focus areas?)\s*[:\-–]\s*([^.!?]{3,350})/i)
  const skills = extractLabeledItems(detailText, /\b(?:required skills|skills required|skills)\s*[:\-–]\s*([^.!?]{3,350})/i)
  const technologies = extractLabeledItems(detailText, /\b(?:technology stack|tech stack|tools and technologies|technologies used|technologies required|tools used)\s*[:\-–]\s*([^.!?]{3,350})/i)
  const audience = firstObject(event?.audience)
  const eligibility = readString(event?.audience) ?? readString(audience?.audienceType) ?? extractEligibility(detailText)
  const jsonRegistrationStartAt = normalizeIsoDate(readString(offer?.validFrom) ?? readString(offer?.availabilityStarts))
  const jsonRegistrationDeadline = normalizeIsoDate(readString(offer?.validThrough) ?? readString(offer?.availabilityEnds))
  const registrationStartAt = jsonRegistrationStartAt
  const registrationDeadline = jsonRegistrationDeadline ?? extractRegistrationDeadline(detailText)
  const methods: Record<string, string> = {}
  if (description) {
    methods.description = eventDescription
      ? 'jsonld.description'
      : bodyDescription
        ? 'page_text.main_paragraphs'
        : 'meta.description'
  }
  if (organizerName) methods.organizerName = 'jsonld.organizer'
  if (organizerWebsite || structuredOrganizerWebsite) {
    methods.organizerWebsiteUrl = structuredOrganizerWebsite ? 'jsonld.organizer.url' : 'event_page.organizer_link'
  }
  if (canonicalUrl) {
    methods.canonicalUrl = isDiscoveryPage
      ? (jsonEventUrl ? 'jsonld.event.url' : 'event_page.official_event_link')
      : canonicalHref ? 'link[rel=canonical]' : ogUrl ? 'og:url' : 'jsonld.url'
  }
  if (registrationUrlCandidates.length > 0) methods.registrationUrl = registration ? 'event_page.registration_anchor' : 'jsonld.offers.url'
  if (eventMode) methods.mode = jsonLd ? 'jsonld.eventAttendanceMode' : 'page_text'
  if (location) methods.location = 'jsonld.location'
  if (country) methods.country = 'jsonld.addressCountry'
  if (themes.length > 0) methods.themes = keywords.length > 0 ? 'jsonld.keywords_or_meta' : 'page_text.themes'
  if (skills.length > 0) methods.skills = 'page_text.skills'
  if (technologies.length > 0) methods.technologies = 'page_text.technologies'
  if (eligibility) methods.eligibility = (readString(event?.audience) || readString(audience?.audienceType)) ? 'jsonld.audience' : 'page_text.eligibility'
  if (team.min != null) methods.teamSizeMin = 'page_text.team_size'
  if (team.max != null) methods.teamSizeMax = 'page_text.team_size'
  if (prize.description) methods.prizeDescription = 'page_text.prize'
  if (prize.amount != null) methods.prizeAmount = 'page_text.prize'
  if (prize.currency) methods.currency = 'page_text.prize'
  if (eventStartAt) methods.eventStartAt = 'jsonld.startDate'
  if (eventEndAt) methods.eventEndAt = 'jsonld.endDate'
  if (registrationStartAt) methods.registrationStartAt = 'jsonld.offers.validFrom'
  if (registrationDeadline) methods.registrationDeadline = jsonRegistrationDeadline ? 'jsonld.offers.validThrough' : 'page_text.registration_deadline'
  return {
    pageTitle: pageTitle ?? metaTitle ?? null,
    title: eventName ?? metaTitle ?? null,
    description,
    organizerName: organizerName ?? null,
    organizerWebsiteUrl: structuredOrganizerWebsite ?? (organizerWebsite ? safePageLink(organizerWebsite.href, pageUrl) : null),
    canonicalUrl,
    registrationUrl: registrationUrlCandidates[0] ?? null,
    registrationUrlCandidates,
    mode: eventMode,
    location: location ?? null,
    country: country ?? null,
    themes,
    skills,
    technologies,
    eligibility: eligibility ?? null,
    teamSizeMin: team.min ?? null,
    teamSizeMax: team.max ?? null,
    prizeDescription: prize.description ?? null,
    prizeAmount: prize.amount ?? null,
    currency: prize.currency ?? null,
    eventStartAt,
    eventEndAt,
    registrationStartAt,
    registrationDeadline,
    yearsOnPage: dateYears,
    methods,
  }
}

function extractLabeledItems(text: string, pattern: RegExp): string[] {
  const match = text.match(pattern)
  const value = match?.[1] ? cleanText(match[1]) : null
  if (!value) return []
  return value
    .split(/[,;|•]|\s+(?:and|or)\s+/i)
    .map((item) => item.replace(/^[\s:–—-]+|[\s.]+$/g, '').trim())
    .filter((item) => item.length > 1 && item.length <= 80)
    .slice(0, 20)
}

function extractEligibility(text: string): string | null {
  const patterns = [
    /\b(?:eligibility|eligible participants|who can apply|who can participate)\s*[:\-–]?\s*([^.!?]{12,600}[.!?]?)/i,
    /\bopen to\s+([^.!?]{12,600}[.!?]?)/i,
  ]
  for (const pattern of patterns) {
    const match = text.match(pattern)
    const candidate = match?.[0] ? cleanText(match[0]) : null
    if (candidate) return candidate.slice(0, 1_000)
  }
  return null
}

function extractEventYears(text: string, startAt: string | null, endAt: string | null): number[] {
  const years = new Set<number>()
  for (const dateValue of [startAt, endAt]) {
    if (!dateValue) continue
    const year = new Date(dateValue).getUTCFullYear()
    if (Number.isInteger(year) && year >= 2000 && year <= 2100) years.add(year)
  }

  const explicitDatePattern = /\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+\d{1,2}(?:st|nd|rd|th)?[,]?\s+20\d{2}\b|\b(?:mon|tue|wed|thu|fri|sat|sun)(?:day)?\s+\d{1,2}\s+(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+20\d{2}\b|\b\d{1,2}[./-]\d{1,2}[./-]20\d{2}\b/gi
  for (const match of text.matchAll(explicitDatePattern)) {
    const matchStart = match.index ?? 0
    const prefix = text.slice(Math.max(0, matchStart - 50), matchStart)
    if (/(?:clos(?:e|es|ed|ing)|deadline|registration|register|application|apply)\b[^.!?]{0,45}$/i.test(prefix)) {
      continue
    }
    const year = Number(match[0].match(/20\d{2}/)?.[0])
    if (Number.isInteger(year)) years.add(year)
  }

  const contextPattern = /\b(?:event\s+dates?|event\s+schedule|hackathon\s+dates?|takes place|event runs)\b[^.!?]{0,120}\b(20\d{2})\b/gi
  for (const match of text.matchAll(contextPattern)) {
    const year = Number(match[1])
    if (Number.isInteger(year)) years.add(year)
  }
  return [...years].sort((a, b) => a - b)
}

function extractRegistrationDeadline(text: string): string | null {
  const month = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)'
  const weekday = '(?:(?:mon|tue|wed|thu|fri|sat|sun)(?:day)?\\s+)?'
  const patterns = [
    new RegExp('\\b(?:closes?|deadline|register(?:ation)? by|apply by|applications? (?:close|end)|registration closes?)\\s*(?:(?:on|by|:)\\s*)?(' + weekday + '\\d{1,2}\\s+' + month + '\\s+20\\d{2})\\b', 'i'),
    new RegExp('\\b(?:closes?|deadline|register(?:ation)? by|apply by|applications? (?:close|end)|registration closes?)\\s*(?:(?:on|by|:)\\s*)?(' + month + '\\s+\\d{1,2}(?:,)?\\s+20\\d{2})\\b', 'i'),
    new RegExp('\\b(?:closes?|deadline|register(?:ation)? by|apply by|applications? (?:close|end)|registration closes?)\\s*(?:(?:on|by|:)\\s*)?(20\\d{2}-\\d{2}-\\d{2})\\b', 'i'),
  ]
  for (const pattern of patterns) {
    const match = text.match(pattern)
    const value = match?.[1]?.trim()
    const normalized = value ? normalizeIsoDate(value) : null
    if (normalized) return normalized
  }
  return null
}

function isExternalPageUrl(value: string, pageUrl: string): boolean {
  try {
    return new URL(value).hostname.toLowerCase() !== new URL(pageUrl).hostname.toLowerCase()
  } catch {
    return false
  }
}

function isLikelyOrganizerWebsite(value: string, pageUrl: string): boolean {
  const platformHosts = [
    'hackalendar.com', 'brabble.ai', 'devpost.com', 'devfolio.co', 'unstop.com',
    'hack2skill.com', 'hack2skill.in', 'lu.ma', 'luma.com', 'ethglobal.com',
    'mlh.io', 'agorize.com', 'apartresearch.com', 'eventbrite.com',
    'linkedin.com', 'facebook.com', 'instagram.com', 'x.com', 'twitter.com',
    'discord.com', 'github.com', 'whatsapp.com', 'wa.me', 'telegram.org',
  ]
  try {
    const hostname = new URL(value).hostname.toLowerCase()
    if (hostname === new URL(pageUrl).hostname.toLowerCase()) return false
    return isTrustedOrganizerWebsite(value) &&
      !platformHosts.some((host) => hostname === host || hostname.endsWith('.' + host))
  } catch {
    return false
  }
}

function findEventJsonLd(html: string): { event: Record<string, unknown> | null } | null {
  const scripts = html.match(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/gi) ?? []
  const candidates: Record<string, unknown>[] = []
  for (const script of scripts) {
    const body = script.replace(/^<script\b[^>]*>/i, '').replace(/<\/script>$/i, '').trim()
    try {
      const data = JSON.parse(body)
      collectEventObjects(data, candidates)
    } catch {
      continue
    }
  }
  const event = candidates.find((candidate) => readString(candidate.name) && readString(candidate.description)) ??
    candidates.find((candidate) => readString(candidate.name)) ?? null
  return event ? { event } : null
}

function collectEventObjects(value: unknown, output: Record<string, unknown>[], depth = 0) {
  if (depth > 8 || value == null) return
  if (Array.isArray(value)) {
    for (const item of value) collectEventObjects(item, output, depth + 1)
    return
  }
  if (!isRecord(value)) return
  const type = value['@type']
  const types = Array.isArray(type) ? type.map(String) : [String(type ?? '')]
  if (types.some((item) => /event|hackathon|competition/i.test(item))) output.push(value)
  for (const [key, child] of Object.entries(value)) {
    if (key === '@context') continue
    collectEventObjects(child, output, depth + 1)
  }
}

function extractTeamSize(text: string): { min?: number; max?: number } {
  const patterns = [
    /\bteam\s*(?:size|of|required|must\s+consist\s+of|should\s+consist\s+of)\s*[:-]?\s*(\d{1,2})\s*(?:-|–|—|to)\s*(\d{1,2})\s*(?:members|people|participants)?/i,
    /\bteams?\s+of\s+(\d{1,2})\s*(?:-|–|—|to)\s*(\d{1,2})\s*(?:members|people|participants)?/i,
    /\bteam\s+required\s*:\s*(\d{1,2})\s*(?:-|–|—|to)\s*(\d{1,2})\s*members/i,
  ]
  for (const pattern of patterns) {
    const match = text.match(pattern)
    if (!match) continue
    const min = Number(match[1])
    const max = Number(match[2])
    if (min >= 1 && max >= min && max <= 100) return { min, max }
  }
  return {}
}

function extractLinks(html: string, pageUrl: string) {
  const links: Array<{ href: string; text: string; context: string }> = []
  const pattern = /<a\b[^>]*>[\s\S]*?<\/a>/gi
  let match: RegExpExecArray | null
  while ((match = pattern.exec(html)) !== null) {
    const tag = match[0]
    const href = readAttribute(tag.slice(0, tag.indexOf('>') + 1), 'href')
    if (!href) continue
    const safe = safePageLink(href, pageUrl)
    if (!safe) continue
    const text = cleanText(tag.replace(/<[^>]*>/g, '')) ?? ''
    const context = cleanText(html.slice(Math.max(0, match.index - 100), match.index)) ?? ''
    links.push({ href: safe, text, context })
  }
  return links
}

function safePageLink(value: string | null, pageUrl: string): string | null {
  if (!value) return null
  try {
    const url = new URL(value, pageUrl)
    if (url.protocol !== 'https:' || url.username || url.password || isSensitiveQuery(url)) return null
    if (url.port && url.port !== '443') return null
    url.hash = ''
    return url.toString()
  } catch {
    return null
  }
}

function isSensitiveQuery(url: URL) {
  return [...url.searchParams.keys()].some((key) =>
    /(?:api[_-]?key|access[_-]?token|auth(?:orization)?(?:[_-]?token)?|client[_-]?secret|oauth[_-]?token|password|secret|signature|token)/i.test(key),
  )
}

function readMeta(html: string, name: string): string | null {
  const tags = html.match(/<meta\b[^>]*>/gi) ?? []
  for (const tag of tags) {
    const key = readAttribute(tag, 'name') ?? readAttribute(tag, 'property')
    if (key?.toLowerCase() === name.toLowerCase()) {
      const content = readAttribute(tag, 'content')
      if (content) return cleanText(content)
    }
  }
  return null
}

function readLinkRel(html: string, rel: string): string | null {
  const tags = html.match(/<link\b[^>]*>/gi) ?? []
  for (const tag of tags) {
    if ((readAttribute(tag, 'rel') ?? '').toLowerCase().split(/\s+/).includes(rel.toLowerCase())) {
      return readAttribute(tag, 'href')
    }
  }
  return null
}

function readAttribute(tag: string, name: string): string | null {
  const pattern = new RegExp("(?:^|\\s)" + name + "\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s>]+))", "i")
  const match = tag.match(pattern)
  return match ? decodeEntities(match[1] ?? match[2] ?? match[3] ?? '') : null
}

function readTagText(html: string, name: string): string | null {
  const pattern = new RegExp("<" + name + "\\b[^>]*>([\\s\\S]*?)</" + name + ">", "i")
  const match = html.match(pattern)
  return match ? cleanText(match[1].replace(/<[^>]*>/g, '')) : null
}

function htmlToText(html: string): string {
  return decodeEntities(
    html
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<(script|style|noscript|svg|nav|footer|header)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<[^>]*>/g, ' ')
      .replace(/\s+/g, ' '),
  )
}

function cleanText(value: string | null | undefined): string | null {
  if (!value) return null
  const cleaned = decodeEntities(value.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim()
  return cleaned.length > 0 ? cleaned.slice(0, 20_000) : null
}

function decodeEntities(value: string): string {
  const named: Record<string, string> = {
    '&amp;': '&', '&quot;': '"', '&#39;': "'", '&apos;': "'", '&lt;': '<', '&gt;': '>',
    '&nbsp;': ' ', '&ndash;': '–', '&mdash;': '—', '&rsquo;': '’', '&lsquo;': '‘',
    '&rdquo;': '”', '&ldquo;': '“', '&euro;': '€', '&pound;': '£',
  }
  return value.replace(/&(?:amp|quot|#39|apos|lt|gt|nbsp|ndash|mdash|rsquo|lsquo|rdquo|ldquo|euro|pound);|&#\d+;|&#x[0-9a-f]+;/gi, (entity) => {
    const key = entity.toLowerCase()
    if (named[key]) return named[key]
    if (key.startsWith('&#x')) return String.fromCodePoint(Number.parseInt(key.slice(3, -1), 16))
    if (key.startsWith('&#')) return String.fromCodePoint(Number.parseInt(key.slice(2, -1), 10))
    return entity
  })
}

function normalizeMode(attendance: string | null | undefined, text: string): 'online' | 'in_person' | 'hybrid' | null {
  const value = (attendance ?? '').toLowerCase()
  if (value.includes('online')) return 'online'
  if (value.includes('offline') || value.includes('inperson')) return 'in_person'
  if (value.includes('mixed') || value.includes('hybrid')) return 'hybrid'
  if (/\bonline\s+(?:hackathon|event)\b/i.test(text)) return 'online'
  if (/\bin[- ]person\s+(?:hackathon|event)\b/i.test(text)) return 'in_person'
  return null
}

function normalizeIsoDate(value: string | null | undefined): string | null {
  if (!value) return null
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return null
  return date.toISOString()
}

function readString(value: unknown): string | null {
  if (typeof value === 'string' && value.trim()) return cleanText(value)
  if (typeof value === 'number') return String(value)
  return null
}

function readStringArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(readString).filter((item): item is string => Boolean(item)).slice(0, 30)
  const scalar = readString(value)
  return scalar ? scalar.split(/[,;|]/).map((item) => item.trim()).filter(Boolean).slice(0, 30) : []
}

function readStringArrayFromText(value: string | null): string[] {
  return value ? value.split(/[,;|]/).map((item) => cleanText(item)).filter((item): item is string => Boolean(item)).slice(0, 20) : []
}

function firstObject(value: unknown): Record<string, unknown> | null {
  if (Array.isArray(value)) return value.length > 0 && isRecord(value[0]) ? value[0] : null
  return isRecord(value) ? value : null
}

function normalizeUrlForCompare(value: string): string {
  try {
    const url = new URL(value)
    return url.origin + url.pathname.replace(/\/+$/, '')
  } catch {
    return value.trim()
  }
}

function safeFacts(facts: EventFacts): Record<string, unknown> {
  return {
    ...facts,
    yearsOnPage: facts.yearsOnPage,
    methods: facts.methods,
  }
}

function isBlank(value: unknown): boolean {
  return typeof value !== 'string' || value.trim().length === 0
}

function hasArrayValues(value: unknown): boolean {
  return Array.isArray(value) && value.length > 0
}

function parseHackathonIds(value: unknown): string[] | null {
  if (value === undefined) return null
  if (!Array.isArray(value) || value.length === 0 || value.length > 20) return null
  return value.every((item) => typeof item === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(item))
    ? value
    : null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
