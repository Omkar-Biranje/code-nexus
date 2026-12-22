import type { NormalizedHackathon, RawDiscoveredEvent, SourceAdapter, SourceAdapterResult, SourceTrust } from './ingestion.ts'
import { normalizeEvent, normalizeEventMode } from './ingestion.ts'
import { isValidHttpUrl } from './hackathonValidation.ts'
import { XMLParser, XMLValidator } from 'fast-xml-parser'

export interface AdapterTransport {
  fetchText(url: string, signal?: AbortSignal): Promise<string>
  fetchJson(url: string, signal?: AbortSignal): Promise<unknown>
}

export interface AdapterConfig {
  name: string
  baseUrl: string
  feedUrl?: string
  apiUrl?: string
  sourceRecordPath?: string
  trustedOfficial?: boolean
  trustedCurated?: boolean
  maxRecords?: number
  pageSize?: number
  maxPages?: number
  enabled?: boolean
  notes?: string
}

export class RssFeedAdapter implements SourceAdapter {
  readonly name: string
  readonly sourceType = 'rss' as const
  readonly trustLevel: SourceTrust
  readonly baseUrl: string
  readonly supported = true
  readonly accessNotes =
    'Use only with publicly accessible RSS/Atom feeds whose terms permit automated retrieval. Check robots/terms before enabling. Network access must be verified in deployment.'

  private readonly feedUrl: string
  private readonly transport?: AdapterTransport
  private readonly maxRecords?: number

  constructor(config: AdapterConfig, transport?: AdapterTransport) {
    this.name = config.name
    this.baseUrl = config.baseUrl
    this.feedUrl = config.feedUrl ?? config.baseUrl
    this.trustLevel = config.trustedOfficial === true ? 'trusted_official' : 'untrusted'
    this.transport = transport
    this.maxRecords = config.maxRecords
  }

  async discover(signal?: AbortSignal): Promise<SourceAdapterResult> {
    try {
      if (!this.transport) return unavailableTransportResult()
      const xml = await this.transport.fetchText(this.feedUrl, signal)
      const events = parseFeed(xml, this.feedUrl)
      if (this.maxRecords !== undefined && events.length > this.maxRecords) {
        throw new Error('Feed record count exceeds the configured limit.')
      }
      return { events, errors: [], sourceHealth: 'healthy' }
    } catch (error) {
      return {
        events: [],
        errors: [safeAdapterError(error)],
        sourceHealth: 'failed',
      }
    }
  }

  normalize(raw: RawDiscoveredEvent): NormalizedHackathon {
    const payload = raw.rawPayload
    return normalizeEvent({
      title: asString(payload.title) ?? raw.title,
      description: asString(payload.description),
      organizerName: asString(payload.organizerName),
      officialUrl: asString(payload.officialEventUrl) ?? asString(payload.officialUrl),
      organizerWebsiteUrl: asString(payload.organizerWebsiteUrl),
      officialEventUrl: asString(payload.officialEventUrl) ?? asString(payload.officialUrl),
      discoverySourceUrl: asString(payload.discoverySourceUrl) ?? raw.externalUrl,
      registrationUrl: asString(payload.registrationUrl),
      registrationHostType: 'unknown',
      registrationHostName: hostnameFromUrl(asString(payload.registrationUrl)),
      cancelled: typeof payload.cancelled === 'boolean' ? payload.cancelled : undefined,
      sourceName: this.name,
      sourceUrl: this.feedUrl,
      sourceRecordId: raw.sourceRecordId,
      mode: normalizeEventMode(asString(payload.mode)),
      location: asString(payload.location),
      country: asString(payload.country),
      eligibleBranches: asStringArray(payload.eligible_branches) ?? asStringArray(payload.eligibleBranches),
      eligibleYears: asStringArray(payload.eligible_years) ?? asStringArray(payload.eligibleYears),
      eventStartAt: asString(payload.eventStartAt),
      eventEndAt: asString(payload.eventEndAt),
      registrationDeadline: asString(payload.registrationDeadline),
      submissionDeadline: asString(payload.submissionDeadline),
      lastCheckedAt: new Date().toISOString(),
    })
  }
}

export class HackalendarJsonApiAdapter implements SourceAdapter {
  readonly name: string
  readonly sourceType = 'curated_api' as const
  readonly trustLevel: SourceTrust
  readonly baseUrl: string
  readonly supported = true
  readonly accessNotes =
    "Uses Hackalendar's public, human-curated JSON catalogue. Keep attribution and the original registration destination; this source is not the event organiser."

  private readonly apiUrl: string
  private readonly transport?: AdapterTransport
  private readonly pageSize: number
  private readonly maxRecords: number

  constructor(config: AdapterConfig, transport?: AdapterTransport) {
    this.name = config.name
    this.baseUrl = config.baseUrl
    this.apiUrl = config.apiUrl ?? config.baseUrl
    this.transport = transport
    this.trustLevel = config.trustedCurated === true ? 'trusted_curated' : 'untrusted'
    this.pageSize = clampInteger(config.pageSize, 1, 200, 100)
    this.maxRecords = clampInteger(config.maxRecords, 1, 1_000, 500)
  }

  async discover(signal?: AbortSignal): Promise<SourceAdapterResult> {
    if (!this.transport) return unavailableTransportResult()

    try {
      if (signal?.aborted) throw new Error('Source discovery was cancelled.')

      // Hackalendar's documented REST v1 endpoint returns one page only.
      // It accepts a limit up to 200 and does not support offset pagination.
      const requestUrl = new URL(this.apiUrl)
      requestUrl.searchParams.set('limit', String(Math.min(this.pageSize, this.maxRecords)))

      const response = await this.transport.fetchJson(requestUrl.toString(), signal)
      if (!isRecord(response) || !Array.isArray(response.data) || !response.data.every(isRecord)) {
        throw new Error('Hackalendar returned an invalid event response.')
      }
      if (response.data.length > this.maxRecords) {
        throw new Error('Hackalendar response exceeded the configured record limit.')
      }

      // In REST v1, meta.total is the number of rows actually returned,
      // not a catalogue-wide total or a pagination cursor.
      const meta = asRecord(response.meta)
      const reportedCount = meta ? asNumber(meta.total) : undefined
      if (
        reportedCount !== undefined &&
        (!Number.isInteger(reportedCount) || reportedCount < response.data.length)
      ) {
        throw new Error('Hackalendar returned invalid response metadata.')
      }

      return {
        events: response.data.map(mapHackalendarRecord),
        errors: [],
        sourceHealth: 'healthy',
      }
    } catch (error) {
      return {
        events: [],
        errors: [safeAdapterError(error)],
        sourceHealth: 'failed',
      }
    }
  }

  normalize(raw: RawDiscoveredEvent): NormalizedHackathon {
    const p = raw.rawPayload
    const registrationUrl = asString(p.registrationUrl) ?? null
    return normalizeEvent({
      title: asString(p.name) ?? raw.title,
      description: asString(p.description),
      organizerName: asString(p.organizer),
      // The listing URL is a discovery source, not the organiser's event page.
      officialUrl: asString(p.officialUrl),
      organizerWebsiteUrl: asString(p.organizerWebsiteUrl) ?? asString(p.organizer_website_url),
      officialEventUrl: asString(p.officialEventUrl) ?? asString(p.official_event_url),
      discoverySourceUrl: asString(p.url) ?? raw.externalUrl,
      registrationUrl,
      registrationHostType: 'unknown',
      registrationHostName: hostnameFromUrl(registrationUrl ?? undefined),
      sourceName: this.name,
      sourceUrl: this.apiUrl,
      sourceRecordId: raw.sourceRecordId,
      mode: normalizeEventMode(asString(p.mode)),
      location: asString(p.venue) ?? asString(p.venueName) ?? asString(p.location) ?? asString(p.cityLabel),
      country: asString(p.countryName) ?? asString(p.countryCode),
      themes: asStringArray(p.themes),
      eligibleBranches: asStringArray(p.eligible_branches) ?? asStringArray(p.eligibleBranches),
      eligibleYears: asStringArray(p.eligible_years) ?? asStringArray(p.eligibleYears),
      prizeDescription: p.prizePool == null ? undefined : String(p.prizePool),
      prizeAmount: asNumber(p.prizePool),
      entryFee: p.isFree === true ? 0 : asNumber(p.entryFee),
      registrationDeadline: asString(p.registrationDeadline),
      eventStartAt: asString(p.startAt) ?? asString(p.startsAt),
      eventEndAt: asString(p.endAt) ?? asString(p.endsAt),
      cancelled: typeof p.cancelled === 'boolean' ? p.cancelled : undefined,
      lastCheckedAt: new Date().toISOString(),
    })
  }
}

export class BrabbleJsonApiAdapter implements SourceAdapter {
  readonly name: string
  readonly sourceType = 'curated_api' as const
  readonly trustLevel: SourceTrust
  readonly baseUrl: string
  readonly supported = true
  readonly accessNotes =
    "Uses Brabble.ai's documented API. Preserve Brabble attribution and link to its listing as well as the outbound organiser/platform destination."

  private readonly apiUrl: string
  private readonly transport?: AdapterTransport
  private readonly pageSize: number
  private readonly maxPages: number
  private readonly maxRecords: number

  constructor(config: AdapterConfig, transport?: AdapterTransport) {
    this.name = config.name
    this.baseUrl = config.baseUrl
    this.apiUrl = config.apiUrl ?? config.baseUrl
    this.transport = transport
    this.trustLevel = config.trustedCurated === true ? 'trusted_curated' : 'untrusted'
    this.pageSize = clampInteger(config.pageSize, 1, 200, 200)
    this.maxPages = clampInteger(config.maxPages, 1, 50, 8)
    this.maxRecords = clampInteger(config.maxRecords, 1, 10_000, 1_500)
  }

  async discover(signal?: AbortSignal): Promise<SourceAdapterResult> {
    if (!this.transport) return unavailableTransportResult()

    const events: RawDiscoveredEvent[] = []
    const errors: string[] = []
    let expectedTotal: number | null = null
    let sourceOrigin: string | null = null
    let attribution: string | null = null
    const snapshotTimes = new Set<string>()
    let snapshotTimeMissing = false
    const seenRecordIds = new Set<string>()
    let offset = 0
    let sourceHealth: SourceAdapterResult['sourceHealth'] = 'healthy'
    let snapshotRestarts = 0

    const resetSnapshot = () => {
      events.length = 0
      errors.length = 0
      expectedTotal = null
      sourceOrigin = null
      attribution = null
      snapshotTimes.clear()
      snapshotTimeMissing = false
      seenRecordIds.clear()
      offset = 0
      sourceHealth = 'healthy'
    }

    try {
      for (let pageNumber = 0; pageNumber < this.maxPages; pageNumber += 1) {
        if (signal?.aborted) throw new Error('Source discovery was cancelled.')

        const remaining = this.maxRecords - events.length
        if (remaining <= 0) {
          if (expectedTotal !== null && offset < expectedTotal) {
            errors.push('Brabble pagination stopped at the configured record limit; more listings may remain.')
            sourceHealth = 'degraded'
          }
          break
        }

        const pageUrl = new URL(this.apiUrl)
        pageUrl.searchParams.set('hub', 'hackathons')
        pageUrl.searchParams.set('limit', String(Math.min(this.pageSize, remaining)))
        pageUrl.searchParams.set('offset', String(offset))

        const response = await this.transport.fetchJson(pageUrl.toString(), signal)
        if (!isRecord(response) || !Array.isArray(response.listings) || !response.listings.every(isRecord)) {
          throw new Error('Brabble returned an invalid listings page.')
        }
        if (typeof response.total !== 'number' || !Number.isSafeInteger(response.total) || response.total < 0) {
          throw new Error('Brabble returned invalid pagination metadata.')
        }
        if (response.offset !== undefined && response.offset !== offset) {
          throw new Error('Brabble returned an unexpected page offset.')
        }

        const refreshedAt = asString(response.refreshedAt) ?? null
        const origin = asString(response.origin) ?? null
        if (pageNumber === 0) {
          expectedTotal = response.total
          sourceOrigin = origin
          attribution = asString(response.attribution) ?? null
        } else {
          const totalChanged = response.total !== expectedTotal
          const originChanged = origin !== sourceOrigin
          // Brabble can add new listings while a multi-page request is in flight.
          // Offset pagination is not a stable snapshot in that case, so discard
          // the partial pass and retry once from offset zero. A second change
          // remains a degraded run rather than silently publishing a partial set.
          if (totalChanged || originChanged) {
            if (snapshotRestarts < 1) {
              snapshotRestarts += 1
              resetSnapshot()
              pageNumber = -1
              continue
            }
            errors.push(
              `Brabble pagination changed between pages after one snapshot retry (totalChanged=${totalChanged}, originChanged=${originChanged}); the run is incomplete.`,
            )
            sourceHealth = 'degraded'
            break
          }
        }

        if (refreshedAt) snapshotTimes.add(refreshedAt)
        else snapshotTimeMissing = true

        const pageRecords = response.listings as Record<string, unknown>[]
        if (pageRecords.length > Math.min(this.pageSize, remaining)) {
          throw new Error('Brabble returned more records than requested.')
        }
        if (offset + pageRecords.length > response.total) {
          throw new Error('Brabble returned more listings than its reported total.')
        }

        const pageIds = pageRecords
          .map((record) => asString(record.id))
          .filter((id): id is string => Boolean(id))
        if (pageIds.length !== pageRecords.length) {
          errors.push('Brabble returned records without stable identities; the run is incomplete.')
          sourceHealth = 'degraded'
          break
        }
        if (pageIds.some((id) => seenRecordIds.has(id))) {
          if (snapshotRestarts < 1) {
            snapshotRestarts += 1
            resetSnapshot()
            pageNumber = -1
            continue
          }
          errors.push('Brabble returned duplicate record identities across pages after one snapshot retry; the run is incomplete.')
          sourceHealth = 'degraded'
          break
        }
        pageIds.forEach((id) => seenRecordIds.add(id))

        events.push(...pageRecords.map((record) => {
          const raw = mapBrabbleRecord(record)
          return {
            ...raw,
            rawPayload: {
              ...raw.rawPayload,
              _brabbleSourceMeta: {
                refreshedAt,
                origin,
                attribution,
                total: expectedTotal,
              },
            },
          }
        }))
        offset += pageRecords.length

        if (offset >= (expectedTotal ?? 0)) break
        if (pageRecords.length === 0) {
          throw new Error('Brabble reported more listings but returned an empty page.')
        }
        if (pageNumber === this.maxPages - 1) {
          errors.push('Brabble pagination reached the configured page limit; more listings may remain.')
          sourceHealth = 'degraded'
          break
        }
      }

      if (events.length !== (expectedTotal ?? 0)) {
        errors.push(
          `Brabble pagination returned ${events.length} of ${expectedTotal ?? 0} expected records; the run is incomplete.`,
        )
        sourceHealth = 'degraded'
      }

      if (snapshotTimeMissing || snapshotTimes.size === 0) {
        errors.push('Brabble did not provide a refresh timestamp for every page.')
        sourceHealth = 'degraded'
      } else {
        for (const timestamp of snapshotTimes) {
          const snapshotTime = Date.parse(timestamp)
          if (!Number.isFinite(snapshotTime)) {
            errors.push('Brabble returned an invalid snapshot refresh time.')
            sourceHealth = 'degraded'
            break
          }
          if (Date.now() - snapshotTime > 24 * 60 * 60 * 1_000) {
            errors.push('Brabble snapshot is older than 24 hours.')
            sourceHealth = 'degraded'
            break
          }
        }
      }

      return { events, errors, sourceHealth }
    } catch (error) {
      errors.push(safeAdapterError(error))
      return {
        events,
        errors,
        sourceHealth: events.length > 0 ? 'degraded' : 'failed',
      }
    }
  }

  normalize(raw: RawDiscoveredEvent): NormalizedHackathon {
    const p = raw.rawPayload
    const kind = (asString(p.kind) ?? '').trim().toLowerCase()
    const deadline = asString(p.deadline)
    const organiserUrl = asString(p.url)
    const platform = cleanListingText(asString(p.platform))
    const team = parseBrabbleTeamSize(asString(p.team))
    const fee = parseBrabbleFee(asString(p.fee))
    const prize = isRecord(p.prize) ? p.prize : {}
    const prizeLabel = cleanListingText(asString(prize.label))
    const prizeInr = safeDatabaseMoney(asNumber(prize.inr))
    const registrationUrl = toHttpsUrl(organiserUrl)
    const sourceDescription = cleanBrabbleDescription(asString(p.description))
    const metadataSummary = buildBrabbleMetadataSummary(p)
    const eligibilityTags = asStringArray(p.eligibility) ?? []
    const audienceTags = eligibilityTags.filter(isBrabbleAudienceTag)
    const allAudiences = audienceTags.length === 1 && /^all$/i.test(audienceTags[0] ?? '')
    const difficultyTag = eligibilityTags.find((tag) => /\b(beginner|intermediate|advanced)\b/i.test(tag))
    const topicTags = eligibilityTags.filter((tag) => !audienceTags.includes(tag) && tag !== difficultyTag)

    return normalizeEvent({
      title: asString(p.title) ?? raw.title,
      description: sourceDescription ?? metadataSummary ?? null,
      descriptionSource: sourceDescription ? 'source_listing' : metadataSummary ? 'metadata_summary' : null,
      organizerName: cleanListingText(asString(p.organiser)),
      // Brabble documents the URL as the outbound organiser/platform page, not its own share page.
      officialUrl: registrationUrl,
      officialEventUrl: registrationUrl,
      discoverySourceUrl: asString(p.shareUrl) ?? raw.externalUrl,
      registrationUrl,
      registrationHostType: platform ? 'official_event_platform' : 'unknown',
      registrationHostName: platform ?? hostnameFromUrl(registrationUrl),
      sourceName: this.name,
      sourceUrl: this.apiUrl,
      sourceRecordId: raw.sourceRecordId,
      mode: normalizeEventMode(asString(p.mode)),
      location: normalizeBrabbleLocation(asString(p.city)),
      country: resolveBrabbleCountry(p, asString(p.city)),
      themes: topicTags.length > 0 ? topicTags : undefined,
      difficulty: difficultyTag,
      eligibility: audienceTags.length > 0 ? audienceTags.join('; ') : undefined,
      // Only explicit structured source fields are valid branch/year evidence.
      // Do not infer degree branches or study years from broad audience labels.
      eligibleBranches: asStringArray(p.eligible_branches) ?? asStringArray(p.eligibleBranches) ?? (allAudiences ? ['all'] : undefined),
      eligibleYears: asStringArray(p.eligible_years) ?? asStringArray(p.eligibleYears) ?? (allAudiences ? ['all'] : undefined),
      teamSizeMin: team.min,
      teamSizeMax: team.max,
      prizeDescription: prizeLabel,
      prizeAmount: prizeInr,
      currency: prizeInr !== undefined ? 'INR' : undefined,
      entryFee: fee.amount,
      // Brabble's documented kind determines the meaning of deadline.
      // Never treat a contest start date as a registration deadline.
      registrationDeadline: kind === 'competition' ? deadline : undefined,
      eventStartAt: kind === 'contest' ? deadline : undefined,
      lastCheckedAt: new Date().toISOString(),
    })
  }
}

function mapBrabbleRecord(record: Record<string, unknown>): RawDiscoveredEvent {
  const sourceRecordId = asString(record.id) ?? null
  const externalUrl = toHttpsUrl(asString(record.shareUrl)) ?? null
  return {
    sourceRecordId,
    externalUrl,
    title: asString(record.title) ?? null,
    rawPayload: record,
  }
}

function toHttpsUrl(value: string | undefined): string | undefined {
  if (!value || !/^https:\/\//i.test(value) || !isValidHttpUrl(value)) return undefined
  return value
}

function cleanListingText(value: string | undefined): string | undefined {
  if (!value) return undefined
  const cleaned = value.trim()
  const placeholder = cleaned.toLocaleLowerCase()
    .replaceAll(' ', '')
    .replaceAll('.', '')
    .replaceAll('/', '')
    .replaceAll('_', '')
    .replaceAll('-', '')
  if (new Set([
    'seelisting', 'notspecified', 'na', 'none', 'null', 'unknown',
    'tbd', 'tba', 'notavailable', 'notdisclosed', 'undisclosed',
  ]).has(placeholder)) return undefined
  return cleaned
}
const BRABBLE_INDIAN_CITY_NAMES = new Set([
  'pune division', 'pune', 'chennai', 'delhi', 'new delhi', 'bhubaneswar',
  'mumbai', 'kolkata', 'nagpur', 'hyderabad', 'bangalore', 'bengaluru',
  'bangalore urban', 'coimbatore', 'gorakhpur', 'davanagere', 'kanpur',
  'ooty', 'indore', 'mohali', 'greater noida', 'patiala', 'vadodara',
  'kharghar', 'jaipur', 'navi mumbai', 'thane', 'hamirpur', 'yelahanka',
  'boisar', 'thiruvallur', 'tiruchengode', 'thrissur', 'hadapsar pune',
  'challakere rural', 'patna', 'ernakulam', 'gurgaon', 'gurugram', 'bhopal', 'bidhannagar',
  'bidar', 'bhilai', 'erode', 'aurangabad',
])

const BRABBLE_COUNTRY_ALIASES: Record<string, string> = {
  in: 'India', india: 'India',
  ca: 'Canada', canada: 'Canada', ontario: 'Canada', quebec: 'Canada',
  'british columbia': 'Canada', alberta: 'Canada', manitoba: 'Canada',
  us: 'United States', usa: 'United States', 'united states': 'United States',
  'united states of america': 'United States',
  gb: 'United Kingdom', uk: 'United Kingdom', 'united kingdom': 'United Kingdom',
  au: 'Australia', australia: 'Australia',
  sg: 'Singapore', singapore: 'Singapore',
  fr: 'France', france: 'France', de: 'Germany', germany: 'Germany',
  jp: 'Japan', japan: 'Japan', br: 'Brazil', brazil: 'Brazil',
  nl: 'Netherlands', netherlands: 'Netherlands', es: 'Spain', spain: 'Spain',
  it: 'Italy', italy: 'Italy', ch: 'Switzerland', switzerland: 'Switzerland',
  ie: 'Ireland', ireland: 'Ireland', nz: 'New Zealand', 'new zealand': 'New Zealand',
  za: 'South Africa', 'south africa': 'South Africa',
  kr: 'South Korea', 'south korea': 'South Korea',
}

function resolveBrabbleCountry(
  payload: Record<string, unknown>,
  city: string | undefined,
): string | undefined {
  const explicitCountry = [
    asString(payload.country),
    asString(payload.countryName),
    asString(payload.country_name),
  ].map(cleanListingText).find((value): value is string => Boolean(value))

  if (explicitCountry) {
    return BRABBLE_COUNTRY_ALIASES[explicitCountry.toLowerCase()] ?? explicitCountry
  }

  const countryCode = asString(payload.countryCode) ?? asString(payload.country_code)
  if (countryCode) {
    const mapped = BRABBLE_COUNTRY_ALIASES[countryCode.trim().toLowerCase()]
    if (mapped) return mapped
  }

  const locationParts = city?.split(',').map((part) => part.trim().toLowerCase()) ?? []
  const cityName = locationParts[0]
  if (cityName && BRABBLE_INDIAN_CITY_NAMES.has(cityName)) return 'India'

  // Never infer a country from generic labels such as "Remote" or ambiguous town names.
  const suffix = locationParts.at(-1)
  return suffix ? BRABBLE_COUNTRY_ALIASES[suffix] : undefined
}

function parseBrabbleTeamSize(value: string | undefined): { min?: number; max?: number } {
  if (!value) return {}
  const cleaned = value.trim()
  if (/^(individual|solo|single participant)$/i.test(cleaned)) return { min: 1, max: 1 }

  const soloOrTeams = cleaned.match(/solo\s+or\s+teams?\s+of\s+up\s+to\s+(\d{1,2})/i)
  const upTo = cleaned.match(/(?:up\s+to|at\s+most|maximum\s+of|max\.?\s*)\s*(\d{1,2})/i)
  if (soloOrTeams || upTo) {
    const max = Number((soloOrTeams ?? upTo)![1])
    return Number.isInteger(max) && max >= 1 && max <= 100 ? { min: 1, max } : {}
  }

  const single = cleaned.match(/^(\d{1,2})$/)
  if (single) {
    const size = Number(single[1])
    return size >= 1 && size <= 100 ? { min: size, max: size } : {}
  }

  const range = cleaned.match(/^\s*(\d+)\s*(?:-|–|to)\s*(\d+)\s*(?:members|people|participants|persons)?\s*$/i)
  if (!range) return {}
  const min = Number(range[1])
  const max = Number(range[2])
  if (!Number.isInteger(min) || !Number.isInteger(max) || min < 1 || max < min || max > 100) return {}
  return { min, max }
}

function cleanBrabbleDescription(value: string | undefined): string | undefined {
  const cleaned = cleanListingText(value)
  if (!cleaned || cleaned.length < 20) return undefined
  if (/(?:via\s+(?:unstop|devpost|hack2skill|brabble)|register before the deadline|free to browse|no account|put it in your calendar)/i.test(cleaned)) return undefined
  return cleaned
}

function normalizeBrabbleLocation(value: string | undefined): string | undefined {
  const cleaned = cleanListingText(value)
  if (!cleaned) return undefined
  if (/^(?:remote|online|virtual|worldwide|global)$/i.test(cleaned)) return undefined
  if (/^[a-z][a-z0-9-]*20\d{2}$/i.test(cleaned.replace(/\s+/g, ''))) return undefined
  return cleaned
}

function isBrabbleAudienceTag(value: string): boolean {
  return /^all$/i.test(value) || /\b(?:open to|students?|professionals?|school|college|university|undergraduates?|postgraduates?|graduates?|management(?: students?)?|developers?|anyone|everyone|ages?\s+\d|women|female|male|residents?|citizens?|high school|teams? only|individuals? only)\b/i.test(value)
}

function buildBrabbleMetadataSummary(payload: Record<string, unknown>): string | undefined {
  const lines = [
    'Metadata overview: Brabble.ai does not provide a full organiser-written event brief in this listing. The points below are limited to information supplied by the source.',
  ]
  const organizer = cleanListingText(asString(payload.organiser))
  const platform = cleanListingText(asString(payload.platform))
  const mode = normalizeEventMode(asString(payload.mode))
  const location = normalizeBrabbleLocation(asString(payload.city))
  const team = cleanListingText(asString(payload.team))
  const prize = isRecord(payload.prize) ? payload.prize : {}
  const prizeLabel = cleanListingText(asString(prize.label))
  const fee = cleanListingText(asString(payload.fee))
  const tags = asStringArray(payload.eligibility)?.filter((tag) => cleanListingText(tag)) ?? []

  if (organizer) lines.push(`Organizer: ${organizer}`)
  if (platform) lines.push(`Listed on: ${platform}`)
  if (mode) lines.push(`Format: ${mode === 'online' ? 'Online' : mode === 'in_person' ? 'In person' : mode === 'hybrid' ? 'Hybrid' : 'Unknown'}`)
  if (location) lines.push(`Location or venue: ${location}`)
  if (team) lines.push(`Team requirement shown by the source: ${team}`)
  if (prizeLabel) lines.push(`Prize shown by the source: ${prizeLabel}`)
  if (!prizeLabel && asNumber(prize.inr) != null) lines.push(`Prize amount shown by the source: ₹${asNumber(prize.inr)!.toLocaleString('en-IN')}`)
  if (fee) lines.push(`Entry fee shown by the source: ${fee}`)
  if (tags.length > 0) lines.push(`Source tags: ${tags.join(', ')}`)

  return lines.length > 1 ? lines.join('\n') : undefined
}

function parseBrabbleFee(value: string | undefined): { amount?: number; currency?: string } {
  if (!value) return {}
  if (/^free$/i.test(value.trim())) return { amount: 0, currency: 'INR' }
  const match = value.match(/^\s*(?:₹|INR\s*)\s*([\d,]+(?:\.\d+)?)\s*$/i)
  if (!match) return {}
  const amount = Number(match[1].replace(/,/g, ''))
  const safeAmount = safeDatabaseMoney(amount)
  return safeAmount !== undefined ? { amount: safeAmount, currency: 'INR' } : {}
}

const MAX_DATABASE_MONEY = 9_999_999_999.99

function safeDatabaseMoney(value: number | undefined): number | undefined {
  if (value === undefined || value < 0 || value > MAX_DATABASE_MONEY) return undefined
  return Math.round(value * 100) / 100
}

export class ConfiguredJsonApiAdapter implements SourceAdapter {
  readonly name: string
  readonly sourceType = 'official_api' as const
  readonly trustLevel: SourceTrust
  readonly baseUrl: string
  readonly supported = true
  readonly accessNotes =
    'For official, documented APIs only. Requires explicit source verification, terms review, and credentials in server-side secrets. Do not enable without verifying permitted access.'

  private readonly apiUrl: string
  private readonly recordsPath: string
  private readonly transport?: AdapterTransport
  private readonly maxRecords?: number

  constructor(config: AdapterConfig & { recordsPath?: string }, transport?: AdapterTransport) {
    this.name = config.name
    this.baseUrl = config.baseUrl
    this.apiUrl = config.apiUrl ?? config.baseUrl
    this.recordsPath = config.recordsPath ?? config.sourceRecordPath ?? 'items'
    this.trustLevel = config.trustedOfficial === true ? 'trusted_official' : 'untrusted'
    this.transport = transport
    this.maxRecords = config.maxRecords
  }

  async discover(signal?: AbortSignal): Promise<SourceAdapterResult> {
    try {
      if (!this.transport) return unavailableTransportResult()
      const data = await this.transport.fetchJson(this.apiUrl, signal)
      const records = extractJsonRecords(data, this.recordsPath)
      if (this.maxRecords !== undefined && records.length > this.maxRecords) {
        throw new Error('API record count exceeds the configured limit.')
      }
      return {
        events: records.map(mapJsonRecord),
        errors: [],
        sourceHealth: 'healthy',
      }
    } catch (error) {
      return {
        events: [],
        errors: [safeAdapterError(error)],
        sourceHealth: 'failed',
      }
    }
  }

  normalize(raw: RawDiscoveredEvent): NormalizedHackathon {
    const p = raw.rawPayload
    return normalizeEvent({
      title: asString(p.title) ?? asString(p.name) ?? raw.title,
      description: asString(p.description),
      organizerName: asString(p.organizerName) ?? asString(p.organizer),
      officialUrl: asString(p.officialEventUrl) ?? asString(p.officialUrl),
      organizerWebsiteUrl: asString(p.organizerWebsiteUrl),
      officialEventUrl: asString(p.officialEventUrl),
      discoverySourceUrl: asString(p.discoverySourceUrl) ?? raw.externalUrl,
      registrationUrl: asString(p.registrationUrl),
      registrationHostName: hostnameFromUrl(asString(p.registrationUrl)),
      registrationHostType: 'unknown',
      cancelled: typeof p.cancelled === 'boolean' ? p.cancelled : undefined,
      sourceName: this.name,
      sourceUrl: this.apiUrl,
      sourceRecordId: raw.sourceRecordId,
      mode: normalizeEventMode(asString(p.mode)),
      location: asString(p.location),
      country: asString(p.country),
      themes: asStringArray(p.themes),
      skills: asStringArray(p.skills),
      technologies: asStringArray(p.technologies),
      difficulty: asString(p.difficulty),
      eligibility: asString(p.eligibility),
      eligibleBranches: asStringArray(p.eligible_branches) ?? asStringArray(p.eligibleBranches),
      eligibleYears: asStringArray(p.eligible_years) ?? asStringArray(p.eligibleYears),
      teamSizeMin: asNumber(p.teamSizeMin),
      teamSizeMax: asNumber(p.teamSizeMax),
      prizeDescription: asString(p.prizeDescription),
      prizeAmount: asNumber(p.prizeAmount),
      currency: asString(p.currency),
      entryFee: asNumber(p.entryFee),
      registrationStartAt: asString(p.registrationStartAt),
      registrationDeadline: asString(p.registrationDeadline),
      eventStartAt: asString(p.eventStartAt),
      eventEndAt: asString(p.eventEndAt),
      submissionDeadline: asString(p.submissionDeadline),
      lastCheckedAt: new Date().toISOString(),
    })
  }
}

export function parseFeed(xml: string, feedUrl: string): RawDiscoveredEvent[] {
  const items = parseXmlItems(xml)
  return items.map((item) => {
    const link = item.link && isValidHttpUrl(item.link) ? item.link : null
    const guid = item.guid ?? item.id ?? link
    return {
      sourceRecordId: guid,
      externalUrl: link,
      title: item.title ?? null,
      rawPayload: {
        ...item,
        feedUrl,
      },
    }
  })
}

interface FeedItem {
  title?: string
  description?: string
  link?: string
  guid?: string
  id?: string
  pubDate?: string
  eventStartAt?: string
  eventEndAt?: string
  registrationDeadline?: string
}

function parseXmlItems(xml: string): FeedItem[] {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error('Unsupported XML declaration')
  if (XMLValidator.validate(xml) !== true) throw new Error('Invalid XML feed')

  const parser = new XMLParser({
    allowBooleanAttributes: false,
    attributeNamePrefix: '@_',
    cdataPropName: '#cdata',
    ignoreAttributes: false,
    parseTagValue: false,
    processEntities: false,
    trimValues: true,
  })
  const parsed: unknown = parser.parse(xml)
  if (!isRecord(parsed)) throw new Error('Invalid XML feed structure')

  const rss = asRecord(parsed.rss)
  if (rss) {
    const channel = asRecord(rss.channel)
    if (!channel) throw new Error('Invalid RSS feed structure')
    return asArray(channel.item).map(parseRssItem)
  }

  const atom = asRecord(parsed.feed)
  if (atom) return asArray(atom.entry).map(parseAtomItem)
  throw new Error('Unsupported RSS/Atom feed structure')
}

function parseRssItem(value: unknown): FeedItem {
  const item = asRecord(value)
  if (!item) throw new Error('Invalid RSS item')
  return {
    title: asText(item.title),
    description: asText(item.description) ?? asText(item['content:encoded']) ?? asText(item.summary),
    link: asText(item.link),
    guid: asText(item.guid),
    pubDate: asText(item.pubDate) ?? asText(item['dc:date']),
    eventStartAt: asText(item['event:start']) ?? asText(item.startDate),
    eventEndAt: asText(item['event:end']) ?? asText(item.endDate),
    registrationDeadline: asText(item.registrationDeadline),
  }
}

function parseAtomItem(value: unknown): FeedItem {
  const item = asRecord(value)
  if (!item) throw new Error('Invalid Atom entry')
  return {
    title: asText(item.title),
    description: asText(item.summary) ?? asText(item.content),
    link: atomLink(item.link),
    guid: asText(item.id),
    pubDate: asText(item.updated) ?? asText(item.published),
  }
}

function atomLink(value: unknown): string | undefined {
  const links = asArray(value)
  const alternate = links.find((item) => asRecord(item)?.['@_rel'] === 'alternate') ?? links[0]
  const link = asRecord(alternate)
  return link ? asText(link['@_href']) : asText(alternate)
}

function asText(value: unknown): string | undefined {
  if (typeof value === 'string') return decodeXml(value.trim()) || undefined
  const record = asRecord(value)
  if (!record) return undefined
  const text = record['#text'] ?? record['#cdata']
  return typeof text === 'string' ? decodeXml(text.trim()) || undefined : undefined
}

function decodeXml(value: string): string {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .trim()
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return isRecord(value) ? value : null
}

function asArray(value: unknown): unknown[] {
  if (value == null) return []
  return Array.isArray(value) ? value : [value]
}

export function extractJsonRecords(data: unknown, path: string): Record<string, unknown>[] {
  if (Array.isArray(data)) {
    if (!data.every(isRecord)) throw new Error('Invalid JSON API record list')
    return data
  }
  if (!isRecord(data)) throw new Error('Invalid JSON API response')
  const value = path.split('.').reduce<unknown>((acc, key) => (isRecord(acc) ? acc[key] : undefined), data)
  if (!Array.isArray(value) || !value.every(isRecord)) throw new Error('Invalid JSON API record list')
  return value
}

export function parseJsonResponse(body: string): unknown {
  try {
    return JSON.parse(body) as unknown
  } catch {
    throw new Error('Invalid JSON API response.')
  }
}

export function mapHackalendarRecord(record: Record<string, unknown>): RawDiscoveredEvent {
  const sourceRecordId = asString(record.id) ?? asString(record.slug) ?? null
  const listingUrl = asString(record.url)
  const externalUrl = listingUrl && isValidHttpUrl(listingUrl) ? listingUrl : null
  return {
    sourceRecordId,
    externalUrl,
    title: asString(record.name) ?? null,
    rawPayload: record,
  }
}

function mapJsonRecord(record: Record<string, unknown>): RawDiscoveredEvent {
  const sourceRecordId = asString(record.id) ?? asString(record.sourceRecordId) ?? asString(record.slug) ?? null
  const candidateUrl = asString(record.officialUrl) ?? asString(record.url) ?? asString(record.link)
  const externalUrl = candidateUrl && isValidHttpUrl(candidateUrl) ? candidateUrl : null
  return {
    sourceRecordId,
    externalUrl,
    title: asString(record.title) ?? asString(record.name) ?? null,
    rawPayload: record,
  }
}

function hostnameFromUrl(value: string | undefined): string | undefined {
  if (!value || !isValidHttpUrl(value)) return undefined
  try {
    return new URL(value).hostname.toLowerCase()
  } catch {
    return undefined
  }
}

function clampInteger(value: number | undefined, min: number, max: number, fallback: number): number {
  if (value === undefined || !Number.isFinite(value)) return fallback
  return Math.max(min, Math.min(max, Math.trunc(value)))
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined
}

function asNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim()) {
    const n = Number(value)
    if (Number.isFinite(n)) return n
  }
  return undefined
}

function asStringArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined
  const items = value.filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
  return items.length > 0 ? items : undefined
}

function unavailableTransportResult(): SourceAdapterResult {
  return {
    events: [],
    errors: ['Secure server transport is not configured.'],
    sourceHealth: 'failed',
  }
}

function safeAdapterError(error: unknown): string {
  if (error instanceof Error && error.name === 'SafeFetchError') return error.message
  return 'Source retrieval or parsing failed.'
}