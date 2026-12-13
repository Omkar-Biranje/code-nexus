export function normalizeWhatsAppPhone(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const digits = value.trim().replace(/[\s().-]/g, '').replace(/^00/, '+')
  if (!digits.startsWith('+')) return null
  return /^\+[1-9]\d{7,14}$/.test(digits) ? digits : null
}

export function normalizeWhatsAppSender(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const digits = value.trim().replace(/[\s().-]/g, '').replace(/^00/, '')
  return normalizeWhatsAppPhone(`+${digits.replace(/^\+/, '')}`)
}

export interface WhatsAppLinkConfiguration {
  businessDisplayNumber?: string | null
  phoneNumberId?: string | null
  accessToken?: string | null
  appSecret?: string | null
  verifyToken?: string | null
  linkCodePepper?: string | null
  apiVersion?: string | null
}

/** Returns only human-readable missing requirements; never returns or logs secret values. */
export function getWhatsAppLinkConfigurationIssues(config: WhatsAppLinkConfiguration): string[] {
  const missing: string[] = []
  if (!normalizeWhatsAppPhone(config.businessDisplayNumber)) missing.push('Business display number (E.164)')
  if (!config.phoneNumberId?.trim()) missing.push('Meta WhatsApp Phone Number ID')
  if (!config.accessToken?.trim()) missing.push('Meta WhatsApp access token')
  if (!config.appSecret || config.appSecret.length < 16) missing.push('Meta app secret (at least 16 characters)')
  if (!config.verifyToken || config.verifyToken.length < 16) missing.push('Webhook verify token (at least 16 characters)')
  if (!config.linkCodePepper || config.linkCodePepper.length < 32) missing.push('Link-code pepper (at least 32 characters)')
  const apiVersion = config.apiVersion?.trim() || 'v27.0'
  if (!/^v\d+\.\d+$/.test(apiVersion)) missing.push('Valid WhatsApp Graph API version')
  return missing
}

export function constantTimeEqual(left: string, right: string): boolean {
  const a = new TextEncoder().encode(left)
  const b = new TextEncoder().encode(right)
  let mismatch = a.length ^ b.length
  const length = Math.max(a.length, b.length)
  for (let index = 0; index < length; index += 1) {
    mismatch |= (a[index] ?? 0) ^ (b[index] ?? 0)
  }
  return mismatch === 0
}

export async function hmacSha256Hex(secret: string, value: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(value))
  return [...new Uint8Array(signature)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

export function getCorsHeaders(request: Request, allowedOrigins: string[]): Headers {
  const headers = new Headers({
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  })
  const origin = request.headers.get('origin')
  if (origin && allowedOrigins.includes(origin)) headers.set('Access-Control-Allow-Origin', origin)
  return headers
}

export function getAllowedOrigins(): string[] {
  const defaults = [
    'https://code-nexus-collaboration-preview.onrender.com',
    'https://code-nexus-staging-preview.onrender.com',
  ]
  const configured = (Deno.env.get('CORS_ALLOWED_ORIGINS') ?? '').split(',')
  return [...new Set([...defaults, ...configured.map((origin) => origin.trim())])]
    .filter((origin) => {
      try {
        const parsed = new URL(origin)
        return parsed.protocol === 'https:' && parsed.origin === origin
      } catch {
        return false
      }
    })
}

export function jsonResponse(
  request: Request,
  allowedOrigins: string[],
  body: unknown,
  status = 200,
): Response {
  const headers = getCorsHeaders(request, allowedOrigins)
  headers.set('Content-Type', 'application/json; charset=utf-8')
  return new Response(JSON.stringify(body), { status, headers })
}

export async function readJsonBody(request: Request, maxBytes = 8_192): Promise<Record<string, unknown> | null> {
  const contentType = request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase()
  if (contentType !== 'application/json') return null
  const raw = await request.text()
  if (new TextEncoder().encode(raw).byteLength > maxBytes) return null
  try {
    const parsed = JSON.parse(raw)
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
      ? parsed as Record<string, unknown>
      : null
  } catch {
    return null
  }
}


export function getMissingWhatsAppConfiguration(
  env: Record<string, string | undefined>,
): string[] {
  const required = [
    'WHATSAPP_ACCESS_TOKEN',
    'WHATSAPP_PHONE_NUMBER_ID',
    'WHATSAPP_APP_SECRET',
    'WHATSAPP_VERIFY_TOKEN',
    'WHATSAPP_BUSINESS_DISPLAY_NUMBER',
    'WHATSAPP_LINK_CODE_PEPPER',
    'WHATSAPP_TEMPLATE_NAME',
    'WHATSAPP_TEMPLATE_LANGUAGE',
  ]
  const missing = required.filter((name) => !env[name]?.trim())

  if (
    env.WHATSAPP_BUSINESS_DISPLAY_NUMBER?.trim() &&
    !normalizeWhatsAppPhone(env.WHATSAPP_BUSINESS_DISPLAY_NUMBER)
  ) missing.push('WHATSAPP_BUSINESS_DISPLAY_NUMBER (must be E.164)')
  if (
    env.WHATSAPP_PHONE_NUMBER_ID?.trim() &&
    !/^[0-9]+$/.test(env.WHATSAPP_PHONE_NUMBER_ID.trim())
  ) missing.push('WHATSAPP_PHONE_NUMBER_ID (must be numeric)')
  if (
    env.WHATSAPP_APP_SECRET?.trim() &&
    env.WHATSAPP_APP_SECRET.trim().length < 16
  ) missing.push('WHATSAPP_APP_SECRET (must be at least 16 characters)')
  if (
    env.WHATSAPP_LINK_CODE_PEPPER?.trim() &&
    env.WHATSAPP_LINK_CODE_PEPPER.trim().length < 32
  ) missing.push('WHATSAPP_LINK_CODE_PEPPER (must be at least 32 characters)')
  if (
    env.WHATSAPP_API_VERSION?.trim() &&
    !/^v[0-9]+[.][0-9]+$/.test(env.WHATSAPP_API_VERSION.trim())
  ) missing.push('WHATSAPP_API_VERSION (expected format vNN.N)')

  return [...new Set(missing)]
}
