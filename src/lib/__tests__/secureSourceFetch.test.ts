import { describe, expect, it, vi } from 'vitest'
import {
  SafeFetchError,
  createPinnedEgressProxyFetch,
  fetchSecureSource,
  type PinnedEgressFetch,
} from '../../../supabase/functions/_shared/secureFetch'

const publicResolver = async () => ['93.184.216.34']

function mockPinnedFetch(fetchImpl: typeof fetch): PinnedEgressFetch {
  return async (request, signal) =>
    await fetchImpl(request.url, {
      method: 'GET',
      headers: { Accept: request.accept },
      redirect: 'manual',
      signal,
    })
}

describe('secure source fetching', () => {
  it('rejects invalid and non-HTTPS URLs before requesting them', async () => {
    await expect(
      fetchSecureSource(
        { url: 'http://feeds.example.com/events.xml', allowedHosts: ['feeds.example.com'], kind: 'xml' },
        { resolveHost: publicResolver },
      ),
    ).rejects.toMatchObject({ name: 'SafeFetchError', code: 'invalid_url' })
    await expect(
      fetchSecureSource(
        { url: 'https://other.example.com/events.xml', allowedHosts: ['feeds.example.com'], kind: 'xml' },
        { resolveHost: publicResolver },
      ),
    ).rejects.toMatchObject({ name: 'SafeFetchError', code: 'blocked_host' })
  })

  it('blocks private and internal destinations, including private DNS answers', async () => {
    await expect(
      fetchSecureSource(
        { url: 'https://127.0.0.1/feed', allowedHosts: ['127.0.0.1'], kind: 'xml' },
        { resolveHost: publicResolver },
      ),
    ).rejects.toMatchObject({ code: 'invalid_url' })
    await expect(
      fetchSecureSource(
        { url: 'https://feeds.example.com/feed', allowedHosts: ['feeds.example.com'], kind: 'xml' },
        { resolveHost: async () => ['10.0.0.4'] },
      ),
    ).rejects.toMatchObject({ code: 'blocked_host' })
    await expect(
      fetchSecureSource(
        { url: 'https://metadata.internal/feed', allowedHosts: ['metadata.internal'], kind: 'xml' },
        { resolveHost: publicResolver },
      ),
    ).rejects.toMatchObject({ code: 'invalid_url' })
  })

  it('blocks reserved IPv4 and IPv6 destinations', async () => {
    for (const url of [
      'https://192.88.99.1/feed',
      'https://198.51.100.1/feed',
      'https://[2001:db8::1]/feed',
      'https://[2001:2::1]/feed',
      'https://[::ffff:192.168.1.1]/feed',
    ]) {
      await expect(
        fetchSecureSource(
          { url, allowedHosts: [new URL(url).hostname], kind: 'xml' },
          { resolveHost: publicResolver },
        ),
      ).rejects.toMatchObject({ code: 'invalid_url' })
    }
  })

  it('requires a configured pinned egress transport before making requests', async () => {
    await expect(
      fetchSecureSource(
        {
          url: 'https://feeds.example.com/events.xml',
          allowedHosts: ['feeds.example.com'],
          kind: 'xml',
        },
        { resolveHost: publicResolver },
      ),
    ).rejects.toMatchObject({ code: 'blocked_host' })
  })

  it('sends source requests through the configured egress proxy only', async () => {
    const proxyFetch = vi.fn<typeof fetch>(async (_input, init) => {
      expect(init?.method).toBe('POST')
      expect(init?.redirect).toBe('manual')
      return new Response('<rss/>', { headers: { 'Content-Type': 'application/rss+xml' } })
    })
    const pinnedFetch = createPinnedEgressProxyFetch(
      { url: 'https://egress.example.net/fetch', token: 'test-proxy-token' },
      proxyFetch,
    )

    await fetchSecureSource(
      {
        url: 'https://feeds.example.com/events.xml',
        allowedHosts: ['feeds.example.com'],
        kind: 'xml',
        maxAttempts: 1,
      },
      { pinnedFetch, resolveHost: publicResolver },
    )

    expect(proxyFetch).toHaveBeenCalledTimes(1)
    const [proxyUrl, init] = proxyFetch.mock.calls[0]
    expect(String(proxyUrl)).toBe('https://egress.example.net/fetch')
    expect(JSON.parse(String(init?.body))).toMatchObject({
      url: 'https://feeds.example.com/events.xml',
      allowedHosts: ['feeds.example.com'],
      redirect: 'error',
    })
    expect(new Headers(init?.headers).get('X-Egress-Proxy-Token')).toBe('test-proxy-token')
  })

  it('rejects redirects instead of following them', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () =>
      new Response(null, { status: 302, headers: { Location: 'https://internal.example/' } }),
    )
    await expect(
      fetchSecureSource(
        { url: 'https://feeds.example.com/feed', allowedHosts: ['feeds.example.com'], kind: 'xml', maxAttempts: 1 },
        { pinnedFetch: mockPinnedFetch(fetchImpl), resolveHost: publicResolver },
      ),
    ).rejects.toMatchObject({ code: 'redirect' })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('aborts timed-out requests', async () => {
    const fetchImpl: typeof fetch = async (_input, init) =>
      await new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true })
      })

    await expect(
      fetchSecureSource(
        {
          url: 'https://feeds.example.com/feed',
          allowedHosts: ['feeds.example.com'],
          kind: 'xml',
          timeoutMs: 5,
          maxAttempts: 1,
        },
        { pinnedFetch: mockPinnedFetch(fetchImpl), resolveHost: publicResolver },
      ),
    ).rejects.toMatchObject({ name: 'SafeFetchError', code: 'timeout' })
  })

  it('rejects responses that exceed the maximum size', async () => {
    await expect(
      fetchSecureSource(
        {
          url: 'https://feeds.example.com/feed',
          allowedHosts: ['feeds.example.com'],
          kind: 'xml',
          maxBytes: 3,
          maxAttempts: 1,
        },
        {
          pinnedFetch: mockPinnedFetch(async () =>
            new Response('123456', {
              headers: { 'Content-Type': 'application/xml', 'Content-Length': '6' },
            }),
          ),
          resolveHost: publicResolver,
        },
      ),
    ).rejects.toMatchObject({ name: 'SafeFetchError', code: 'too_large' } satisfies Partial<SafeFetchError>)

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('1234'))
        controller.close()
      },
    })
    await expect(
      fetchSecureSource(
        {
          url: 'https://feeds.example.com/feed',
          allowedHosts: ['feeds.example.com'],
          kind: 'xml',
          maxBytes: 3,
          maxAttempts: 1,
        },
        {
          pinnedFetch: mockPinnedFetch(async () => new Response(stream, { headers: { 'Content-Type': 'application/xml' } })),
          resolveHost: publicResolver,
        },
      ),
    ).rejects.toMatchObject({ code: 'too_large' })
  })

  it('requires the expected JSON content type and rejects embedded API credentials', async () => {
    await expect(
      fetchSecureSource(
        {
          url: 'https://feeds.example.com/api?api_key=secret',
          allowedHosts: ['feeds.example.com'],
          kind: 'json',
        },
        { resolveHost: publicResolver },
      ),
    ).rejects.toMatchObject({ code: 'invalid_url' })
    await expect(
      fetchSecureSource(
        {
          url: 'https://feeds.example.com/api',
          allowedHosts: ['feeds.example.com'],
          kind: 'json',
          maxAttempts: 1,
        },
        {
          pinnedFetch: mockPinnedFetch(async () => new Response('{}', { headers: { 'Content-Type': 'text/plain' } })),
          resolveHost: publicResolver,
        },
      ),
    ).rejects.toMatchObject({ code: 'content_type' })
  })
})
