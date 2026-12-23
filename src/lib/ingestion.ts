import {
  isValidHttpUrl,
  normalizeOfficialUrlForComparison,
  normalizeOrganizerName,
  normalizeTitle,
  parseIsoDate,
  validateDateOrdering,
  validateTeamSize,
  validateUrlField,
} from './hackathonValidation.ts'

export type IngestionSourceType = 'official_api' | 'curated_api' | 'rss' | 'public_html' | 'manual'
export type DiscoveryStatus = 'discovered' | 'matched' | 'rejected' | 'imported' | 'error' | 'review'
export type SourceTrust = 'trusted_official' | 'trusted_curated' | 'untrusted'
export type AdminReviewDecision = 'approve' | 'reject'

export interface RawDiscoveredEvent {
  sourceRecordId: string | null
  externalUrl: string | null
  title: string | null
  rawPayload: Record<string, unknown>
}

export interface NormalizedHackathon {
  title: string | null
  slug: string | null
  description: string | null
  descriptionSource: 'source_listing' | 'metadata_summary' | 'enriched_page' | null
  organizerName: string | null
  officialUrl: string | null
  organizerWebsiteUrl: string | null
  officialEventUrl: string | null
  discoverySourceUrl: string | null
  registrationUrl: string | null
  registrationHostType: 'organizer_domain' | 'official_event_platform' | 'third_party_listing' | 'code_nexus' | 'unknown' | null
  registrationHostName: string | null
  cancelled: boolean | null
  sourceName: string | null
  sourceUrl: string | null
  sourceRecordId: string | null
  mode: 'online' | 'in_person' | 'hybrid' | 'unknown' | null
  location: string | null
  country: string | null
  themes: string[] | null
  skills: string[] | null
  technologies: string[] | null
  difficulty: string | null
  eligibility: string | null
  eligibleBranches: string[] | null
  eligibleYears: string[] | null
  teamSizeMin: number | null
  teamSizeMax: number | null
  prizeDescription: string | null
  prizeAmount: number | null
  currency: string | null
  entryFee: number | null
  registrationStartAt: string | null
  registrationDeadline: string | null
  eventStartAt: string | null
  eventEndAt: string | null
  submissionDeadline: string | null
  confidenceScore: number | null
  firstDiscoveredAt: string | null
  lastCheckedAt: string | null
}

export interface ValidationIssue {
  field: string
  message: string
  severity: 'error' | 'warning'
}

export interface ValidationResult {
  valid: boolean
  issues: ValidationIssue[]
}

export interface ConfidenceResult {
  score: number
  reasons: string[]
  sourceTrust: SourceTrust
  hasSufficientEvidence: boolean
  validationPassed: boolean
  shouldAutoPublish: boolean
  requiresReview: boolean
}

export interface DeduplicationResult {
  action: 'create' | 'update' | 'skip' | 'review'
  matchedHackathonId: string | null
  reason: string
}

export interface PipelineOutcome {
  status: 'created' | 'updated' | 'skipped' | 'review' | 'error'
  hackathonId?: string
  confidenceScore: number
  issues: ValidationIssue[]
  reason: string
  publicationStatus?: 'draft' | 'published' | 'archived' | null
}

export interface SourceAdapterResult {
  events: RawDiscoveredEvent[]
  errors: string[]
  sourceHealth: 'healthy' | 'degraded' | 'failed'
}

export interface SourceAdapter {
  readonly name: string
  readonly sourceType: IngestionSourceType
  readonly trustLevel: SourceTrust
  readonly baseUrl: string
  readonly supported: boolean
  readonly accessNotes: string
  discover(signal?: AbortSignal): Promise<SourceAdapterResult>
  normalize(raw: RawDiscoveredEvent): NormalizedHackathon
}

export interface ExistingHackathonIdentity {
  id: string
  title: string | null
  organizer_name: string | null
  official_url: string | null
  source_name: string | null
  source_record_id: string | null
  slug?: string | null
  event_origin?: 'external' | 'hosted' | null
  publication_status?: 'draft' | 'published' | 'archived' | null
  verification_status?: string | null
  registration_url?: string | null
  registration_url_verified_at?: string | null
  registration_host_type?: string | null
  registration_host_name?: string | null
}

const AUTO_PUBLISH_THRESHOLD = 85
const REVIEW_THRESHOLD = 60

export function normalizeEvent(raw: Partial<NormalizedHackathon> & { title?: string | null }): NormalizedHackathon {
  const officialUrl = toCleanHttpUrl(raw.officialUrl)
  const organizerWebsiteUrl = toCleanHttpsUrl(raw.organizerWebsiteUrl)
  const officialEventUrl = toCleanHttpsUrl(raw.officialEventUrl)
  const discoverySourceUrl = toCleanHttpsUrl(raw.discoverySourceUrl)
  const registrationUrl = toCleanHttpUrl(raw.registrationUrl)
  const sourceUrl = toCleanHttpUrl(raw.sourceUrl)
  return {
    title: normalizeTitle(raw.title),
    slug: slugify(raw.title),
    description: toCleanDescription(raw.description),
    descriptionSource: raw.descriptionSource ?? (toCleanDescription(raw.description) ? 'source_listing' : null),
    organizerName: normalizeOrganizerName(raw.organizerName),
    officialUrl,
    organizerWebsiteUrl,
    officialEventUrl,
    discoverySourceUrl,
    registrationUrl,
    registrationHostType: normalizeRegistrationHostType(raw.registrationHostType),
    registrationHostName: toCleanText(raw.registrationHostName),
    cancelled: typeof raw.cancelled === 'boolean' ? raw.cancelled : null,
    sourceName: toCleanText(raw.sourceName),
    sourceUrl,
    sourceRecordId: toCleanText(raw.sourceRecordId),
    mode: normalizeEventMode(raw.mode),
    location: toCleanText(raw.location),
    country: toCleanText(raw.country),
    themes: normalizeStringArray(raw.themes),
    skills: normalizeStringArray(raw.skills),
    technologies: normalizeStringArray(raw.technologies),
    difficulty: toCleanText(raw.difficulty),
    eligibility: toCleanText(raw.eligibility),
    eligibleBranches: normalizeStringArray(raw.eligibleBranches),
    eligibleYears: normalizeStringArray(raw.eligibleYears),
    teamSizeMin: normalizePositiveInt(raw.teamSizeMin),
    teamSizeMax: normalizePositiveInt(raw.teamSizeMax),
    prizeDescription: toCleanText(raw.prizeDescription),
    prizeAmount: normalizeNonNegativeNumber(raw.prizeAmount),
    currency: toCleanText(raw.currency),
    entryFee: normalizeNonNegativeNumber(raw.entryFee),
    registrationStartAt: normalizeIsoDate(raw.registrationStartAt),
    registrationDeadline: normalizeIsoDate(raw.registrationDeadline),
    eventStartAt: normalizeIsoDate(raw.eventStartAt),
    eventEndAt: normalizeIsoDate(raw.eventEndAt),
    submissionDeadline: normalizeIsoDate(raw.submissionDeadline),
    confidenceScore: normalizeScore(raw.confidenceScore),
    firstDiscoveredAt: normalizeIsoDate(raw.firstDiscoveredAt) ?? new Date().toISOString(),
    lastCheckedAt: normalizeIsoDate(raw.lastCheckedAt) ?? new Date().toISOString(),
  }
}

export function validateNormalizedEvent(event: NormalizedHackathon): ValidationResult {
  const issues: ValidationIssue[] = []

  if (!event.title) {
    issues.push({ field: 'title', message: 'Title is required.', severity: 'error' })
  }
  if (!event.officialUrl && !event.registrationUrl) {
    issues.push({
      field: 'official_url',
      message: 'At least one official or registration URL is required.',
      severity: 'error',
    })
  }

  const officialIssue = validateUrlField('official_url', event.officialUrl)
  if (officialIssue) issues.push({ field: officialIssue.field, message: officialIssue.message, severity: 'error' })
  const regIssue = validateUrlField('registration_url', event.registrationUrl)
  if (regIssue) issues.push({ field: regIssue.field, message: regIssue.message, severity: 'error' })

  for (const issue of validateDateOrdering({
    registration_start_at: event.registrationStartAt,
    registration_deadline: event.registrationDeadline,
    event_start_at: event.eventStartAt,
    event_end_at: event.eventEndAt,
    submission_deadline: event.submissionDeadline,
  })) {
    issues.push({ field: issue.field, message: issue.message, severity: 'error' })
  }

  for (const issue of validateTeamSize({ team_size_min: event.teamSizeMin, team_size_max: event.teamSizeMax })) {
    issues.push({ field: issue.field, message: issue.message, severity: 'error' })
  }

  if (event.sourceName === null) {
    issues.push({ field: 'source_name', message: 'Source name should be present for traceability.', severity: 'warning' })
  }
  if (event.registrationDeadline === null && event.eventStartAt === null && event.eventEndAt === null) {
    issues.push({
      field: 'dates',
      message: 'No dates were extracted; record requires review.',
      severity: 'warning',
    })
  }

  return { valid: !issues.some((i) => i.severity === 'error'), issues }
}

export function scoreConfidence(
  event: NormalizedHackathon,
  issues: ValidationIssue[],
  sourceTrust: SourceTrust = 'untrusted',
): ConfidenceResult {
  let score = 0
  const reasons: string[] = []

  // These weights total exactly 100. A full score now requires a complete record.
  addScore(event.title, 15, 'title present', reasons, (v) => (score += v))
  addScore(event.officialUrl && isValidHttpUrl(event.officialUrl), 15, 'official URL present', reasons, (v) => (score += v))
  addScore(event.registrationUrl && isValidHttpUrl(event.registrationUrl), 10, 'registration URL present', reasons, (v) => (score += v))
  addScore(event.organizerName, 10, 'organizer present', reasons, (v) => (score += v))
  addScore(event.description, 10, 'description present', reasons, (v) => (score += v))
  addScore(event.registrationDeadline || event.eventStartAt || event.eventEndAt, 15, 'dates present', reasons, (v) => (score += v))
  addScore(event.mode, 5, 'mode present', reasons, (v) => (score += v))
  addScore(event.sourceName && event.sourceUrl, 5, 'source traceability present', reasons, (v) => (score += v))
  addScore(event.sourceRecordId, 5, 'source record id present', reasons, (v) => (score += v))
  addScore(event.discoverySourceUrl, 10, 'event listing provenance present', reasons, (v) => (score += v))

  const errorCount = issues.filter((i) => i.severity === 'error').length
  const warningCount = issues.filter((i) => i.severity === 'warning').length
  if (errorCount > 0) {
    score -= errorCount * 25
    reasons.push(`${errorCount} validation error(s)`)
  }
  if (warningCount > 0) {
    score -= warningCount * 5
    reasons.push(`${warningCount} validation warning(s)`)
  }

  score = Math.max(0, Math.min(100, score))
  const hasHardRequirement = Boolean(event.title) && Boolean(event.officialUrl || event.registrationUrl)
  const validationPassed = errorCount === 0
  const hasOfficialEvidence = Boolean(
    event.title &&
      event.organizerName &&
      event.officialUrl &&
      event.registrationUrl &&
      (event.registrationDeadline || event.eventStartAt || event.eventEndAt),
  )
  const hasCuratedEvidence = Boolean(
    event.title &&
      event.organizerName &&
      event.registrationUrl &&
      event.discoverySourceUrl &&
      (event.registrationDeadline || event.eventStartAt || event.eventEndAt),
  )
  const hasSufficientEvidence = sourceTrust === 'trusted_curated' ? hasCuratedEvidence : hasOfficialEvidence
  const trustedOfficialCanPublish =
    sourceTrust === 'trusted_official' &&
    hasHardRequirement &&
    hasSufficientEvidence &&
    validationPassed &&
    score >= AUTO_PUBLISH_THRESHOLD
  // A human-curated catalogue may publish strong, complete discoveries as pending verification.
  // It never marks the organiser or registration URL as verified.
  const trustedCuratedCanPublish =
    sourceTrust === 'trusted_curated' &&
    hasHardRequirement &&
    hasSufficientEvidence &&
    validationPassed &&
    score >= 75
  const shouldAutoPublish = trustedOfficialCanPublish || trustedCuratedCanPublish
  const requiresReview =
    sourceTrust === 'untrusted' ||
    score < REVIEW_THRESHOLD ||
    !hasHardRequirement ||
    !hasSufficientEvidence ||
    !validationPassed ||
    (sourceTrust === 'trusted_curated' && !shouldAutoPublish)

  if (sourceTrust === 'untrusted') reasons.push('source is not explicitly trusted')
  if (sourceTrust === 'trusted_curated') reasons.push('source is a human-curated catalogue, not the event organiser')
  if (!hasSufficientEvidence) reasons.push('missing essential event evidence')
  if (!validationPassed) reasons.push('validation errors require review')
  if (score < REVIEW_THRESHOLD) reasons.push(`below review threshold (${REVIEW_THRESHOLD})`)
  else if (sourceTrust === 'trusted_curated' && !shouldAutoPublish) reasons.push('below curated-source publish threshold (75)')
  else if (sourceTrust === 'trusted_official' && !shouldAutoPublish) reasons.push(`below auto-publish threshold (${AUTO_PUBLISH_THRESHOLD})`)
  if (shouldAutoPublish) reasons.push(sourceTrust === 'trusted_curated'
    ? 'meets curated-source threshold; verification remains pending'
    : `meets auto-publish threshold (${AUTO_PUBLISH_THRESHOLD})`)

  return { score, reasons, sourceTrust, hasSufficientEvidence, validationPassed, shouldAutoPublish, requiresReview }
}

export function deduplicateEvent(
  event: NormalizedHackathon,
  existing: ExistingHackathonIdentity[],
): DeduplicationResult {
  // Hosted CODE NEXUS events participate in the global unique-slug check,
  // but must not be treated as duplicates of external source listings.
  const externalExisting = existing.filter((row) => row.event_origin !== 'hosted')
  const normalizedUrl = normalizeOfficialUrlForComparison(event.officialUrl)
  if (normalizedUrl) {
    const byUrl = externalExisting.find((e) => normalizeOfficialUrlForComparison(e.official_url) === normalizedUrl)
    if (byUrl) {
      return { action: 'update', matchedHackathonId: byUrl.id, reason: 'Matched by normalized official URL.' }
    }
  }

  if (event.sourceName && event.sourceRecordId) {
    const bySourceRecord = externalExisting.find(
      (e) =>
        e.source_name?.toLowerCase() === event.sourceName?.toLowerCase() &&
        e.source_record_id === event.sourceRecordId,
    )
    if (bySourceRecord) {
      return { action: 'update', matchedHackathonId: bySourceRecord.id, reason: 'Matched by source record identity.' }
    }
  }

  const title = normalizeComparableTitle(event.title)
  const org = normalizeComparableOrganizer(event.organizerName)
  if (title && org) {
    const byTitleOrg = externalExisting.find(
      (e) => normalizeComparableTitle(e.title) === title && normalizeComparableOrganizer(e.organizer_name) === org,
    )
    if (byTitleOrg) {
      return {
        action: 'review',
        matchedHackathonId: byTitleOrg.id,
        reason: 'Possible duplicate matched by normalized title and organizer; review required.',
      }
    }
  }

  return { action: 'create', matchedHackathonId: null, reason: 'No duplicate match found.' }
}

export function isEventLandingPageRegistrationUrl(event: Pick<NormalizedHackathon, 'officialUrl' | 'officialEventUrl' | 'registrationUrl'>): boolean {
  if (!event.registrationUrl) return false
  const registration = normalizeOfficialUrlForComparison(event.registrationUrl)
  if (!registration) return false
  return [event.officialEventUrl, event.officialUrl]
    .some((url) => Boolean(url && normalizeOfficialUrlForComparison(url) === registration))
}

export function toHackathonInsert(
  event: NormalizedHackathon,
  confidence: ConfidenceResult,
): Record<string, unknown> {
  const nowIso = new Date().toISOString()
  return {
    title: event.title,
    slug: event.slug,
    description: event.description,
    description_source: event.descriptionSource,
    organizer_name: event.organizerName,
    official_url: event.officialUrl,
    registration_url: isEventLandingPageRegistrationUrl(event) ? null : event.registrationUrl,
    source_name: event.sourceName,
    source_url: event.sourceUrl,
    event_origin: 'external',
    organizer_website_url: event.organizerWebsiteUrl,
    official_event_url: event.officialEventUrl,
    discovery_source_url: event.discoverySourceUrl,
    registration_host_type: event.registrationHostType ?? 'unknown',
    registration_host_name: event.registrationHostName,
    registration_url_verified_at: null,
    registration_waitlist_enabled: false,
    is_cancelled: event.cancelled,
    source_record_id: event.sourceRecordId,
    mode: event.mode,
    location: event.location,
    country: event.country,
    themes: event.themes,
    skills: event.skills,
    technologies: event.technologies,
    difficulty: event.difficulty,
    eligibility: event.eligibility,
    eligible_branches: event.eligibleBranches,
    eligible_years: event.eligibleYears,
    team_size_min: event.teamSizeMin,
    team_size_max: event.teamSizeMax,
    prize_description: event.prizeDescription,
    prize_amount: event.prizeAmount,
    currency: event.currency,
    entry_fee: event.entryFee,
    registration_start_at: event.registrationStartAt,
    registration_deadline: event.registrationDeadline,
    event_start_at: event.eventStartAt,
    event_end_at: event.eventEndAt,
    submission_deadline: event.submissionDeadline,
    verification_status: 'pending',
    publication_status: confidence.shouldAutoPublish ? 'published' : 'draft',
    confidence_score: confidence.score,
    first_discovered_at: event.firstDiscoveredAt ?? nowIso,
    last_checked_at: nowIso,
    last_updated_at: nowIso,
  }
}

export function toHackathonUpdate(
  event: NormalizedHackathon,
  confidence: ConfidenceResult,
): Record<string, unknown> {
  const payload = toHackathonInsert(event, confidence)
  delete payload.verification_status
  delete payload.publication_status
  delete payload.event_origin
  delete payload.registration_url_verified_at
  // A detail page is a source for event facts, not a registration destination.
  // Keep the current stored value until a distinct registration action URL is supplied.
  if (!event.registrationUrl || isEventLandingPageRegistrationUrl(event)) {
    delete payload.registration_url
    delete payload.registration_host_type
    delete payload.registration_host_name
  }
  if (!event.descriptionSource) delete payload.description_source
  if (!event.organizerWebsiteUrl) delete payload.organizer_website_url
  if (!event.officialEventUrl) delete payload.official_event_url
  if (!event.discoverySourceUrl) delete payload.discovery_source_url
  // Sparse source records must not erase previously known structured eligibility.
  if (!event.eligibleBranches) delete payload.eligible_branches
  if (!event.eligibleYears) delete payload.eligible_years
  if (!event.registrationHostType || event.registrationHostType === 'unknown') delete payload.registration_host_type
  if (!event.registrationHostName) delete payload.registration_host_name
  if (event.cancelled === null) delete payload.is_cancelled
  return payload
}

export function getAdminReviewUpdate(decision: AdminReviewDecision): {
  verification_status: 'verified' | 'rejected'
  publication_status: 'published' | 'archived'
} {
  return decision === 'approve'
    ? { verification_status: 'verified', publication_status: 'published' }
    : { verification_status: 'rejected', publication_status: 'archived' }
}

export function isExpiredForRefresh(event: {
  eventEndAt: string | null
  registrationDeadline: string | null
  eventStartAt: string | null
}, now = new Date()): boolean {
  const end = parseIsoDate(event.eventEndAt)
  if (end) return end.getTime() < now.getTime()
  const deadline = parseIsoDate(event.registrationDeadline)
  if (deadline) return deadline.getTime() < now.getTime()
  const start = parseIsoDate(event.eventStartAt)
  if (start) return start.getTime() < now.getTime()
  return false
}

function addScore(
  condition: unknown,
  value: number,
  reason: string,
  reasons: string[],
  apply: (value: number) => void,
): void {
  if (condition) {
    apply(value)
    reasons.push(`+${value} ${reason}`)
  }
}

function toCleanText(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.replace(/\s+/g, ' ').trim()
  return trimmed ? trimmed : null
}

function toCleanDescription(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null
  const cleaned = value.replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[\t ]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
  return cleaned || null
}

function toCleanHttpUrl(value: string | null | undefined): string | null {
  const clean = toCleanText(value)
  if (!clean) return null
  return isValidHttpUrl(clean) ? clean : null
}

function toCleanHttpsUrl(value: string | null | undefined): string | null {
  const clean = toCleanHttpUrl(value)
  return clean?.toLowerCase().startsWith('https://') ? clean : null
}

function normalizeRegistrationHostType(
  value: NormalizedHackathon['registrationHostType'] | string | null | undefined,
): NormalizedHackathon['registrationHostType'] {
  if (
    value === 'organizer_domain' ||
    value === 'official_event_platform' ||
    value === 'third_party_listing' ||
    value === 'code_nexus' ||
    value === 'unknown'
  ) return value
  return null
}

function normalizeIsoDate(value: string | null | undefined): string | null {
  const date = parseIsoDate(value)
  return date ? date.toISOString() : null
}

function normalizePositiveInt(value: number | null | undefined): number | null {
  if (value == null || !Number.isFinite(value)) return null
  const int = Math.trunc(value)
  return int >= 1 ? int : null
}

function normalizeNonNegativeNumber(value: number | null | undefined): number | null {
  if (value == null || !Number.isFinite(value)) return null
  return value >= 0 ? value : null
}

function normalizeScore(value: number | null | undefined): number | null {
  if (value == null || !Number.isFinite(value)) return null
  return Math.max(0, Math.min(100, value))
}

function normalizeStringArray(value: string[] | null | undefined): string[] | null {
  if (!Array.isArray(value)) return null
  const cleaned = value.map((item) => item.replace(/\s+/g, ' ').trim()).filter(Boolean)
  return cleaned.length > 0 ? [...new Set(cleaned)] : null
}

export function normalizeEventMode(value: string | null | undefined): NormalizedHackathon['mode'] {
  const clean = toCleanText(value)?.toLowerCase().replace(/[\s_-]+/g, ' ')
  if (clean === 'online' || clean === 'virtual' || clean === 'remote' || clean === 'remote only') return 'online'
  if (
    clean === 'in person' ||
    clean === 'onsite' ||
    clean === 'on site' ||
    clean === 'physical' ||
    clean === 'offline'
  ) return 'in_person'
  if (clean === 'hybrid' || clean === 'hybrid event') return 'hybrid'
  if (clean === 'unknown') return 'unknown'
  return null
}

function slugify(value: string | null | undefined): string | null {
  const clean = toCleanText(value)?.toLowerCase()
  if (!clean) return null
  const slug = clean
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
  return slug || null
}

function normalizeComparableTitle(value: string | null | undefined): string | null {
  const clean = toCleanText(value)
  return clean ? clean.toLocaleLowerCase() : null
}

function normalizeComparableOrganizer(value: string | null | undefined): string | null {
  const clean = toCleanText(value)
  return clean ? clean.toLocaleLowerCase() : null
}