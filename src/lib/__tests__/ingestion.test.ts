import { describe, expect, it } from 'vitest'
import {
  deduplicateEvent,
  getAdminReviewUpdate,
  isExpiredForRefresh,
  normalizeEvent,
  normalizeEventMode,
  scoreConfidence,
  toHackathonInsert,
  validateNormalizedEvent,
} from '../ingestion'
import {
  ConfiguredJsonApiAdapter,
  extractJsonRecords,
  parseFeed,
  parseJsonResponse,
} from '../ingestionAdapters'

describe('ingestion normalization', () => {
  it('normalizes unknown/empty fields to null and cleans URLs', () => {
    const normalized = normalizeEvent({
      title: '  AI   Challenge  ',
      organizerName: '  Open   Org  ',
      officialUrl: 'javascript:alert(1)',
      registrationUrl: 'https://example.com/register',
      mode: 'online',
      themes: [' AI ', '', 'Robotics'],
      teamSizeMin: 0,
      teamSizeMax: 4,
      registrationDeadline: '2026-12-01T10:00:00Z',
    })

    expect(normalized.title).toBe('AI Challenge')
    expect(normalized.organizerName).toBe('Open Org')
    expect(normalized.officialUrl).toBeNull()
    expect(normalized.registrationUrl).toBe('https://example.com/register')
    expect(normalized.mode).toBe('online')
    expect(normalized.themes).toEqual(['AI', 'Robotics'])
    expect(normalized.teamSizeMin).toBeNull()
    expect(normalized.teamSizeMax).toBe(4)
  })

  it('normalizes known event mode variants and leaves unknown values unset', () => {
    expect(normalizeEventMode('virtual')).toBe('online')
    expect(normalizeEventMode('REMOTE')).toBe('online')
    expect(normalizeEventMode('online')).toBe('online')
    expect(normalizeEventMode('on-site')).toBe('in_person')
    expect(normalizeEventMode('physical')).toBe('in_person')
    expect(normalizeEventMode('hybrid event')).toBe('hybrid')
    expect(normalizeEventMode('unrecognized')).toBeNull()
    expect(normalizeEventMode(null)).toBeNull()
  })
})

describe('ingestion validation', () => {
  it('rejects records missing required title/url and invalid dates', () => {
    const normalized = normalizeEvent({
      title: null,
      officialUrl: null,
      registrationUrl: null,
      registrationStartAt: '2026-12-10T00:00:00Z',
      registrationDeadline: '2026-12-01T00:00:00Z',
    })
    const result = validateNormalizedEvent(normalized)
    expect(result.valid).toBe(false)
    expect(result.issues.some((i) => i.field === 'title')).toBe(true)
    expect(result.issues.some((i) => i.field === 'official_url')).toBe(true)
  })
})

describe('confidence scoring', () => {
  const completeEvent = () =>
    normalizeEvent({
      title: 'Trusted Hackathon',
      officialUrl: 'https://example.com/hack',
      registrationUrl: 'https://example.com/register',
      organizerName: 'Example Org',
      description: 'A real event',
      registrationDeadline: '2099-01-01T00:00:00Z',
      mode: 'online',
      sourceName: 'Test Source',
      sourceUrl: 'https://source.example.com/feed',
      sourceRecordId: 'abc-123',
    })

  it('auto-publishes a high-confidence record from an explicitly trusted official source without verifying it', () => {
    const normalized = completeEvent()
    const validation = validateNormalizedEvent(normalized)
    const confidence = scoreConfidence(normalized, validation.issues, 'trusted_official')
    const payload = toHackathonInsert(normalized, confidence)

    expect(validation.valid).toBe(true)
    expect(confidence.score).toBeGreaterThanOrEqual(85)
    expect(confidence.shouldAutoPublish).toBe(true)
    expect(confidence.requiresReview).toBe(false)
    expect(payload.publication_status).toBe('published')
    expect(payload.verification_status).toBe('pending')
  })

  it('requires review for a high-confidence record from an untrusted source', () => {
    const normalized = completeEvent()
    const confidence = scoreConfidence(normalized, validateNormalizedEvent(normalized).issues)

    expect(confidence.score).toBeGreaterThanOrEqual(85)
    expect(confidence.shouldAutoPublish).toBe(false)
    expect(confidence.requiresReview).toBe(true)
  })

  it('keeps trusted, evidence-backed mid-confidence records as drafts', () => {
    const normalized = normalizeEvent({
      ...completeEvent(),
      description: null,
      mode: null,
      sourceRecordId: null,
      sourceName: null,
      sourceUrl: null,
    })
    const confidence = scoreConfidence(normalized, validateNormalizedEvent(normalized).issues, 'trusted_official')
    const payload = toHackathonInsert(normalized, confidence)

    expect(confidence.score).toBeGreaterThanOrEqual(60)
    expect(confidence.score).toBeLessThan(85)
    expect(confidence.hasSufficientEvidence).toBe(true)
    expect(confidence.shouldAutoPublish).toBe(false)
    expect(confidence.requiresReview).toBe(false)
    expect(payload.publication_status).toBe('draft')
  })

  it('sends uncertain records to review', () => {
    const normalized = normalizeEvent({
      title: 'Maybe Hackathon',
      officialUrl: 'https://example.com/maybe',
      sourceName: 'Test Source',
    })
    const validation = validateNormalizedEvent(normalized)
    const confidence = scoreConfidence(normalized, validation.issues, 'trusted_official')
    expect(confidence.shouldAutoPublish).toBe(false)
    expect(confidence.requiresReview).toBe(true)
  })

  it('requires review when the registration URL is missing', () => {
    const normalized = normalizeEvent({
      title: 'Reviewable Hackathon',
      officialUrl: 'https://example.com/reviewable',
      organizerName: 'Example Org',
      description: 'Details',
      registrationDeadline: '2099-01-01T00:00:00Z',
      sourceName: 'Test Source',
      sourceUrl: 'https://source.example.com/feed',
    })
    const confidence = scoreConfidence(normalized, validateNormalizedEvent(normalized).issues, 'trusted_official')

    expect(confidence.score).toBeGreaterThanOrEqual(60)
    expect(confidence.shouldAutoPublish).toBe(false)
    expect(confidence.requiresReview).toBe(true)
    expect(confidence.hasSufficientEvidence).toBe(false)
  })

  it('requires review when essential dates conflict', () => {
    const normalized = normalizeEvent({
      ...completeEvent(),
      registrationStartAt: '2099-01-10T00:00:00Z',
      registrationDeadline: '2099-01-01T00:00:00Z',
    })
    const validation = validateNormalizedEvent(normalized)
    const confidence = scoreConfidence(normalized, validation.issues, 'trusted_official')

    expect(validation.valid).toBe(false)
    expect(confidence.validationPassed).toBe(false)
    expect(confidence.shouldAutoPublish).toBe(false)
    expect(confidence.requiresReview).toBe(true)
  })

  it('requires review for low-confidence records, even from a trusted source', () => {
    const normalized = normalizeEvent({ title: 'Incomplete event', officialUrl: 'https://example.com/event' })
    const confidence = scoreConfidence(normalized, validateNormalizedEvent(normalized).issues, 'trusted_official')

    expect(confidence.score).toBeLessThan(60)
    expect(confidence.shouldAutoPublish).toBe(false)
    expect(confidence.requiresReview).toBe(true)
  })

  it('sets verification only through an explicit admin decision', () => {
    expect(getAdminReviewUpdate('approve')).toEqual({
      verification_status: 'verified',
      publication_status: 'published',
    })
    expect(getAdminReviewUpdate('reject')).toEqual({
      verification_status: 'rejected',
      publication_status: 'archived',
    })
  })
})

describe('configured source trust', () => {
  it('defaults sources to untrusted and requires explicit official-source configuration', () => {
    const defaultsToUntrusted = new ConfiguredJsonApiAdapter({
      name: 'Example API',
      baseUrl: 'https://example.com/api',
    })
    const explicitlyTrusted = new ConfiguredJsonApiAdapter({
      name: 'Example Official API',
      baseUrl: 'https://example.com/api',
      trustedOfficial: true,
    })

    expect(defaultsToUntrusted.trustLevel).toBe('untrusted')
    expect(explicitlyTrusted.trustLevel).toBe('trusted_official')
  })
})

describe('deduplication', () => {
  it('matches by normalized official URL', () => {
    const event = normalizeEvent({ title: 'A', officialUrl: 'https://Example.com/event/' })
    const result = deduplicateEvent(event, [
      { id: 'h1', title: 'A', organizer_name: 'Org', official_url: 'https://example.com/event', source_name: null, source_record_id: null },
    ])
    expect(result).toEqual({ action: 'update', matchedHackathonId: 'h1', reason: 'Matched by normalized official URL.' })
  })

  it('flags title+organizer match for review', () => {
    const event = normalizeEvent({ title: 'Same Event', organizerName: 'Same Org', officialUrl: 'https://example.com/a' })
    const result = deduplicateEvent(event, [
      { id: 'h2', title: 'Same  Event', organizer_name: 'Same Org', official_url: 'https://example.com/b', source_name: null, source_record_id: null },
    ])
    expect(result.action).toBe('review')
    expect(result.matchedHackathonId).toBe('h2')
  })
})

describe('refresh/expiration', () => {
  it('treats past events as expired', () => {
    expect(isExpiredForRefresh({ eventEndAt: '2000-01-01T00:00:00Z', registrationDeadline: null, eventStartAt: null })).toBe(true)
    expect(isExpiredForRefresh({ eventEndAt: '2099-01-01T00:00:00Z', registrationDeadline: null, eventStartAt: null })).toBe(false)
  })
})

describe('RSS parsing', () => {
  it('extracts items from RSS feed', () => {
    const xml = `<?xml version="1.0"?><rss><channel><item><title>Hack One</title><link>https://example.com/h1</link><guid>g1</guid><description>Desc</description></item></channel></rss>`
    const items = parseFeed(xml, 'https://example.com/feed.xml')
    expect(items).toHaveLength(1)
    expect(items[0].title).toBe('Hack One')
    expect(items[0].externalUrl).toBe('https://example.com/h1')
    expect(items[0].sourceRecordId).toBe('g1')
  })

  it('extracts Atom entries and alternate links', () => {
    const xml = '<feed xmlns="http://www.w3.org/2005/Atom"><entry><id>urn:event:1</id><title>Atom Event</title><link rel="alternate" href="https://example.com/event" /><summary>Details</summary></entry></feed>'
    const [item] = parseFeed(xml, 'https://example.com/atom.xml')

    expect(item?.title).toBe('Atom Event')
    expect(item?.externalUrl).toBe('https://example.com/event')
    expect(item?.sourceRecordId).toBe('urn:event:1')
    expect(item?.rawPayload.description).toBe('Details')
  })

  it('does not fabricate missing title or link fields', () => {
    const [item] = parseFeed('<rss><channel><item><guid>record-1</guid></item></channel></rss>', 'https://example.com/feed.xml')
    expect(item?.title).toBeNull()
    expect(item?.externalUrl).toBeNull()
  })

  it('rejects malformed XML and entity declarations', () => {
    expect(() => parseFeed('<rss><channel><item><title>Broken</channel></rss>', 'https://example.com/feed.xml')).toThrow()
    expect(() =>
      parseFeed(
        '<!DOCTYPE rss [<!ENTITY x SYSTEM "file:///etc/passwd">]><rss><channel /></rss>',
        'https://example.com/feed.xml',
      ),
    ).toThrow()
  })

  it('rejects invalid JSON and unexpected API record shapes', () => {
    expect(() => parseJsonResponse('{')).toThrow()
    expect(() => extractJsonRecords({ records: [] }, 'items')).toThrow()
    expect(extractJsonRecords({ items: [{ id: 'one' }] }, 'items')).toEqual([{ id: 'one' }])
  })

  it('reports configured JSON APIs with invalid response schemas as failed', async () => {
    const adapter = new ConfiguredJsonApiAdapter(
      { name: 'Test API', baseUrl: 'https://example.com/api' },
      {
        fetchText: async () => '',
        fetchJson: async () => ({ records: [] }),
      },
    )
    const result = await adapter.discover()

    expect(result.events).toEqual([])
    expect(result.sourceHealth).toBe('failed')
    expect(result.errors).toHaveLength(1)
  })
})