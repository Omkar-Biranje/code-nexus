import {
  createEngineRuntime,
  createServiceClient,
  ingestConfiguredSource,
  listEnabledSources,
  type RunSummary,
} from '../_shared/engine.ts'
import {
  authorizeAdminOrCron,
  corsHeaders,
  isOriginAllowed,
  jsonResponse,
  parseOriginAllowlist,
  validateEmptyJsonRequest,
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

    const { sources, skippedSourceCount } = await listEnabledSources(client)
    const results: RunSummary[] = []
    let runsWithoutSummary = 0
    for (const source of sources) {
      try {
        results.push(await ingestConfiguredSource(client, source, runtime, request.signal))
      } catch {
        runsWithoutSummary += 1
      }
    }

    const failed = results.filter((result) => result.status === 'failed').length + runsWithoutSummary
    const counts = results.reduce(
      (total, result) => ({
        discovered: total.discovered + result.discovered,
        created: total.created + result.created,
        updated: total.updated + result.updated,
        published: total.published + result.published,
        review: total.review + result.review,
        duplicate: total.duplicate + result.duplicate,
        skipped: total.skipped + result.skipped,
        failed: total.failed + result.failed,
      }),
      { discovered: 0, created: 0, updated: 0, published: 0, review: 0, duplicate: 0, skipped: 0, failed: 0 },
    )
    counts.failed += runsWithoutSummary

    return jsonResponse(
      request,
      allowedOrigins,
      {
        ok: failed === 0,
        sourcesAttempted: sources.length,
        sourceRunsWithSummary: results.length,
        runsWithoutSummary,
        sourcesSkipped: skippedSourceCount,
        failedRuns: failed,
        counts,
      },
      failed === 0 ? 200 : 502,
    )
  } catch {
    return jsonResponse(request, allowedOrigins, { error: 'Refresh request failed' }, 500)
  }
})
