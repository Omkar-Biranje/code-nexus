import { createClient } from 'npm:@supabase/supabase-js@2.119.2'

export interface AuthContext {
  supabaseUrl: string
  anonKey: string
  cronSecret: string
}

export function parseOriginAllowlist(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => {
      try {
        const parsed = new URL(origin)
        const secureOrigin = parsed.protocol === 'https:'
        const localDevelopmentOrigin =
          parsed.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname)
        return (secureOrigin || localDevelopmentOrigin) && parsed.origin === origin
      } catch {
        return false
      }
    })
}

export function isOriginAllowed(request: Request, allowedOrigins: string[]): boolean {
  const origin = request.headers.get('origin')
  return origin === null || allowedOrigins.includes(origin)
}

export function corsHeaders(request: Request, allowedOrigins: string[]): Headers {
  const headers = new Headers({
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, x-cron-secret',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  })
  const origin = request.headers.get('origin')
  if (origin && allowedOrigins.includes(origin)) headers.set('Access-Control-Allow-Origin', origin)
  return headers
}

export function jsonResponse(
  request: Request,
  allowedOrigins: string[],
  body: unknown,
  status = 200,
): Response {
  const headers = corsHeaders(request, allowedOrigins)
  headers.set('Content-Type', 'application/json; charset=utf-8')
  return new Response(JSON.stringify(body), { status, headers })
}

export async function authorizeAdminOrCron(
  request: Request,
  context: AuthContext,
): Promise<'admin' | 'cron' | 'forbidden' | null> {
  const suppliedCronSecret = request.headers.get('x-cron-secret')
  if (suppliedCronSecret && constantTimeEqual(suppliedCronSecret, context.cronSecret)) return 'cron'

  const authorization = request.headers.get('authorization') ?? ''
  if (!authorization.startsWith('Bearer ') || !context.anonKey) return null

  const caller = createClient(context.supabaseUrl, context.anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: authorization } },
  })
  const { data: userData, error: userError } = await caller.auth.getUser()
  const userId = userData.user?.id
  if (userError || !userId) return null

  const { data: isAdmin, error: adminError } = await caller.rpc('is_admin', { uid: userId })
  if (adminError) return null
  return isAdmin === true ? 'admin' : 'forbidden'
}

export async function readJsonRequest(
  request: Request,
  maxBytes = 8_192,
): Promise<unknown> {
  const contentType = request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase()
  if (contentType !== 'application/json') throw new Error('invalid_content_type')

  const contentLength = request.headers.get('content-length')
  if (contentLength && Number(contentLength) > maxBytes) throw new Error('request_too_large')
  if (!request.body) throw new Error('invalid_json')

  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > maxBytes) {
      await reader.cancel()
      throw new Error('request_too_large')
    }
    chunks.push(value)
  }

  const bytes = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) as unknown
  } catch {
    throw new Error('invalid_json')
  }
}

export async function validateEmptyJsonRequest(request: Request): Promise<void> {
  if (!request.body || request.headers.get('content-length') === '0') return
  const body = await readJsonRequest(request, 8_192)
  if (
    typeof body !== 'object' ||
    body === null ||
    Array.isArray(body) ||
    Object.keys(body).length > 0
  ) {
    throw new Error('unexpected_request_body')
  }
}

function constantTimeEqual(left: string, right: string): boolean {
  const encoder = new TextEncoder()
  const leftBytes = encoder.encode(left)
  const rightBytes = encoder.encode(right)
  const length = Math.max(leftBytes.length, rightBytes.length)
  let difference = leftBytes.length ^ rightBytes.length
  for (let index = 0; index < length; index += 1) {
    difference |= (leftBytes[index] ?? 0) ^ (rightBytes[index] ?? 0)
  }
  return difference === 0 && right.length > 0
}
