import { strict as assert } from 'node:assert'
import { createClient } from 'npm:@supabase/supabase-js@2.119.2'
import {
  ingestConfiguredSource,
  type ConfiguredSource,
} from '../_shared/engine.ts'

const sourceId = 'c5c50000-0000-4000-8000-000000000011'
const runId = 'c5c50000-0000-4000-8000-000000000012'
const discoveredId = 'c5c50000-0000-4000-8000-000000000013'

function createMockClient(mockFetch: typeof fetch) {
  return createClient('http://127.0.0.1:54321', 'mock-only-service-role-key', {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { fetch: mockFetch },
  })
}

function localRequest(input: RequestInfo | URL, init?: RequestInit): Request {
  return input instanceof Request ? input : new Request(input, init)
}

function jsonResponse(value: unknown, status = 200): Response {
  return Response.json(value, { status })
}

function fixtureSource(config: Record<string, unknown>): ConfiguredSource {
  return {
    id: sourceId,
    name: 'Local mocked RSS source',
    source_type: 'rss',
    base_url: 'https://events.example.invalid/feed',
    is_enabled: true,
    config,
  }
}

function verifiedSourceConfig(): Record<string, unknown> {
  return {
    accessVerified: true,
    termsReviewed: true,
    allowedHosts: ['events.example.invalid'],
    adapterType: 'rss',
    feedUrl: 'https://events.example.invalid/feed',
  }
}

Deno.test('database claim RPC errors are surfaced and use the defined argument names', async () => {
  let rpcArguments: Record<string, unknown> | null = null
  const client = createMockClient(async (input, init) => {
    const request = localRequest(input, init)
    const url = new URL(request.url)
    assert.equal(url.hostname, '127.0.0.1')
    assert.equal(url.pathname, '/rest/v1/rpc/claim_ingestion_run')
    rpcArguments = await request.json() as Record<string, unknown>
    return jsonResponse({
      code: 'XX000',
      details: null,
      hint: null,
      message: 'mock database RPC failure',
    }, 500)
  })

  await assert.rejects(
    ingestConfiguredSource(client, fixtureSource(verifiedSourceConfig()), { fetchDependencies: {} }),
    /run_claim_failed/,
  )
  assert.deepEqual(rpcArguments, { p_source_id: sourceId, p_lease_seconds: 300 })
})

Deno.test('unverified source configuration fails closed before any source fetch', async () => {
  const requests: string[] = []
  const client = createMockClient(async (input, init) => {
    const request = localRequest(input, init)
    const url = new URL(request.url)
    assert.equal(url.hostname, '127.0.0.1')
    requests.push(`${request.method} ${url.pathname}`)

    if (url.pathname === '/rest/v1/rpc/claim_ingestion_run') {
      return jsonResponse({ runId, acquired: true, activeRunId: null })
    }
    if (url.pathname === '/rest/v1/ingestion_runs') return jsonResponse([{ id: runId }])
    throw new Error(`unexpected mocked local database request: ${url.pathname}`)
  })

  const result = await ingestConfiguredSource(
    client,
    fixtureSource({ ...verifiedSourceConfig(), accessVerified: false }),
    { fetchDependencies: {} },
  )

  assert.equal(result.status, 'failed')
  assert.equal(requests.some((request) => request.includes('events.example.invalid')), false)
  assert.equal(requests.includes('POST /rest/v1/rpc/claim_ingestion_run'), true)
  assert.equal(requests.includes('PATCH /rest/v1/ingestion_runs'), true)
})

Deno.test('valid but unproxied source fails without persisting or publishing records', async () => {
  const databaseCalls: string[] = []
  const client = createMockClient(async (input, init) => {
    const request = localRequest(input, init)
    const url = new URL(request.url)
    assert.equal(url.hostname, '127.0.0.1')
    databaseCalls.push(`${request.method} ${url.pathname}`)

    if (url.pathname === '/rest/v1/rpc/claim_ingestion_run') {
      return jsonResponse({ runId, acquired: true, activeRunId: null })
    }
    if (url.pathname === '/rest/v1/ingestion_runs') return jsonResponse([{ id: runId }])
    throw new Error(`unexpected mocked local database request: ${url.pathname}`)
  })

  const result = await ingestConfiguredSource(
    client,
    fixtureSource(verifiedSourceConfig()),
    {
      fetchDependencies: {
        resolveHost: async () => ['93.184.216.34'],
        sleep: async () => undefined,
      },
    },
  )

  assert.equal(result.status, 'failed')
  assert.equal(result.created, 0)
  assert.equal(result.published, 0)
  assert.equal(databaseCalls.some((call) => call.includes('/rpc/persist_ingestion_record')), false)
  assert.equal(databaseCalls.includes('PATCH /rest/v1/ingestion_runs'), true)
})

Deno.test('mocked source and database produce review-only success for an untrusted source', async () => {
  const databaseCalls: string[] = []
  const persistedRecords: Record<string, unknown>[] = []
  const feed = [
    '<rss version="2.0"><channel>',
    '<item><title>Local Mock Hackathon</title>',
    '<link>https://events.example.invalid/local-hackathon</link>',
    '<guid>local-fixture-1</guid><description>Mock-only event</description></item>',
    '</channel></rss>',
  ].join('')

  const client = createMockClient(async (input, init) => {
    const request = localRequest(input, init)
    const url = new URL(request.url)
    assert.equal(url.hostname, '127.0.0.1')
    databaseCalls.push(`${request.method} ${url.pathname}`)

    if (url.pathname === '/rest/v1/rpc/claim_ingestion_run') {
      return jsonResponse({ runId, acquired: true, activeRunId: null })
    }
    if (url.pathname === '/rest/v1/hackathons') return jsonResponse([])
    if (url.pathname === '/rest/v1/rpc/persist_ingestion_record') {
      const body = await request.json() as { p_record?: Record<string, unknown> }
      if (body.p_record) persistedRecords.push(body.p_record)
      return jsonResponse({ discoveredEventId: discoveredId, hackathonId: null })
    }
    if (url.pathname === '/rest/v1/ingestion_sources') return jsonResponse([{ id: sourceId }])
    if (url.pathname === '/rest/v1/ingestion_runs') return jsonResponse([{ id: runId }])
    throw new Error(`unexpected mocked local database request: ${url.pathname}`)
  })

  const result = await ingestConfiguredSource(
    client,
    fixtureSource(verifiedSourceConfig()),
    {
      fetchDependencies: {
        resolveHost: async () => ['93.184.216.34'],
        sleep: async () => undefined,
        pinnedFetch: async (request) => {
          assert.equal(request.url, 'https://events.example.invalid/feed')
          return new Response(feed, { headers: { 'content-type': 'application/rss+xml' } })
        },
      },
    },
  )

  assert.equal(result.status, 'succeeded')
  assert.equal(result.review, 1)
  assert.equal(result.created, 0)
  assert.equal(result.published, 0)
  assert.equal(persistedRecords[0]?.status, 'review')
  assert.equal(persistedRecords[0]?.hackathonAction, undefined)
  assert.equal(databaseCalls.some((call) => call.includes('/rpc/persist_ingestion_record')), true)
  assert.equal(databaseCalls.includes('PATCH /rest/v1/ingestion_sources'), true)
  assert.equal(databaseCalls.includes('PATCH /rest/v1/ingestion_runs'), true)
})
