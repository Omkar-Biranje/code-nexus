import { strict as assert } from 'node:assert'
import {
  createPinnedEgressProxyFetch,
  fetchSecureSource,
  SafeFetchError,
  validateSourceUrl,
} from '../_shared/secureFetch.ts'

const sourceUrl = 'https://events.example.invalid/feed'
const allowedHosts = ['events.example.invalid']
const publicResolver = async () => ['93.184.216.34']

Deno.test('source URLs require HTTPS and an exact safe host allowlist', () => {
  assert.equal(validateSourceUrl(sourceUrl, allowedHosts).hostname, 'events.example.invalid')
  for (const url of [
    'http://events.example.invalid/feed',
    'https://user:pass@events.example.invalid/feed',
    'https://events.example.invalid:8443/feed',
    'https://127.0.0.1/feed',
    'https://events.example.invalid/feed?api_key=embedded',
  ]) {
    assert.throws(() => validateSourceUrl(url, allowedHosts), SafeFetchError)
  }
  assert.throws(() => validateSourceUrl(sourceUrl, ['*.example.invalid']), SafeFetchError)
  assert.throws(() => validateSourceUrl(sourceUrl, ['other.example.invalid']), SafeFetchError)
})

Deno.test('missing pinned proxy configuration fails before any fetch', async () => {
  let resolutionCalls = 0
  await assert.rejects(
    fetchSecureSource(
      { url: sourceUrl, allowedHosts, kind: 'json', maxAttempts: 1 },
      {
        resolveHost: async () => {
          resolutionCalls += 1
          return ['93.184.216.34']
        },
        pinnedFetch: undefined,
      },
    ),
    (error: unknown) => error instanceof SafeFetchError && error.code === 'blocked_host',
  )
  assert.equal(resolutionCalls, 0)
})

Deno.test('private DNS answers and redirects are rejected without following redirects', async () => {
  let fetchCalls = 0
  await assert.rejects(
    fetchSecureSource(
      { url: sourceUrl, allowedHosts, kind: 'json', maxAttempts: 1 },
      {
        resolveHost: async () => ['10.0.0.4'],
        pinnedFetch: async () => {
          fetchCalls += 1
          return Response.json({})
        },
      },
    ),
    (error: unknown) => error instanceof SafeFetchError && error.code === 'blocked_host',
  )
  assert.equal(fetchCalls, 0)

  await assert.rejects(
    fetchSecureSource(
      { url: sourceUrl, allowedHosts, kind: 'json', maxAttempts: 1 },
      {
        resolveHost: publicResolver,
        pinnedFetch: async () => {
          fetchCalls += 1
          return new Response(null, { status: 302, headers: { location: 'https://elsewhere.example.invalid/' } })
        },
      },
    ),
    (error: unknown) => error instanceof SafeFetchError && error.code === 'redirect',
  )
  assert.equal(fetchCalls, 1)
})

Deno.test('request timeout and response size limits are enforced', async () => {
  await assert.rejects(
    fetchSecureSource(
      { url: sourceUrl, allowedHosts, kind: 'json', timeoutMs: 5, maxAttempts: 1 },
      {
        resolveHost: publicResolver,
        pinnedFetch: (_request, signal) =>
          new Promise<Response>((_resolve, reject) => {
            signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true })
          }),
      },
    ),
    (error: unknown) => error instanceof SafeFetchError && error.code === 'timeout',
  )

  await assert.rejects(
    fetchSecureSource(
      { url: sourceUrl, allowedHosts, kind: 'json', maxBytes: 4, maxAttempts: 1 },
      {
        resolveHost: publicResolver,
        pinnedFetch: async () => new Response('{"ok":true}', {
          headers: { 'content-type': 'application/json', 'content-length': '11' },
        }),
      },
    ),
    (error: unknown) => error instanceof SafeFetchError && error.code === 'too_large',
  )
})

Deno.test('pinned proxy transport uses a mocked endpoint and forbids redirects', async () => {
  const receivedBodies: Record<string, unknown>[] = []
  let receivedAuthorization: string | null = null
  const proxyFetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input))
    assert.equal(url.hostname, 'proxy.example.invalid')
    assert.equal(init?.redirect, 'manual')
    receivedBodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>)
    receivedAuthorization = new Headers(init?.headers).get('X-Egress-Proxy-Token')
    return new Response('{"items":[]}', { headers: { 'content-type': 'application/json' } })
  }
  const pinnedFetch = createPinnedEgressProxyFetch(
    { url: 'https://proxy.example.invalid/ingest', token: 'mock-only-proxy-token' },
    proxyFetch,
  )
  const response = await pinnedFetch({
    url: sourceUrl,
    allowedHosts,
    kind: 'json',
    maxBytes: 1_000,
    timeoutMs: 1_000,
    accept: 'application/json',
  })

  assert.equal(response.status, 200)
  assert.equal(receivedBodies[0]?.redirect, 'error')
  assert.equal(receivedAuthorization, 'mock-only-proxy-token')
})

Deno.test("allowlisted proxy redirects preserve original input and validate final destination", async () => {
  const redirectHosts = ["lu.ma", "luma.com"];
  let receivedRedirectMode = "";
  let resolvedUrl = "";
  await fetchSecureSource(
    {
      url: "https://lu.ma/event-short",
      allowedHosts: ["lu.ma"],
      kind: "html",
      maxAttempts: 1,
      redirectMode: "allowlisted",
      redirectAllowedHosts: redirectHosts,
      onResolvedUrl: (value) => { resolvedUrl = value; },
    },
    {
      resolveHost: publicResolver,
      pinnedFetch: async (request) => {
        receivedRedirectMode = request.redirect ?? "";
        assert.deepEqual(request.redirectAllowedHosts, redirectHosts);
        return new Response("<html><title>Event registration</title></html>", {
          headers: {
            "content-type": "text/html",
            "x-cn-original-url": "https://lu.ma/event-short",
            "x-cn-final-url": "https://luma.com/event/confirmed",
          },
        });
      },
    },
  );
  assert.equal(receivedRedirectMode, "allowlisted");
  assert.equal(resolvedUrl, "https://luma.com/event/confirmed");
});

Deno.test("proxy cannot report an unapproved final redirect host", async () => {
  await assert.rejects(
    fetchSecureSource(
      {
        url: "https://lu.ma/event-short",
        allowedHosts: ["lu.ma"],
        kind: "html",
        maxAttempts: 1,
        redirectMode: "allowlisted",
        redirectAllowedHosts: ["lu.ma", "luma.com"],
      },
      {
        resolveHost: publicResolver,
        pinnedFetch: async () => new Response("<html><title>Other</title></html>", {
          headers: {
            "content-type": "text/html",
            "x-cn-final-url": "https://unapproved.example.invalid/register",
          },
        }),
      },
    ),
    (error: unknown) => error instanceof SafeFetchError && error.code === "blocked_host",
  );
});

Deno.test('429 retries wait for a bounded Retry-After value', async () => {
  let calls = 0
  const delays: number[] = []
  const body = await fetchSecureSource(
    { url: sourceUrl, allowedHosts, kind: 'json', maxAttempts: 3 },
    {
      resolveHost: publicResolver,
      sleep: async (milliseconds) => { delays.push(milliseconds) },
      pinnedFetch: async () => {
        calls += 1
        if (calls === 1) return new Response('{"error":"rate_limited"}', {
          status: 429,
          headers: { 'content-type': 'application/json', 'retry-after': '2' },
        })
        return Response.json({ events: [] })
      },
    },
  )

  assert.equal(body, '{"events":[]}')
  assert.equal(calls, 2)
  assert.deepEqual(delays, [2_000])
})

Deno.test('excessive Retry-After is not retried early inside the same ingestion run', async () => {
  let calls = 0
  const delays: number[] = []
  await assert.rejects(
    fetchSecureSource(
      { url: sourceUrl, allowedHosts, kind: 'json', maxAttempts: 3 },
      {
        resolveHost: publicResolver,
        sleep: async (milliseconds) => { delays.push(milliseconds) },
        pinnedFetch: async () => {
          calls += 1
          return new Response('{"error":"rate_limited"}', {
            status: 429,
            headers: { 'content-type': 'application/json', 'retry-after': '60' },
          })
        },
      },
    ),
    (error: unknown) => error instanceof SafeFetchError &&
      error.code === 'http_status' &&
      error.retryAfterMs === 60_000,
  )

  assert.equal(calls, 1)
  assert.deepEqual(delays, [])
})

Deno.test('HTTP-date Retry-After is parsed into a non-negative delay', async () => {
  const retryAt = new Date(Date.now() + 1_000).toUTCString()
  let calls = 0
  const delays: number[] = []
  await fetchSecureSource(
    { url: sourceUrl, allowedHosts, kind: 'json', maxAttempts: 2 },
    {
      resolveHost: publicResolver,
      sleep: async (milliseconds) => { delays.push(milliseconds) },
      pinnedFetch: async () => {
        calls += 1
        if (calls === 1) return new Response('{}', {
          status: 429,
          headers: { 'content-type': 'application/json', 'retry-after': retryAt },
        })
        return Response.json({ ok: true })
      },
    },
  )

  assert.equal(calls, 2)
  assert.equal(delays.length, 1)
  assert.ok((delays[0] ?? -1) >= 0 && (delays[0] ?? Number.POSITIVE_INFINITY) <= 1_000)
})
