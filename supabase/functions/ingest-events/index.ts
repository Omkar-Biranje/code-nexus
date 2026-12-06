import { createEngineRuntime, createServiceClient, ingestConfiguredSource, loadSource } from '../_shared/engine.ts'
import {
  authorizeAdminOrCron,
  corsHeaders,
  isOriginAllowed,
  jsonResponse,
  parseOriginAllowlist,
  readJsonRequest,
} from '../_shared/http.ts'

const runtime = createEngineRuntime()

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
    const caller = await authorizeAdminOrCron(request, {
      supabaseUrl,
      anonKey,
      cronSecret,
    })
    if (caller === 'forbidden') return jsonResponse(request, allowedOrigins, { error: 'Forbidden' }, 403)
    if (!caller) return jsonResponse(request, allowedOrigins, { error: 'Unauthorized' }, 401)

    let body: unknown
    try {
      body = await readJsonRequest(request)
    } catch {
      return jsonResponse(request, allowedOrigins, { error: 'Invalid or oversized request body' }, 400)
    }
    if (!isRecord(body) || typeof body.sourceId !== 'string' || !isUuid(body.sourceId)) {
      return jsonResponse(request, allowedOrigins, { error: 'A valid sourceId is required' }, 400)
    }

    const client = await createServiceClient()
    const source = await loadSource(client, body.sourceId)
    if (!source) return jsonResponse(request, allowedOrigins, { error: 'Source not found' }, 404)
    if (!source.is_enabled) return jsonResponse(request, allowedOrigins, { error: 'Source is disabled' }, 409)

    const result = await ingestConfiguredSource(client, source, runtime, request.signal)
    return jsonResponse(
      request,
      allowedOrigins,
      {
        ok: result.status === 'succeeded',
        runId: result.runId,
        status: result.status,
        counts: {
          discovered: result.discovered,
          created: result.created,
          updated: result.updated,
          published: result.published,
          review: result.review,
          duplicate: result.duplicate,
          skipped: result.skipped,
          failed: result.failed,
        },
        // Adapter errors are sanitized before they reach this response.
        errors: result.errors.slice(0, 5),
      },
      result.status === 'succeeded' ? 200 : 502,
    )
  } catch {
    return jsonResponse(request, allowedOrigins, { error: 'Ingestion request failed' }, 500)
  }
})

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
}
