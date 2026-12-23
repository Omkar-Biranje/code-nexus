export type SourceResponseKind = 'json' | 'xml' | 'html'

export interface SecureFetchOptions {
  url: string
  allowedHosts: string[]
  kind: SourceResponseKind
  maxBytes?: number
  timeoutMs?: number
  maxAttempts?: number
  signal?: AbortSignal
  apiKey?: string
  redirectMode?: 'error' | 'same_host' | 'allowlisted'
  redirectAllowedHosts?: string[]
  onResolvedUrl?: (url: string) => void
}

export interface SecureFetchDependencies {
  pinnedFetch?: PinnedEgressFetch
  resolveHost?: (hostname: string) => Promise<string[]>
  sleep?: (milliseconds: number) => Promise<void>
  rateLimit?: (hostname: string) => Promise<void>
}

export interface PinnedEgressRequest {
  url: string
  allowedHosts: string[]
  kind: SourceResponseKind
  maxBytes: number
  timeoutMs: number
  accept: string
  authorization?: string
  redirect?: 'error' | 'same_host' | 'allowlisted'
  redirectAllowedHosts?: string[]
}

export type PinnedEgressFetch = (
  request: PinnedEgressRequest,
  signal?: AbortSignal,
) => Promise<Response>

export function createPinnedEgressProxyFetch(
  config: { url: string; token: string },
  proxyFetch: typeof fetch = fetch,
): PinnedEgressFetch {
  let host: string
  try {
    host = new URL(config.url).hostname
  } catch {
    throw new SafeFetchError('invalid_url', 'Egress proxy URL is invalid.')
  }
  const proxyUrl = validateSourceUrl(config.url, [host])
  if (!config.token.trim()) throw new SafeFetchError('invalid_body', 'Egress proxy token is required.')

  return async (request, signal) =>
    await proxyFetch(proxyUrl, {
      method: 'POST',
      redirect: 'manual',
      signal,
      headers: {
        'Content-Type': 'application/json',
        'X-Egress-Proxy-Token': config.token,
      },
      body: JSON.stringify({
        url: request.url,
        allowedHosts: request.allowedHosts,
        kind: request.kind,
        maxBytes: request.maxBytes,
        timeoutMs: request.timeoutMs,
        accept: request.accept,
        authorization: request.authorization,
        redirect: request.redirect ?? 'error',
        redirectAllowedHosts: request.redirectAllowedHosts ?? [],
      }),
    })
}

export function createHostRateLimiter(
  minimumIntervalMs: number,
  sleep: (milliseconds: number) => Promise<void> = defaultSleep,
): (hostname: string) => Promise<void> {
  const queues = new Map<string, Promise<void>>()
  const lastRequestAt = new Map<string, number>()

  return async (hostname) => {
    const host = normalizeHostname(hostname)
    const previous = queues.get(host) ?? Promise.resolve()
    const current = previous.then(async () => {
      const waitMs = minimumIntervalMs - (Date.now() - (lastRequestAt.get(host) ?? 0))
      if (waitMs > 0) await sleep(waitMs)
      lastRequestAt.set(host, Date.now())
    })
    queues.set(host, current)
    try {
      await current
    } finally {
      if (queues.get(host) === current) queues.delete(host)
    }
  }
}

export class SafeFetchError extends Error {
  readonly code: 'invalid_url' | 'blocked_host' | 'redirect' | 'http_status' | 'content_type' | 'too_large' | 'timeout' | 'invalid_body'
  readonly upstreamCode?: string
  readonly retryAfterMs?: number

  constructor(
    code: SafeFetchError['code'],
    message: string,
    upstreamCode?: string,
    retryAfterMs?: number,
  ) {
    super(message)
    this.name = 'SafeFetchError'
    this.code = code
    this.upstreamCode = upstreamCode
    this.retryAfterMs = retryAfterMs
  }
}

const DEFAULT_MAX_BYTES = 1_000_000
const DEFAULT_TIMEOUT_MS = 8_000
const DEFAULT_MAX_ATTEMPTS = 3
const MAX_RETRY_AFTER_MS = 15_000
const RETRYABLE_STATUSES = new Set([408, 425, 429, 500, 502, 503, 504])

export function validateSourceUrl(value: string, allowedHosts: string[]): URL {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new SafeFetchError('invalid_url', 'Source URL is invalid.')
  }

  const hostname = normalizeHostname(url.hostname)
  const hasEmbeddedCredential = [...url.searchParams.keys()].some((key) =>
    /(?:api[_-]?key|access[_-]?token|auth(?:orization)?(?:[_-]?token)?|client[_-]?secret|oauth[_-]?token|password|secret|signature|(?:^|[_-])(?:key|token|sig)(?:$|[_-]))/i.test(key),
  )
  if (
    url.protocol !== 'https:' ||
    !hostname ||
    url.username ||
    url.password ||
    hasEmbeddedCredential ||
    (url.port && url.port !== '443') ||
    url.hash ||
    isBlockedHostname(hostname)
  ) {
    throw new SafeFetchError('invalid_url', 'Source URL must be a public HTTPS URL.')
  }

  const allowed = allowedHosts.map(normalizeHostname).filter(Boolean)
  if (allowed.length === 0 || !allowed.includes(hostname) || allowedHosts.some((host) => host.includes('*'))) {
    throw new SafeFetchError('blocked_host', 'Source host is not explicitly allowlisted.')
  }

  return url
}

export async function fetchSecureSource(
  options: SecureFetchOptions,
  dependencies: SecureFetchDependencies = {},
): Promise<string> {
  const url = validateSourceUrl(options.url, options.allowedHosts)
  const resolveHost = dependencies.resolveHost ?? emptyResolver
  const sleep = dependencies.sleep ?? defaultSleep
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES
  const maxAttempts = options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS
  const pinnedFetch = dependencies.pinnedFetch

  if (!pinnedFetch) {
    throw new SafeFetchError('blocked_host', 'Pinned egress transport is not configured.')
  }
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 3) {
    throw new SafeFetchError('invalid_body', 'Invalid source retry configuration.')
  }

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      await withTimeout(assertPublicResolution(url.hostname, resolveHost), timeoutMs)
      await dependencies.rateLimit?.(url.hostname)
      return await fetchOnce(url, options, {
        pinnedFetch,
        timeoutMs,
        maxBytes,
      })
    } catch (error) {
      if (error instanceof SafeFetchError) {
        const retryable = error.code === 'timeout' || (error.code === 'http_status' && isRetryableStatus(error.message))
        if (
          !retryable ||
          options.signal?.aborted ||
          attempt + 1 >= maxAttempts ||
          (error.retryAfterMs !== undefined && error.retryAfterMs > MAX_RETRY_AFTER_MS)
        ) {
          throw error
        }
      } else if (options.signal?.aborted || attempt + 1 >= maxAttempts) {
        throw new SafeFetchError('timeout', 'Source request timed out or failed.')
      }

      const retryAfterMs = error instanceof SafeFetchError ? error.retryAfterMs : undefined
      await sleep(retryAfterMs ?? 250 * 2 ** attempt)
    }
  }

  throw new SafeFetchError('http_status', 'Source request failed.')
}

async function fetchOnce(
  url: URL,
  options: SecureFetchOptions,
  dependencies: {
    pinnedFetch: PinnedEgressFetch
    timeoutMs: number
    maxBytes: number
  },
): Promise<string> {
  const controller = new AbortController()
  const abortFromCaller = () => controller.abort()
  if (options.signal?.aborted) controller.abort()
  else options.signal?.addEventListener('abort', abortFromCaller, { once: true })
  const timeout = setTimeout(() => controller.abort(), dependencies.timeoutMs)

  try {
    const headers = new Headers({
      Accept:
        options.kind === 'json'
          ? 'application/json, application/*+json'
          : options.kind === 'html'
            ? 'text/html, application/xhtml+xml'
            : 'application/rss+xml, application/atom+xml, application/xml, text/xml',
    })
    if (options.apiKey) headers.set('Authorization', `Bearer ${options.apiKey}`)

    const response = await dependencies.pinnedFetch(
      {
        url: url.toString(),
        allowedHosts: options.allowedHosts,
        kind: options.kind,
        maxBytes: dependencies.maxBytes,
        timeoutMs: dependencies.timeoutMs,
        accept: headers.get('accept') ?? '',
        authorization: headers.get('authorization') ?? undefined,
        redirect: options.redirectMode ?? (options.kind === 'html' ? 'same_host' : 'error'),
        redirectAllowedHosts: options.redirectAllowedHosts ?? [],
      },
      controller.signal,
    )
    if (response.status >= 300 && response.status < 400) {
      await response.body?.cancel()
      throw new SafeFetchError('redirect', 'Source redirects are not permitted.')
    }
    if (!response.ok) {
      let upstreamCode: string | undefined
      try {
        const body = await response.text()
        const parsed = JSON.parse(body) as { error?: unknown }
        if (typeof parsed.error === 'string' && /^[a-z0-9_]{1,80}$/.test(parsed.error)) {
          upstreamCode = parsed.error
        }
      } catch {
        // Keep proxy response bodies out of logs; retain only a known error code.
      }
      throw new SafeFetchError('http_status', `HTTP ${response.status}`, upstreamCode, parseRetryAfter(response.headers.get('retry-after')))
    }
    if (!hasExpectedContentType(response.headers.get('content-type'), options.kind)) {
      await response.body?.cancel()
      throw new SafeFetchError('content_type', 'Source returned an unexpected content type.')
    }

    const contentLength = response.headers.get('content-length')
    if (contentLength && Number(contentLength) > dependencies.maxBytes) {
      await response.body?.cancel()
      throw new SafeFetchError('too_large', 'Source response exceeds the size limit.')
    }

    const resolvedHeader = response.headers.get('x-cn-final-url')
    const resolvedUrl = resolvedHeader
      ? validateResolvedUrl(resolvedHeader, url.hostname, options.redirectAllowedHosts ?? [])
      : url.toString()
    options.onResolvedUrl?.(resolvedUrl)
    return await readLimitedBody(response, dependencies.maxBytes)
  } catch (error) {
    if (error instanceof SafeFetchError) throw error
    if (controller.signal.aborted) throw new SafeFetchError('timeout', 'Source request timed out.')
    throw error
  } finally {
    clearTimeout(timeout)
    options.signal?.removeEventListener('abort', abortFromCaller)
  }
}

function validateResolvedUrl(
  value: string,
  originalHost: string,
  redirectAllowedHosts: string[],
): string {
  let parsed: URL
  try {
    parsed = new URL(value)
  } catch {
    throw new SafeFetchError('invalid_url', 'Egress proxy returned an invalid final URL.')
  }
  const host = normalizeHostname(parsed.hostname)
  const permitted = host === normalizeHostname(originalHost) ||
    redirectAllowedHosts.some((entry) => {
      const pattern = normalizeHostname(entry.replace(/^\*\./, ''))
      return entry.startsWith('*.')
        ? host.endsWith(`.${pattern}`) && host !== pattern
        : host === pattern
    })
  if (!permitted) {
    throw new SafeFetchError('blocked_host', 'Egress proxy final host was not in the request redirect allowlist.')
  }
  return validateSourceUrl(parsed.toString(), [host]).toString()
}

async function readLimitedBody(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) return ''

  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > maxBytes) {
        await reader.cancel()
        throw new SafeFetchError('too_large', 'Source response exceeds the size limit.')
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }

  const bytes = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }

  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    throw new SafeFetchError('invalid_body', 'Source response is not valid UTF-8.')
  }
}

function hasExpectedContentType(value: string | null, kind: SourceResponseKind): boolean {
  if (!value) return false
  const contentType = value.split(';', 1)[0].trim().toLowerCase()
  if (kind === 'json') return contentType === 'application/json' || contentType.endsWith('+json')
  if (kind === 'html') return ['text/html', 'application/xhtml+xml'].includes(contentType)
  return ['application/rss+xml', 'application/atom+xml', 'application/xml', 'text/xml'].includes(contentType)
}

async function assertPublicResolution(
  hostnameValue: string,
  resolveHost: (hostname: string) => Promise<string[]>,
): Promise<void> {
  const hostname = normalizeHostname(hostnameValue)
  if (!hostname || isBlockedHostname(hostname)) {
    throw new SafeFetchError('blocked_host', 'Source resolves to a blocked network destination.')
  }
  if (isIpAddress(hostname)) return

  let addresses: string[]
  try {
    addresses = await resolveHost(hostname)
  } catch {
    throw new SafeFetchError('blocked_host', 'Source host could not be safely resolved.')
  }
  if (addresses.length === 0 || addresses.some((address) => isBlockedHostname(normalizeHostname(address)))) {
    throw new SafeFetchError('blocked_host', 'Source resolves to a blocked network destination.')
  }
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timeout: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timeout = setTimeout(() => reject(new SafeFetchError('timeout', 'Source DNS lookup timed out.')), timeoutMs)
      }),
    ])
  } finally {
    if (timeout !== undefined) clearTimeout(timeout)
  }
}

function isBlockedHostname(hostname: string): boolean {
  const host = normalizeHostname(hostname)
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.test') ||
    host.endsWith('.corp') ||
    host.endsWith('.lan') ||
    host.endsWith('.intranet') ||
    host.endsWith('.home.arpa') ||
    host.endsWith('.private') ||
    !host.includes('.') && !isIpAddress(host)
  ) {
    return true
  }

  const ipv4 = parseIpv4(host)
  if (ipv4) {
    const [a, b, c] = ipv4
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0 && (c === 0 || c === 2)) ||
      (a === 192 && b === 88 && c === 99) ||
      (a === 192 && b === 31 && c === 196) ||
      (a === 192 && b === 52 && c === 193) ||
      (a === 192 && b === 175 && c === 48) ||
      (a === 198 && (b === 18 || b === 19)) ||
      (a === 198 && b === 51 && c === 100) ||
      (a === 203 && b === 0 && c === 113)
    )
  }

  if (host.includes(':')) {
    const groups = parseIpv6Groups(host)
    if (!groups) return true
    if (groups.slice(0, 5).every((group) => group === 0) && groups[5] === 0xffff) {
      const mapped = [groups[6] >> 8, groups[6] & 0xff, groups[7] >> 8, groups[7] & 0xff]
      return isBlockedHostname(mapped.join('.'))
    }
    const firstGroup = groups[0]
    return (
      firstGroup < 0x2000 ||
      firstGroup > 0x3fff ||
      (firstGroup === 0x2001 && (groups[1] <= 0x01ff || groups[1] === 0x0db8)) ||
      firstGroup === 0x2002 ||
      firstGroup === 0x3fff
    )
  }

  return false
}

function parseIpv4(host: string): number[] | null {
  const parts = host.split('.')
  if (parts.length !== 4 || parts.some((part) => !/^\d{1,3}$/.test(part))) return null
  const values = parts.map(Number)
  return values.every((value) => value >= 0 && value <= 255) ? values : null
}

function parseIpv6Groups(host: string): number[] | null {
  const sections = host.split('::')
  if (sections.length > 2) return null
  const parseSection = (section: string): number[] | null => {
    if (!section) return []
    const parts = section.split(':')
    if (parts.some((part) => !/^[0-9a-f]{1,4}$/i.test(part))) return null
    return parts.map((part) => Number.parseInt(part, 16))
  }
  const left = parseSection(sections[0])
  const right = parseSection(sections[1] ?? '')
  if (!left || !right) return null

  if (sections.length === 1) return left.length === 8 ? left : null
  const missing = 8 - left.length - right.length
  if (missing < 1) return null
  return [...left, ...Array.from({ length: missing }, () => 0), ...right]
}

function isIpAddress(host: string): boolean {
  return parseIpv4(host) !== null || host.includes(':')
}

function normalizeHostname(hostname: string): string {
  return hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '')
}

function parseRetryAfter(value: string | null, now = Date.now()): number | undefined {
  if (!value) return undefined
  const header = value.trim()
  if (!header) return undefined

  if (/^\d+$/.test(header)) {
    const seconds = Number(header)
    return Number.isSafeInteger(seconds) ? seconds * 1_000 : undefined
  }

  const retryAt = Date.parse(header)
  if (!Number.isFinite(retryAt)) return undefined
  return Math.max(0, retryAt - now)
}

function isRetryableStatus(message: string): boolean {
  const status = Number(message.match(/^HTTP (\d+)$/)?.[1])
  return RETRYABLE_STATUSES.has(status)
}

async function emptyResolver(): Promise<string[]> {
  return []
}

async function defaultSleep(milliseconds: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, milliseconds))
}
