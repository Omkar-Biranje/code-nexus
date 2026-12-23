import { describe, expect, it } from 'vitest'
import {
  deduplicateEvent,
  getAdminReviewUpdate,
  isExpiredForRefresh,
  normalizeEvent,
  normalizeEventMode,
  scoreConfidence,
  toHackathonInsert,
  toHackathonUpdate,
  validateNormalizedEvent,
} from '../ingestion'
import {
  BrabbleJsonApiAdapter,
  ConfiguredJsonApiAdapter,
  HackalendarJsonApiAdapter,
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

  it('normalizes explicit structured branch and year eligibility values', () => {
    const normalized = normalizeEvent({
      title: 'Eligibility normalization',
      eligibleBranches: [' CSE ', 'ECE', ''],
      eligibleYears: ['1st Year', ' 2nd Year '],
    })

    expect(normalized.eligibleBranches).toEqual(['CSE', 'ECE'])
    expect(normalized.eligibleYears).toEqual(['1st Year', '2nd Year'])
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

describe('structured eligibility persistence', () => {
  it('writes explicit structured eligibility on insert and does not erase it on a sparse refresh', () => {
    const normalized = normalizeEvent({
      title: 'Eligibility persistence',
      officialUrl: 'https://example.com/eligibility',
      registrationUrl: 'https://example.com/register',
      organizerName: 'Example Org',
      registrationDeadline: '2099-01-01T00:00:00Z',
      sourceName: 'Test Source',
      sourceUrl: 'https://source.example.com/feed',
      sourceRecordId: 'eligibility-1',
      eligibleBranches: ['CSE', 'ECE'],
      eligibleYears: ['1st Year', '2nd Year'],
    })
    const confidence = scoreConfidence(normalized, validateNormalizedEvent(normalized).issues, 'trusted_curated')
    const inserted = toHackathonInsert(normalized, confidence)

    expect(inserted.eligible_branches).toEqual(['CSE', 'ECE'])
    expect(inserted.eligible_years).toEqual(['1st Year', '2nd Year'])
    expect(inserted.registration_waitlist_enabled).toBe(false)

    const sparseRefresh = normalizeEvent({
      title: 'Eligibility persistence',
      officialUrl: 'https://example.com/eligibility',
      registrationUrl: 'https://example.com/register',
    })
    const sparseConfidence = scoreConfidence(sparseRefresh, validateNormalizedEvent(sparseRefresh).issues, 'trusted_curated')
    const update = toHackathonUpdate(sparseRefresh, sparseConfidence)

    expect(update).not.toHaveProperty('eligible_branches')
    expect(update).not.toHaveProperty('eligible_years')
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

  it('does not award a perfect score to otherwise-complete records missing a description', () => {
    const normalized = normalizeEvent({
      ...completeEvent(),
      description: null,
      discoverySourceUrl: 'https://source.example.com/listings/abc-123',
    })
    const confidence = scoreConfidence(normalized, validateNormalizedEvent(normalized).issues, 'trusted_curated')

    expect(confidence.score).toBe(90)
    expect(confidence.shouldAutoPublish).toBe(true)
    expect(confidence.requiresReview).toBe(false)
  })

  it('does not treat a placeholder organizer as evidence for a curated source', () => {
    const normalized = normalizeEvent({
      ...completeEvent(),
      organizerName: 'N/A',
      discoverySourceUrl: 'https://source.example.com/listings/abc-123',
    })
    const confidence = scoreConfidence(normalized, validateNormalizedEvent(normalized).issues, 'trusted_curated')

    expect(normalized.organizerName).toBeNull()
    expect(confidence.hasSufficientEvidence).toBe(false)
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

describe('Hackalendar curated API adapter', () => {
  it('uses the documented single-page API and keeps listing and registration URLs distinct', async () => {
    const requestedUrls: string[] = []
    const transport = {
      fetchText: async () => '',
      fetchJson: async (url: string) => {
        requestedUrls.push(url)
        return {
          meta: { total: 2 },
          data: [{
            id: 'event-1',
            slug: 'a51-ai-bio-hackathon',
            name: 'A51 AI x Bio Hackathon',
            url: 'https://hackalendar.com/e/a51-ai-bio-hackathon',
            description: 'A curated event description.',
            startsAt: '2026-12-01T09:00:00.000Z',
            endsAt: '2026-12-02T18:00:00.000Z',
            timezone: 'Europe/Paris',
            location: 'Paris',
            countryCode: 'FR',
            mode: 'in_person',
            themes: ['ai', 'health'],
            isFree: true,
            organizer: 'A51',
            registrationUrl: 'https://lu.ma/example',
            cancelled: false,
          }, {
            id: 'event-2',
            name: 'Second Hackathon',
            url: 'https://hackalendar.com/e/second',
            organizer: 'Second Org',
            registrationUrl: 'https://events.agorize.com/second',
            startsAt: '2026-12-10',
          }],
        }
      },
    }
    const adapter = new HackalendarJsonApiAdapter({
      name: 'Hackalendar',
      baseUrl: 'https://hackalendar.com/api/events',
      apiUrl: 'https://hackalendar.com/api/events',
      trustedCurated: true,
      pageSize: 2,
      maxRecords: 200,
    }, transport)

    const discovered = await adapter.discover()
    expect(discovered.sourceHealth).toBe('healthy')
    expect(discovered.errors).toEqual([])
    expect(discovered.events).toHaveLength(2)
    expect(requestedUrls).toHaveLength(1)
    expect(new URL(requestedUrls[0]!).searchParams.get('limit')).toBe('2')
    expect(new URL(requestedUrls[0]!).searchParams.has('offset')).toBe(false)

    const normalized = adapter.normalize(discovered.events[0]!)
    expect(normalized.title).toBe('A51 AI x Bio Hackathon')
    expect(normalized.officialUrl).toBeNull()
    expect(normalized.officialEventUrl).toBeNull()
    expect(normalized.organizerWebsiteUrl).toBeNull()
    expect(normalized.discoverySourceUrl).toBe('https://hackalendar.com/e/a51-ai-bio-hackathon')
    expect(normalized.registrationUrl).toBe('https://lu.ma/example')
    expect(normalized.registrationHostType).toBe('unknown')
    expect(normalized.registrationHostName).toBe('lu.ma')
    expect(normalized.eventStartAt).toBe('2026-12-01T09:00:00.000Z')
    expect(normalized.entryFee).toBe(0)
    expect(normalized.themes).toEqual(['ai', 'health'])
  })

  it('auto-publishes complete curated discoveries as pending, never verified', async () => {
    const adapter = new HackalendarJsonApiAdapter({
      name: 'Hackalendar',
      baseUrl: 'https://hackalendar.com/api/events',
      trustedCurated: true,
    }, {
      fetchText: async () => '',
      fetchJson: async () => ({
        meta: { hasMore: false },
        data: [{
          id: 'event-1',
          name: 'A51 AI x Bio Hackathon',
          url: 'https://hackalendar.com/e/a51-ai-bio-hackathon',
          description: 'A curated event description.',
          startsAt: '2026-12-01T09:00:00.000Z',
          endsAt: '2026-12-02T18:00:00.000Z',
          mode: 'in_person',
          organizer: 'A51',
          registrationUrl: 'https://lu.ma/example',
          isFree: true,
        }],
      }),
    })
    const discovered = await adapter.discover()
    const normalized = adapter.normalize(discovered.events[0]!)
    const confidence = scoreConfidence(normalized, validateNormalizedEvent(normalized).issues, adapter.trustLevel)
    const payload = toHackathonInsert(normalized, confidence)

    expect(confidence.shouldAutoPublish).toBe(true)
    expect(confidence.requiresReview).toBe(false)
    expect(payload.publication_status).toBe('published')
    expect(payload.verification_status).toBe('pending')
    expect(payload.event_origin).toBe('external')
    expect(payload.registration_host_type).toBe('unknown')
  })

  it('keeps cancelled and incomplete facts explicit', async () => {
    const adapter = new HackalendarJsonApiAdapter({
      name: 'Hackalendar',
      baseUrl: 'https://hackalendar.com/api/events',
    }, {
      fetchText: async () => '',
      fetchJson: async () => ({
        meta: { hasMore: false },
        data: [{
          id: 'cancelled-event',
          name: 'Cancelled Event',
          url: 'https://hackalendar.com/e/cancelled-event',
          cancelled: true,
        }],
      }),
    })
    const discovered = await adapter.discover()
    const normalized = adapter.normalize(discovered.events[0]!)
    expect(normalized.cancelled).toBe(true)
    expect(normalized.registrationUrl).toBeNull()
    expect(normalized.eventStartAt).toBeNull()
    expect(normalized.organizerName).toBeNull()
  })
})

describe('Brabble curated API adapter', () => {
  const competition = {
    id: 'unstop-123456',
    title: 'Global AI Build Challenge',
    organiser: 'Example Foundation',
    type: 'HACKATHON',
    kind: 'competition',
    platform: 'Unstop',
    url: 'https://unstop.com/hackathons/global-ai-build',
    shareUrl: 'https://brabble.ai/s/unstop-123456',
    deadline: '2027-02-10T18:30:00.000Z',
    mode: 'ONLINE',
    city: '',
    prize: { label: '₹1L', inr: 100000 },
    team: '1-4',
    fee: 'Free',
    eligibility: ['Open to all college students'],
    registered: 312,
  }

  it('follows total/offset pagination and preserves organiser and Brabble URLs separately', async () => {
    const requestedUrls: string[] = []
    const refreshedAt = new Date().toISOString()
    const adapter = new BrabbleJsonApiAdapter({
      name: 'Brabble.ai',
      baseUrl: 'https://brabble.ai/api/listings?hub=hackathons',
      apiUrl: 'https://brabble.ai/api/listings?hub=hackathons',
      trustedCurated: true,
      pageSize: 1,
      maxPages: 5,
      maxRecords: 10,
    }, {
      fetchText: async () => '',
      fetchJson: async (url: string) => {
        requestedUrls.push(url)
        const offset = Number(new URL(url).searchParams.get('offset'))
        if (offset === 0) {
          return {
            refreshedAt,
            total: 2,
            offset: 0,
            limit: 1,
            attribution: 'Please credit Brabble.ai and link back.',
            listings: [competition],
          }
        }
        return {
          refreshedAt,
          total: 2,
          offset: 1,
          limit: 1,
          attribution: 'Please credit Brabble.ai and link back.',
          listings: [{
            id: 'devpost-456',
            title: 'Open Source Weekend',
            organiser: 'Open Source Group',
            kind: 'contest',
            platform: 'Devpost',
            url: 'https://devpost.com/hackathons/open-source-weekend',
            shareUrl: 'https://brabble.ai/s/devpost-456',
            deadline: '2027-03-01T09:00:00.000Z',
            mode: 'HYBRID',
            city: 'Bengaluru',
            prize: { label: 'See listing', inr: null },
            team: 'Individual',
            fee: '₹500',
            eligibility: ['Students and independent builders'],
            registered: null,
          }],
        }
      },
    })

    const discovered = await adapter.discover()
    expect(discovered.sourceHealth).toBe('healthy')
    expect(discovered.errors).toEqual([])
    expect(discovered.events).toHaveLength(2)
    expect(new URL(requestedUrls[0]!).searchParams.get('hub')).toBe('hackathons')
    expect(new URL(requestedUrls[0]!).searchParams.get('limit')).toBe('1')
    expect(new URL(requestedUrls[0]!).searchParams.get('offset')).toBe('0')
    expect(new URL(requestedUrls[1]!).searchParams.get('offset')).toBe('1')
    expect(discovered.events[0]!.rawPayload._brabbleSourceMeta).toMatchObject({
      refreshedAt,
      attribution: 'Please credit Brabble.ai and link back.',
      total: 2,
    })

    const first = adapter.normalize(discovered.events[0]!)
    expect(first.title).toBe('Global AI Build Challenge')
    expect(first.organizerName).toBe('Example Foundation')
    expect(first.officialEventUrl).toBe('https://unstop.com/hackathons/global-ai-build')
    expect(first.registrationUrl).toBe('https://unstop.com/hackathons/global-ai-build')
    expect(first.discoverySourceUrl).toBe('https://brabble.ai/s/unstop-123456')
    expect(first.registrationHostType).toBe('official_event_platform')
    expect(first.registrationHostName).toBe('Unstop')
    expect(first.registrationDeadline).toBe('2027-02-10T18:30:00.000Z')
    expect(first.eventStartAt).toBeNull()
    expect(first.teamSizeMin).toBe(1)
    expect(first.teamSizeMax).toBe(4)
    expect(first.entryFee).toBe(0)
    expect(first.prizeAmount).toBe(100000)
    expect(first.currency).toBe('INR')
    expect(first.eligibility).toBe('Open to all college students')
    expect(first.descriptionSource).toBe('metadata_summary')
    expect(first.description).toContain('not provide a full organiser-written event brief')
    expect(first.description).toContain('Listed on: Unstop')

    const second = adapter.normalize(discovered.events[1]!)
    expect(second.registrationDeadline).toBeNull()
    expect(second.eventStartAt).toBe('2027-03-01T09:00:00.000Z')
    expect(second.entryFee).toBe(500)
    expect(second.prizeDescription).toBeNull()
    expect(second.prizeAmount).toBeNull()
    expect(second.country).toBe('India')
  })

  it('parses single-person and maximum team sizes and separates source tags from eligibility', () => {
    const adapter = new BrabbleJsonApiAdapter({
      name: 'Brabble.ai',
      baseUrl: 'https://brabble.ai/api/listings?hub=hackathons',
      trustedCurated: true,
    })
    const makeEvent = (team: string, eligibility: string[]) => adapter.normalize({
      sourceRecordId: 'team-test',
      externalUrl: 'https://brabble.ai/s/team-test',
      title: 'Team Size Test',
      rawPayload: { ...competition, id: 'team-test', title: 'Team Size Test', team, eligibility },
    })

    expect(makeEvent('1', []).teamSizeMin).toBe(1)
    expect(makeEvent('1', []).teamSizeMax).toBe(1)
    expect(makeEvent('Up to 4', []).teamSizeMin).toBe(1)
    expect(makeEvent('Up to 4', []).teamSizeMax).toBe(4)
    expect(makeEvent('Solo or teams of up to 5', []).teamSizeMax).toBe(5)

    const tagged = makeEvent('2 to 4', ['Beginner Friendly', 'Machine Learning/AI', 'Quantum'])
    expect(tagged.difficulty).toBe('Beginner Friendly')
    expect(tagged.themes).toEqual(['Machine Learning/AI', 'Quantum'])
    expect(tagged.eligibility).toBeNull()

    const audience = makeEvent('2 to 4', ['Engineering Students', 'Postgraduate', 'Undergraduate', 'Management'])
    expect(audience.eligibility).toBe('Engineering Students; Postgraduate; Undergraduate; Management')
  })

  it('passes through explicit branch/year arrays without guessing from broad audience labels', () => {
    const adapter = new BrabbleJsonApiAdapter({
      name: 'Brabble.ai',
      baseUrl: 'https://brabble.ai/api/listings?hub=hackathons',
      trustedCurated: true,
    })
    const normalized = adapter.normalize({
      sourceRecordId: 'structured-eligibility-1',
      externalUrl: 'https://brabble.ai/s/structured-eligibility-1',
      title: 'Structured Eligibility Test',
      rawPayload: {
        id: 'structured-eligibility-1',
        title: 'Structured Eligibility Test',
        organiser: 'Example Org',
        url: 'https://example.com/event',
        shareUrl: 'https://brabble.ai/s/structured-eligibility-1',
        kind: 'competition',
        deadline: '2099-01-01T00:00:00Z',
        eligibility: ['Engineering Students', 'Postgraduate'],
        eligible_branches: ['CSE', 'ECE'],
        eligible_years: ['1st Year', '2nd Year'],
      },
    })

    expect(normalized.eligibility).toBe('Engineering Students; Postgraduate')
    expect(normalized.eligibleBranches).toEqual(['CSE', 'ECE'])
    expect(normalized.eligibleYears).toEqual(['1st Year', '2nd Year'])

    const broadOnly = adapter.normalize({
      sourceRecordId: 'broad-eligibility-only',
      externalUrl: 'https://brabble.ai/s/broad-eligibility-only',
      title: 'Broad Eligibility Only',
      rawPayload: {
        id: 'broad-eligibility-only',
        title: 'Broad Eligibility Only',
        url: 'https://example.com/broad-event',
        shareUrl: 'https://brabble.ai/s/broad-eligibility-only',
        kind: 'competition',
        eligibility: ['Engineering Students', 'Postgraduate', 'Undergraduate'],
      },
    })
    expect(broadOnly.eligibleBranches).toBeNull()
    expect(broadOnly.eligibleYears).toBeNull()

    const unrestricted = adapter.normalize({
      sourceRecordId: 'unrestricted-eligibility',
      externalUrl: 'https://brabble.ai/s/unrestricted-eligibility',
      title: 'Unrestricted Eligibility',
      rawPayload: {
        id: 'unrestricted-eligibility',
        title: 'Unrestricted Eligibility',
        url: 'https://example.com/unrestricted-event',
        shareUrl: 'https://brabble.ai/s/unrestricted-eligibility',
        kind: 'competition',
        eligibility: ['All'],
      },
    })
    expect(unrestricted.eligibleBranches).toEqual(['all'])
    expect(unrestricted.eligibleYears).toEqual(['all'])
  })

  it('maps explicit countries and rejects placeholder organizer values', () => {
    const adapter = new BrabbleJsonApiAdapter({
      name: 'Brabble.ai',
      baseUrl: 'https://brabble.ai/api/listings?hub=hackathons',
      trustedCurated: true,
    })
    const normalized = adapter.normalize({
      sourceRecordId: 'country-test-1',
      externalUrl: 'https://brabble.ai/s/country-test-1',
      title: 'Country Mapping Test',
      rawPayload: {
        id: 'country-test-1',
        title: 'Country Mapping Test',
        organiser: 'N/A',
        city: 'Toronto, Ontario',
        countryCode: 'CA',
        url: 'https://example.com/hackathon',
        shareUrl: 'https://brabble.ai/s/country-test-1',
        kind: 'competition',
        deadline: '2027-03-01T00:00:00.000Z',
        mode: 'ONLINE',
      },
    })

    expect(normalized.country).toBe('Canada')
    expect(normalized.location).toBe('Toronto, Ontario')
    expect(normalized.organizerName).toBeNull()

    const indianCity = adapter.normalize({
      sourceRecordId: 'country-test-india',
      externalUrl: 'https://brabble.ai/s/country-test-india',
      title: 'India Country Mapping Test',
      rawPayload: {
        id: 'country-test-india',
        title: 'India Country Mapping Test',
        city: 'Pune Division',
        url: 'https://example.com/india-hackathon',
        shareUrl: 'https://brabble.ai/s/country-test-india',
        kind: 'competition',
      },
    })
    expect(indianCity.country).toBe('India')

    const remote = adapter.normalize({
      sourceRecordId: 'country-test-remote',
      externalUrl: 'https://brabble.ai/s/country-test-remote',
      title: 'Remote Country Mapping Test',
      rawPayload: {
        id: 'country-test-remote',
        title: 'Remote Country Mapping Test',
        city: 'Remote',
        url: 'https://example.com/remote-hackathon',
        shareUrl: 'https://brabble.ai/s/country-test-remote',
        kind: 'competition',
      },
    })
    expect(remote.country).toBeNull()
  })

  it('uses a source-provided description when present without fabricating one', () => {
    const adapter = new BrabbleJsonApiAdapter({
      name: 'Brabble.ai',
      baseUrl: 'https://brabble.ai/api/listings?hub=hackathons',
      trustedCurated: true,
    })
    const normalized = adapter.normalize({
      sourceRecordId: 'description-test-1',
      externalUrl: 'https://brabble.ai/s/description-test-1',
      title: 'Description Test',
      rawPayload: {
        id: 'description-test-1',
        title: 'Description Test',
        organiser: 'Example Foundation',
        description: 'Build useful tools for local communities.',
        city: 'Vancouver, Canada',
        url: 'https://example.com/hackathon',
        shareUrl: 'https://brabble.ai/s/description-test-1',
        kind: 'competition',
        deadline: '2027-03-01T00:00:00.000Z',
        mode: 'ONLINE',
      },
    })

    expect(normalized.description).toBe('Build useful tools for local communities.')
    expect(normalized.country).toBe('Canada')

    const indianCity = adapter.normalize({
      sourceRecordId: 'country-test-bidar',
      externalUrl: 'https://brabble.ai/s/country-test-bidar',
      title: 'Bidar Test',
      rawPayload: { id: 'country-test-bidar', title: 'Bidar Test', city: 'Bidar', kind: 'competition' },
    })
    expect(indianCity.country).toBe('India')
  })

  it('ignores Brabble money values that exceed the database numeric range', async () => {
    const adapter = new BrabbleJsonApiAdapter({
      name: 'Brabble.ai',
      baseUrl: 'https://brabble.ai/api/listings?hub=hackathons',
      trustedCurated: true,
    }, {
      fetchText: async () => '',
      fetchJson: async () => ({
        refreshedAt: new Date().toISOString(),
        total: 1,
        offset: 0,
        listings: [{
          ...competition,
          id: 'credit-prize-1',
          title: 'Credits Prize Hackathon',
          url: 'https://example.org/credits-prize',
          shareUrl: 'https://brabble.ai/s/credit-prize-1',
          prize: { label: 'Upto $100 Credits', inr: 88_000_000_000 },
          fee: '₹10,000,000,000',
        }],
      }),
    })

    const discovered = await adapter.discover()
    const normalized = adapter.normalize(discovered.events[0]!)

    expect(normalized.prizeDescription).toBe('Upto $100 Credits')
    expect(normalized.prizeAmount).toBeNull()
    expect(normalized.entryFee).toBeNull()
    expect(normalized.currency).toBeNull()
  })

  it('accepts Brabble live-fallback pages with a stable total and unique IDs', async () => {
    const adapter = new BrabbleJsonApiAdapter({
      name: 'Brabble.ai',
      baseUrl: 'https://brabble.ai/api/listings?hub=hackathons',
      trustedCurated: true,
      pageSize: 1,
      maxPages: 3,
      maxRecords: 10,
    }, {
      fetchText: async () => '',
      fetchJson: async (url: string) => {
        const offset = Number(new URL(url).searchParams.get('offset'))
        return {
          origin: 'live',
          refreshedAt: new Date(Date.now() + offset * 1_000).toISOString(),
          total: 2,
          offset,
          listings: [{
            ...competition,
            id: offset === 0 ? 'live-1' : 'live-2',
            title: offset === 0 ? 'Live Listing One' : 'Live Listing Two',
          }],
        }
      },
    })

    const discovered = await adapter.discover()
    expect(discovered.sourceHealth).toBe('healthy')
    expect(discovered.errors).toEqual([])
    expect(discovered.events).toHaveLength(2)
  })

  it('accepts changing Brabble page timestamps when total, origin and IDs remain stable', async () => {
    const adapter = new BrabbleJsonApiAdapter({
      name: 'Brabble.ai',
      baseUrl: 'https://brabble.ai/api/listings?hub=hackathons',
      trustedCurated: true,
      pageSize: 1,
      maxPages: 3,
      maxRecords: 10,
    }, {
      fetchText: async () => '',
      fetchJson: async (url: string) => {
        const offset = Number(new URL(url).searchParams.get('offset'))
        return {
          origin: 'store',
          refreshedAt: new Date(Date.now() + offset * 1_000).toISOString(),
          total: 2,
          offset,
          listings: [{
            ...competition,
            id: offset === 0 ? 'store-time-1' : 'store-time-2',
            title: offset === 0 ? 'Store Timestamp One' : 'Store Timestamp Two',
          }],
        }
      },
    })

    const discovered = await adapter.discover()
    expect(discovered.sourceHealth).toBe('healthy')
    expect(discovered.errors).toEqual([])
    expect(discovered.events).toHaveLength(2)
  })

  it('restarts the Brabble snapshot once when its catalogue grows between pages', async () => {
    let attempt = 0
    const requestedOffsets: number[] = []
    const adapter = new BrabbleJsonApiAdapter({
      name: 'Brabble.ai',
      baseUrl: 'https://brabble.ai/api/listings?hub=hackathons',
      trustedCurated: true,
      pageSize: 1,
      maxPages: 4,
      maxRecords: 10,
    }, {
      fetchText: async () => '',
      fetchJson: async (url: string) => {
        const offset = Number(new URL(url).searchParams.get('offset'))
        requestedOffsets.push(offset)
        if (offset === 0) attempt += 1
        const total = attempt === 1 ? (offset === 0 ? 2 : 3) : 3
        return {
          origin: 'store',
          refreshedAt: new Date().toISOString(),
          total,
          offset,
          listings: [{
            ...competition,
            id: `snapshot-${attempt}-${offset}`,
            title: `Snapshot ${attempt} page ${offset}`,
          }],
        }
      },
    })

    const discovered = await adapter.discover()

    expect(requestedOffsets).toEqual([0, 1, 0, 1, 2])
    expect(discovered.sourceHealth).toBe('healthy')
    expect(discovered.errors).toEqual([])
    expect(discovered.events.map((event) => event.sourceRecordId)).toEqual([
      'snapshot-2-0',
      'snapshot-2-1',
      'snapshot-2-2',
    ])
  })

  it('fails closed when Brabble pagination keeps changing after one retry', async () => {
    const adapter = new BrabbleJsonApiAdapter({
      name: 'Brabble.ai',
      baseUrl: 'https://brabble.ai/api/listings?hub=hackathons',
      trustedCurated: true,
      pageSize: 1,
      maxPages: 3,
      maxRecords: 10,
    }, {
      fetchText: async () => '',
      fetchJson: async (url: string) => {
        const offset = Number(new URL(url).searchParams.get('offset'))
        return {
          origin: 'store',
          refreshedAt: '2026-12-01T00:00:00.000Z',
          total: offset === 0 ? 2 : 3,
          offset,
          listings: [{
            ...competition,
            id: offset === 0 ? 'store-1' : 'store-2',
          }],
        }
      },
    })

    const discovered = await adapter.discover()
    expect(discovered.sourceHealth).toBe('degraded')
    expect(discovered.events).toHaveLength(1)
    expect(discovered.errors[0]).toContain('totalChanged=true')
    expect(discovered.errors[0]).toContain('one snapshot retry')
  })

  it('does not reinterpret a contest start deadline as a registration deadline', async () => {
    const adapter = new BrabbleJsonApiAdapter({
      name: 'Brabble.ai',
      baseUrl: 'https://brabble.ai/api/listings?hub=hackathons',
      trustedCurated: true,
    }, {
      fetchText: async () => '',
      fetchJson: async () => ({
        refreshedAt: new Date().toISOString(),
        total: 1,
        offset: 0,
        listings: [{
          id: 'contest-1',
          title: 'Coding Contest',
          organiser: 'Example',
          kind: 'contest',
          url: 'https://example.org/contest',
          shareUrl: 'https://brabble.ai/s/contest-1',
          deadline: '2027-04-05T10:00:00.000Z',
        }],
      }),
    })

    const discovered = await adapter.discover()
    const normalized = adapter.normalize(discovered.events[0]!)
    expect(normalized.registrationDeadline).toBeNull()
    expect(normalized.eventStartAt).toBe('2027-04-05T10:00:00.000Z')
  })

  it('marks stale snapshots as degraded instead of treating them as fresh', async () => {
    const staleTime = new Date(Date.now() - 25 * 60 * 60 * 1_000).toISOString()
    const adapter = new BrabbleJsonApiAdapter({
      name: 'Brabble.ai',
      baseUrl: 'https://brabble.ai/api/listings?hub=hackathons',
      trustedCurated: true,
    }, {
      fetchText: async () => '',
      fetchJson: async () => ({
        refreshedAt: staleTime,
        total: 0,
        offset: 0,
        listings: [],
      }),
    })

    const discovered = await adapter.discover()
    expect(discovered.sourceHealth).toBe('degraded')
    expect(discovered.errors).toContain('Brabble snapshot is older than 24 hours.')
  })

  it('fails closed when pagination metadata is missing', async () => {
    const adapter = new BrabbleJsonApiAdapter({
      name: 'Brabble.ai',
      baseUrl: 'https://brabble.ai/api/listings?hub=hackathons',
      trustedCurated: true,
    }, {
      fetchText: async () => '',
      fetchJson: async () => ({ listings: [] }),
    })

    const discovered = await adapter.discover()
    expect(discovered.events).toEqual([])
    expect(discovered.sourceHealth).toBe('failed')
    expect(discovered.errors).toHaveLength(1)
  })
})

describe('registration destination integrity', () => {
  it('does not create or refresh a registration URL that is the event detail page itself', () => {
    const eventUrl = 'https://unstop.com/hackathons/beachhack-season-8-1759192'
    const normalized = normalizeEvent({
      title: 'BeachHack Season 8',
      officialUrl: eventUrl,
      officialEventUrl: eventUrl,
      registrationUrl: eventUrl,
      organizerName: 'Nexus Org',
      registrationDeadline: '2099-01-01T00:00:00Z',
      eventStartAt: '2099-01-01T00:00:00Z',
      sourceName: 'Brabble.ai',
      sourceUrl: 'https://brabble.ai/api/listings?hub=hackathons',
      sourceRecordId: 'unstop-1759192',
    })
    const confidence = scoreConfidence(normalized, validateNormalizedEvent(normalized).issues, 'trusted_curated')
    const insert = toHackathonInsert(normalized, confidence)
    const update = toHackathonUpdate(normalized, confidence)
    expect(insert.registration_url).toBeNull()
    expect(update).not.toHaveProperty('registration_url')
  })
})

describe('cancellation state persistence', () => {
  it('preserves unknown cancellation on create and omits it on refresh updates', () => {
    const normalized = normalizeEvent({
      title: 'Cancellation Unknown',
      registrationUrl: 'https://example.com/register',
      organizerName: 'Example Org',
      eventStartAt: '2099-01-01T00:00:00Z',
      sourceName: 'Test Source',
      sourceUrl: 'https://source.example.com/feed',
      discoverySourceUrl: 'https://source.example.com/events/1',
      sourceRecordId: 'event-1',
    })
    const confidence = scoreConfidence(normalized, validateNormalizedEvent(normalized).issues, 'trusted_curated')
    const insert = toHackathonInsert(normalized, confidence)
    const update = toHackathonUpdate(normalized, confidence)

    expect(normalized.cancelled).toBeNull()
    expect(insert.is_cancelled).toBeNull()
    expect(update).not.toHaveProperty('is_cancelled')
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