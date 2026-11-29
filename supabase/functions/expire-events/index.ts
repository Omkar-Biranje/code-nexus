import { createServiceClient } from '../_shared/engine.ts'
import {
  authorizeAdminOrCron,
  corsHeaders,
  isOriginAllowed,
  jsonResponse,
  parseOriginAllowlist,
  validateEmptyJsonRequest,
} from '../_shared/http.ts'

Deno.serve(async (request: Request) => {
  const allowedOrigins = parseOriginAllowlist(Deno.env.get('CORS_ALLOWED_ORIGINS'))
  if (!isOriginAllowed(request, allowedOrigins)) return jsonResponse(request, allowedOrigins, { error: 'Forbidden origin' }, 403)
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(request, allowedOrigins) })
  if (request.method !== 'POST') return jsonResponse(request, allowedOrigins, { error: 'Method not allowed' }, 405)
  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  const cronSecret = Deno.env.get('PHASE5B_CRON_SECRET')
  if (!supabaseUrl || !anonKey || !Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || !cronSecret) {
    return jsonResponse(request, allowedOrigins, { error: 'Server configuration is incomplete' }, 500)
  }

  try {
    const client = await createServiceClient()
    const caller = await authorizeAdminOrCron(request, {
      supabaseUrl,
      anonKey,
      cronSecret,
    })
    if (caller === 'forbidden') return jsonResponse(request, allowedOrigins, { error: 'Forbidden' }, 403)
    if (!caller) return jsonResponse(request, allowedOrigins, { error: 'Unauthorized' }, 401)

    try {
      await validateEmptyJsonRequest(request)
    } catch {
      return jsonResponse(request, allowedOrigins, { error: 'Expected an empty JSON object' }, 400)
    }

    const { data, error } = await client.rpc('expire_stale_hackathons')
    if (error || typeof data !== 'number') {
      return jsonResponse(request, allowedOrigins, { error: 'Expiration operation failed' }, 500)
    }
    return jsonResponse(request, allowedOrigins, { ok: true, archivedCount: data }, 200)
  } catch {
    return jsonResponse(request, allowedOrigins, { error: 'Expiration request failed' }, 500)
  }
})
