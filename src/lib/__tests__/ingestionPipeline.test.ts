import { describe, expect, it } from 'vitest'
import { normalizeEvent, type RawDiscoveredEvent, type SourceAdapter, type SourceTrust } from '../ingestion'
import { runSourceIngestion, shouldDemoteForPlaceholderOrganizer, type PipelineDependencies } from '../ingestionPipeline'

const completeEvent = normalizeEvent({
  title: 'Nexus Challenge',
  officialUrl: 'https://events.example.com/nexus',
  registrationUrl: 'https://events.example.com/nexus/register',
  organizerName: 'Nexus Org',
  description: 'Build something useful.',
  registrationDeadline: '2099-01-01T00:00:00Z',
  mode: 'online',
  sourceName: 'Official Source',
  sourceUrl: 'https://feeds.example.com/events',
  sourceRecordId: 'nexus-1',
})

function rawEvent(title: string, id: string, url: string): RawDiscoveredEvent {
  return {
    sourceRecordId: id,
    externalUrl: url,
    title,
    rawPayload: { title },
  }
}

function adapter(events: RawDiscoveredEvent[], trustLevel: SourceTrust = 'trusted_official'): SourceAdapter {
  return {
    name: 'Test Official Source',
    sourceType: 'official_api',
    trustLevel,
    baseUrl: 'https://feeds.example.com/events',
    supported: true,
    accessNotes: 'Test adapter.',
    discover: async () => ({ events, errors: [], sourceHealth: 'healthy' }),
    normalize: (raw) => normalizeEvent({
      ...completeEvent,
      title: raw.title,
      sourceRecordId: raw.sourceRecordId,
    }),
  }
}

function dependencies(options: {
  failCreateTitle?: string
  failCreateError?: unknown
  failList?: boolean
} = {}): PipelineDependencies & { discoveredStatuses: string[] } {
  const discoveredStatuses: string[] = []
  let inserted = 0
  return {
    discoveredStatuses,
    listExistingHackathons: async () => {
      if (options.failList) throw new Error('database lookup failed')
      return []
    },
    upsertDiscoveredEvent: async ({ status }) => {
      discoveredStatuses.push(status)
      return { id: `discovered-${discoveredStatuses.length}` }
    },
    createHackathon: async (payload) => {
      if (payload.title === options.failCreateTitle) throw options.failCreateError ?? new Error('database insert failed')
      inserted += 1
      return { id: `hackathon-${inserted}` }
    },
    updateHackathon: async () => undefined,
    logVerification: async () => undefined,
    recordSourceHistory: async () => undefined,
  }
}

describe('shared ingestion pipeline execution', () => {
it('only demotes published, unverified rows with placeholder organizers', () => {
    expect(shouldDemoteForPlaceholderOrganizer({
      id: 'published-placeholder',
      title: 'Nexus Challenge',
      organizer_name: 'See listing',
      official_url: 'https://events.example.com/nexus',
      source_name: 'Brabble.ai',
      source_record_id: 'nexus-1',
      publication_status: 'published',
      verification_status: 'pending',
    })).toBe(true)

    expect(shouldDemoteForPlaceholderOrganizer({
      id: 'verified-placeholder',
      title: 'Nexus Challenge',
      organizer_name: 'See listing',
      official_url: 'https://events.example.com/nexus',
      source_name: 'Brabble.ai',
      source_record_id: 'nexus-1',
      publication_status: 'published',
      verification_status: 'verified',
    })).toBe(false)

    expect(shouldDemoteForPlaceholderOrganizer({
      id: 'draft-placeholder',
      title: 'Nexus Challenge',
      organizer_name: 'See listing',
      official_url: 'https://events.example.com/nexus',
      source_name: 'Brabble.ai',
      source_record_id: 'nexus-1',
      publication_status: 'draft',
      verification_status: 'pending',
    })).toBe(false)

    expect(shouldDemoteForPlaceholderOrganizer({
      id: 'published-real-organizer',
      title: 'Nexus Challenge',
      organizer_name: 'Nexus Foundation',
      official_url: 'https://events.example.com/nexus',
      source_name: 'Brabble.ai',
      source_record_id: 'nexus-1',
      publication_status: 'published',
      verification_status: 'pending',
    })).toBe(false)
  })


  it('routes untrusted records to review without creating hackathons', async () => {
    const deps = dependencies()
    const result = await runSourceIngestion({
      sourceId: 'source-1',
      adapter: adapter([rawEvent(completeEvent.title ?? '', 'event-1', 'https://events.example.com/nexus')], 'untrusted'),
      deps,
    })

    expect(result.review).toBe(1)
    expect(result.created).toBe(0)
    expect(result.published).toBe(0)
    expect(deps.discoveredStatuses).toEqual(['review'])
  })

  it('records duplicate updates and accurate outcome counters', async () => {
    const deps = dependencies()
    const raw = rawEvent(completeEvent.title ?? '', 'event-1', 'https://events.example.com/nexus')
    const result = await runSourceIngestion({
      sourceId: 'source-1',
      adapter: adapter([raw, raw]),
      deps,
    })

    expect(result).toMatchObject({
      discovered: 2,
      created: 1,
      updated: 1,
      published: 2,
      duplicate: 1,
      skipped: 0,
      review: 0,
      failed: 0,
      sourceHealth: 'healthy',
    })
  })

  it('uses collision-safe slugs for distinct same-title events in a single discovery run', async () => {
    const existing = [{
      id: 'existing-beachhack',
      title: 'BeachHack Season 8',
      organizer_name: 'Major League Hacking',
      official_url: 'https://mlh.io/events/beachhack-season-8',
      source_name: 'Brabble.ai',
      source_record_id: 'mlh-beachhack-season-8',
      slug: 'beachhack-season-8',
      event_origin: 'hosted' as const,
      publication_status: 'published' as const,
      verification_status: 'pending',
    }]
    const insertedPayloads: Record<string, unknown>[] = []
    const base = dependencies()
    const deps: PipelineDependencies = {
      ...base,
      listExistingHackathons: async () => existing.map((row) => ({ ...row })),
      createHackathon: async (payload) => {
        insertedPayloads.push(payload)
        return { id: `new-beachhack-record-${insertedPayloads.length}` }
      },
    }
    const first = rawEvent(
      'BeachHack Season 8',
      'unstop-1759192',
      'https://unstop.com/hackathons/beachhack-season-8',
    )
    const second = rawEvent(
      'BeachHack Season 8',
      'unstop-1759200',
      'https://unstop.com/hackathons/beachhack-season-8-build',
    )

    const sourceAdapter = adapter([first, second])
    const collisionAdapter: SourceAdapter = {
      ...sourceAdapter,
      normalize: (raw) => normalizeEvent({
        ...completeEvent,
        title: raw.title,
        sourceRecordId: raw.sourceRecordId,
        officialUrl: raw.externalUrl,
        organizerName: raw.sourceRecordId === 'unstop-1759192' ? 'Organizer One' : 'Organizer Two',
      }),
    }
    const result = await runSourceIngestion({
      sourceId: 'source-1',
      adapter: collisionAdapter,
      deps,
    })

    expect(result).toMatchObject({ discovered: 2, created: 2, failed: 0 })
    expect(insertedPayloads.map((payload) => payload.slug)).toEqual([
      'beachhack-season-8-official-source-unstop-1759192',
      'beachhack-season-8-official-source-unstop-1759200',
    ])
    expect(new Set(insertedPayloads.map((payload) => payload.slug)).size).toBe(2)
  })


  it('preserves a source-specific slug when refreshing a previously collided event', async () => {
    const existingSlug = 'beachhack-season-8-official-source-unstop-1759192'
    const existing = [{
      id: 'existing-beachhack',
      title: 'BeachHack Season 8',
      organizer_name: 'Nexus Org',
      official_url: 'https://unstop.com/hackathons/beachhack-season-8',
      source_name: 'Official Source',
      source_record_id: 'unstop-1759192',
      slug: existingSlug,
      event_origin: 'external' as const,
      publication_status: 'published' as const,
      verification_status: 'pending',
    }]
    const updatePayloads: Record<string, unknown>[] = []
    const base = dependencies()
    const deps: PipelineDependencies = {
      ...base,
      listExistingHackathons: async () => existing.map((row) => ({ ...row })),
      updateHackathon: async (_id, payload) => {
        updatePayloads.push(payload)
      },
    }
    const sourceAdapter: SourceAdapter = {
      ...adapter([rawEvent(
        'BeachHack Season 8',
        'unstop-1759192',
        'https://unstop.com/hackathons/beachhack-season-8',
      )]),
      normalize: (raw) => normalizeEvent({
        ...completeEvent,
        title: raw.title,
        sourceRecordId: raw.sourceRecordId,
        officialUrl: raw.externalUrl,
      }),
    }

    const result = await runSourceIngestion({
      sourceId: 'source-1',
      adapter: sourceAdapter,
      deps,
    })

    expect(result).toMatchObject({ discovered: 1, created: 0, updated: 1, failed: 0 })
    expect(updatePayloads[0]?.slug).toBe(existingSlug)
  })

  it('preserves a verified registration destination when the source refresh only provides the event page', async () => {
    const eventUrl = 'https://unstop.com/hackathons/beachhack-season-8-1759192'
    const verifiedUrl = 'https://unstop.com/competitions/1759192/register'
    const existing = [{
      id: 'verified-beachhack',
      title: 'BeachHack Season 8',
      organizer_name: 'Nexus Org',
      official_url: eventUrl,
      source_name: 'Brabble.ai',
      source_record_id: 'unstop-1759192',
      publication_status: 'published' as const,
      verification_status: 'pending',
      registration_url: verifiedUrl,
      registration_url_verified_at: '2026-12-05T19:25:00.000Z',
      registration_host_type: 'official_event_platform',
      registration_host_name: 'Unstop',
    }]
    const updatePayloads: Record<string, unknown>[] = []
    const base = dependencies()
    const deps: PipelineDependencies = {
      ...base,
      listExistingHackathons: async () => existing.map((row) => ({ ...row })),
      updateHackathon: async (_id, payload) => { updatePayloads.push(payload) },
    }
    const sourceAdapter: SourceAdapter = {
      ...adapter([rawEvent('BeachHack Season 8', 'unstop-1759192', eventUrl)]),
      normalize: (raw) => normalizeEvent({
        ...completeEvent,
        title: raw.title,
        sourceRecordId: raw.sourceRecordId,
        officialUrl: eventUrl,
        officialEventUrl: eventUrl,
        registrationUrl: eventUrl,
      }),
    }
    const result = await runSourceIngestion({ sourceId: 'source-1', adapter: sourceAdapter, deps })
    expect(result).toMatchObject({ discovered: 1, created: 0, updated: 1, failed: 0 })
    expect(updatePayloads[0]?.registration_url).toBe(verifiedUrl)
    expect(updatePayloads[0]?.registration_host_type).toBe('official_event_platform')
    expect(updatePayloads[0]).not.toHaveProperty('registration_url_verified_at')
  })

  it('creates a new source event once and updates the same record on the next discovery run', async () => {
    const stored: Array<{
      id: string
      title: string | null
      organizer_name: string | null
      official_url: string | null
      source_name: string | null
      source_record_id: string | null
      publication_status: 'draft' | 'published' | 'archived' | null
      verification_status: string | null
    }> = []
    let createCalls = 0
    let updateCalls = 0

    const base = dependencies()
    const statefulDeps: PipelineDependencies = {
      ...base,
      listExistingHackathons: async () => stored.map((row) => ({ ...row })),
      createHackathon: async (payload) => {
        createCalls += 1
        const id = `persisted-${createCalls}`
        stored.push({
          id,
          title: typeof payload.title === 'string' ? payload.title : null,
          organizer_name: typeof payload.organizer_name === 'string' ? payload.organizer_name : null,
          official_url: typeof payload.official_url === 'string' ? payload.official_url : null,
          source_name: typeof payload.source_name === 'string' ? payload.source_name : null,
          source_record_id: typeof payload.source_record_id === 'string' ? payload.source_record_id : null,
          publication_status: payload.publication_status === 'published' ? 'published' : 'draft',
          verification_status: typeof payload.verification_status === 'string' ? payload.verification_status : null,
        })
        return { id }
      },
      updateHackathon: async (id) => {
        expect(stored.some((row) => row.id === id)).toBe(true)
        updateCalls += 1
      },
    }

    const raw = rawEvent('Newly Discovered Challenge', 'new-source-record-1', 'https://events.example.com/new-challenge')
    const sourceAdapter = adapter([raw])

    const firstRun = await runSourceIngestion({
      sourceId: 'source-1',
      adapter: sourceAdapter,
      deps: statefulDeps,
    })

    expect(firstRun).toMatchObject({ discovered: 1, created: 1, updated: 0, failed: 0 })
    expect(stored).toHaveLength(1)

    const nextScheduledRun = await runSourceIngestion({
      sourceId: 'source-1',
      adapter: sourceAdapter,
      deps: statefulDeps,
    })

    expect(nextScheduledRun).toMatchObject({
      discovered: 1,
      created: 0,
      updated: 1,
      duplicate: 1,
      failed: 0,
      sourceHealth: 'healthy',
    })
    expect(createCalls).toBe(1)
    expect(updateCalls).toBe(1)
    expect(stored).toHaveLength(1)
  })

  it('uses atomic record persistence when the runtime provides it', async () => {
    const deps = dependencies()
    const persisted: Parameters<NonNullable<PipelineDependencies['persistRecord']>>[0][] = []
    const atomicDeps: PipelineDependencies = {
      ...deps,
      persistRecord: async (input) => {
        persisted.push(input)
        return {
          discoveredEventId: 'atomic-discovery',
          hackathonId: input.hackathonAction?.type === 'create' ? 'atomic-hackathon' : input.linkedHackathonId,
        }
      },
    }

    const result = await runSourceIngestion({
      sourceId: 'source-1',
      adapter: adapter([rawEvent(completeEvent.title ?? '', 'event-1', 'https://events.example.com/nexus')]),
      deps: atomicDeps,
    })

    expect(result).toMatchObject({ created: 1, published: 1, failed: 0 })
    expect(persisted).toHaveLength(1)
    expect(persisted[0].hackathonAction).toMatchObject({ type: 'create' })
    expect(deps.discoveredStatuses).toEqual([])
  })

  it('records database failures and partial success without reporting a healthy run', async () => {
    const deps = dependencies({ failCreateTitle: 'Database Failure' })
    const events = [
      rawEvent('Database Failure', 'bad-1', 'https://events.example.com/bad'),
      rawEvent('Persisted Event', 'good-1', 'https://events.example.com/good'),
    ]
    const result = await runSourceIngestion({ sourceId: 'source-1', adapter: adapter(events), deps })

    expect(result.created).toBe(1)
    expect(result.failed).toBe(1)
    expect(result.sourceHealth).toBe('degraded')
    expect(result.errors).toContain('Record processing failed.')
    expect(deps.discoveredStatuses).toContain('error')
  })

  it('reports a safe SQLSTATE without exposing private database error details', async () => {
    const privateFailure = Object.assign(new Error('private database detail'), { code: '23502' })
    const deps = dependencies({
      failCreateTitle: 'Database Failure',
      failCreateError: privateFailure,
    })
    const result = await runSourceIngestion({
      sourceId: 'source-1',
      adapter: adapter([rawEvent('Database Failure', 'bad-sqlstate', 'https://events.example.com/bad-sqlstate')]),
      deps,
    })

    expect(result.failed).toBe(1)
    expect(result.errors).toContain('Record processing failed (database error 23502).')
    expect(result.errors.join(' ')).not.toContain('private database detail')
    expect(result.outcomes[0]?.issues[0]?.message).toBe('Record processing failed (database error 23502).')
  })

  it('records database lookup failures instead of reporting the fetched items as successful', async () => {
    const deps = dependencies({ failList: true })
    const result = await runSourceIngestion({
      sourceId: 'source-1',
      adapter: adapter([rawEvent(completeEvent.title ?? '', 'event-1', 'https://events.example.com/nexus')]),
      deps,
    })

    expect(result.discovered).toBe(1)
    expect(result.failed).toBe(1)
    expect(result.sourceHealth).toBe('failed')
    expect(deps.discoveredStatuses).toEqual(['error'])
  })
})
