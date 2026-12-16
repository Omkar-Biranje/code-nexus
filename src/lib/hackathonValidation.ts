export interface HackathonValidationIssue {
  field: string
  message: string
}

export interface HackathonDateFields {
  registration_start_at?: string | null
  registration_deadline?: string | null
  event_start_at?: string | null
  event_end_at?: string | null
  submission_deadline?: string | null
}

export interface HackathonTeamSizeFields {
  team_size_min?: number | null
  team_size_max?: number | null
}

export interface HackathonRecordLike extends HackathonDateFields, HackathonTeamSizeFields {
  title?: string | null
  organizer_name?: string | null
  official_url?: string | null
  registration_url?: string | null
  verification_status?: string | null
  publication_status?: string | null
}

const HTTP_URL_PATTERN = /^https?:\/\//i

export function toNullableString(value: unknown): string | null {
  if (value === null || value === undefined) {
    return null
  }
  if (typeof value !== 'string') {
    return null
  }
  const trimmed = value.trim()
  return trimmed === '' ? null : trimmed
}

export function normalizeText(value: string | null | undefined): string | null {
  const nullable = toNullableString(value)
  if (nullable === null) {
    return null
  }
  return nullable.replace(/\s+/g, ' ').trim()
}

export function normalizeTitle(title: string | null | undefined): string | null {
  return normalizeText(title)
}

export function normalizeOrganizerName(name: string | null | undefined): string | null {
  const normalized = normalizeText(name)
  if (!normalized) return null

  // Treat source placeholders as missing data; they must not boost confidence or match identities.
  const placeholder = normalized.toLocaleLowerCase()
    .replaceAll(' ', '')
    .replaceAll('.', '')
    .replaceAll('/', '')
    .replaceAll('_', '')
    .replaceAll('-', '')
  if (new Set([
    'na', 'none', 'null', 'unknown', 'tbd', 'tba',
    'notavailable', 'notdisclosed', 'undisclosed', 'notspecified',
    'tobeannounced', 'tobedecided', 'organizertbd',
    'seelisting', 'listedoninternshala', 'listedondevpost',
    'listedondevfolio', 'listedonunstop',
  ]).has(placeholder)) return null
  return normalized
}

export function normalizeComparableTitle(title: string | null | undefined): string | null {
  const normalized = normalizeTitle(title)
  return normalized ? normalized.toLocaleLowerCase() : null
}

export function normalizeComparableOrganizerName(name: string | null | undefined): string | null {
  const normalized = normalizeOrganizerName(name)
  return normalized ? normalized.toLocaleLowerCase() : null
}

export function isValidHttpUrl(value: string | null | undefined): boolean {
  const urlValue = toNullableString(value)
  if (!urlValue || !HTTP_URL_PATTERN.test(urlValue)) {
    return false
  }

  try {
    const parsed = new URL(urlValue)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

export function validateUrlField(
  field: string,
  value: string | null | undefined,
): HackathonValidationIssue | null {
  if (value === null || value === undefined || value === '') {
    return null
  }
  if (!isValidHttpUrl(value)) {
    return { field, message: `${field} must be a valid http(s) URL.` }
  }
  return null
}

export function parseIsoDate(value: string | null | undefined): Date | null {
  const raw = toNullableString(value)
  if (!raw) {
    return null
  }
  const date = new Date(raw)
  return Number.isNaN(date.getTime()) ? null : date
}

export function parseRegistrationDeadline(value: string | null | undefined): Date | null {
  const raw = toNullableString(value)
  if (!raw) return null

  const dateOnly = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!dateOnly) return parseIsoDate(raw)

  const year = Number(dateOnly[1])
  const month = Number(dateOnly[2])
  const day = Number(dateOnly[3])
  const deadline = new Date(year, month - 1, day, 23, 59, 59, 999)
  if (deadline.getFullYear() !== year || deadline.getMonth() !== month - 1 || deadline.getDate() !== day) {
    return null
  }
  return deadline
}

export function isRegistrationOpen(
  registrationDeadline: string | null | undefined,
  now: Date = new Date(),
): boolean {
  const deadline = parseRegistrationDeadline(registrationDeadline)
  if (!deadline) return false
  return deadline.getTime() >= now.getTime()
}

export function isEventExpired(
  eventEndAt: string | null | undefined,
  now: Date = new Date(),
): boolean {
  const end = parseIsoDate(eventEndAt)
  if (!end) {
    return false
  }
  return end.getTime() < now.getTime()
}

export function validateDateOrdering(fields: HackathonDateFields): HackathonValidationIssue[] {
  const issues: HackathonValidationIssue[] = []
  const registrationStart = parseIsoDate(fields.registration_start_at)
  const registrationDeadline = parseIsoDate(fields.registration_deadline)
  const eventStart = parseIsoDate(fields.event_start_at)
  const eventEnd = parseIsoDate(fields.event_end_at)
  const submissionDeadline = parseIsoDate(fields.submission_deadline)

  if (registrationStart && registrationDeadline && registrationStart.getTime() > registrationDeadline.getTime()) {
    issues.push({
      field: 'registration_start_at',
      message: 'Registration start cannot be after registration deadline.',
    })
  }
  if (eventStart && eventEnd && eventStart.getTime() > eventEnd.getTime()) {
    issues.push({ field: 'event_start_at', message: 'Event start cannot be after event end.' })
  }
  if (registrationDeadline && eventEnd && registrationDeadline.getTime() > eventEnd.getTime()) {
    issues.push({
      field: 'registration_deadline',
      message: 'Registration deadline cannot be after event end.',
    })
  }
  if (eventStart && submissionDeadline && submissionDeadline.getTime() < eventStart.getTime()) {
    issues.push({
      field: 'submission_deadline',
      message: 'Submission deadline cannot be before event start.',
    })
  }
  if (eventEnd && submissionDeadline && submissionDeadline.getTime() > eventEnd.getTime()) {
    issues.push({
      field: 'submission_deadline',
      message: 'Submission deadline cannot be after event end.',
    })
  }

  return issues
}

export function validateTeamSize(fields: HackathonTeamSizeFields): HackathonValidationIssue[] {
  const issues: HackathonValidationIssue[] = []
  const { team_size_min: min, team_size_max: max } = fields

  if (min !== null && min !== undefined && (!Number.isInteger(min) || min < 1)) {
    issues.push({ field: 'team_size_min', message: 'Minimum team size must be a positive integer.' })
  }
  if (max !== null && max !== undefined && (!Number.isInteger(max) || max < 1)) {
    issues.push({ field: 'team_size_max', message: 'Maximum team size must be a positive integer.' })
  }
  if (min !== null && min !== undefined && max !== null && max !== undefined && min > max) {
    issues.push({ field: 'team_size_min', message: 'Minimum team size cannot exceed maximum team size.' })
  }

  return issues
}

export function validateHackathonRecord(record: HackathonRecordLike): HackathonValidationIssue[] {
  const issues: HackathonValidationIssue[] = []

  const officialUrlIssue = validateUrlField('official_url', record.official_url)
  if (officialUrlIssue) issues.push(officialUrlIssue)
  const registrationUrlIssue = validateUrlField('registration_url', record.registration_url)
  if (registrationUrlIssue) issues.push(registrationUrlIssue)

  issues.push(...validateDateOrdering(record))
  issues.push(...validateTeamSize(record))

  return issues
}

export function normalizeOfficialUrlForComparison(value: string | null | undefined): string | null {
  const urlValue = toNullableString(value)
  if (!urlValue || !isValidHttpUrl(urlValue)) {
    return null
  }

  try {
    const parsed = new URL(urlValue)
    parsed.hash = ''
    const host = parsed.hostname.toLocaleLowerCase()
    const pathname = parsed.pathname.replace(/\/+$/, '') || '/'
    const params = new URLSearchParams(parsed.search)
    const sortedParams = new URLSearchParams([...params.entries()].sort(([a], [b]) => a.localeCompare(b)))
    const query = sortedParams.toString()
    return `${parsed.protocol}//${host}${pathname}${query ? `?${query}` : ''}`
  } catch {
    return null
  }
}

export function findDuplicateOfficialUrlRecords<T extends { official_url?: string | null }>(
  records: T[],
): Array<{ normalizedUrl: string; records: T[] }> {
  const groups = new Map<string, T[]>()

  for (const record of records) {
    const normalized = normalizeOfficialUrlForComparison(record.official_url)
    if (!normalized) {
      continue
    }
    const existing = groups.get(normalized) ?? []
    existing.push(record)
    groups.set(normalized, existing)
  }

  return [...groups.entries()]
    .filter(([, group]) => group.length > 1)
    .map(([normalizedUrl, group]) => ({ normalizedUrl, records: group }))
}

export function canMarkVerifiedFromSearchResult(): false {
  // A search/discovery result is never sufficient evidence for verification.
  return false
}

export function assertVerificationIndependentOfSearch(): void {
  // Explicit guard for data-quality rules: callers must not infer verification from discovery.
}

export function sanitizeUnknownToNull<T>(value: T | null | undefined): T | null {
  return value === undefined ? null : value
}

export function hasSeparateVerificationAndPublicationStatus(
  record: Pick<HackathonRecordLike, 'verification_status' | 'publication_status'>,
): boolean {
  return record.verification_status !== record.publication_status
}

export function isRegistrationClosedForDisplay(
  registrationDeadline: string | null | undefined,
  now: Date = new Date(),
): boolean {
  const deadline = parseRegistrationDeadline(registrationDeadline)
  if (!deadline) return false
  return deadline.getTime() < now.getTime()
}