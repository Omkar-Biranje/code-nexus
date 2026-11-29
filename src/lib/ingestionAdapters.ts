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
  maxRecords?: number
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
      officialUrl: asString(payload.link) ?? raw.externalUrl,
      registrationUrl: asString(payload.registrationUrl),
      sourceName: this.name,
      sourceUrl: this.feedUrl,
      sourceRecordId: raw.sourceRecordId,
      mode: normalizeEventMode(asString(payload.mode)),
      location: asString(payload.location),
      country: asString(payload.country),
      eventStartAt: asString(payload.eventStartAt),
      eventEndAt: asString(payload.eventEndAt),
      registrationDeadline: asString(payload.registrationDeadline),
      submissionDeadline: asString(payload.submissionDeadline),
      lastCheckedAt: new Date().toISOString(),
    })
  }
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
      officialUrl: asString(p.officialUrl) ?? asString(p.url) ?? raw.externalUrl,
      registrationUrl: asString(p.registrationUrl),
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