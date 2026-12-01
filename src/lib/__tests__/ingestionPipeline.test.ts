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
      if (payload.title === options.failCreateTitle) throw new Error('database insert failed')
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
