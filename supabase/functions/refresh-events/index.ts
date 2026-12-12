import {
  createEngineRuntime,
  createServiceClient,
  ingestConfiguredSource,
  listEnabledSources,
  type RunSummary,
} from '../_shared/engine.ts'
import { classifyRefreshSourceError } from '../_shared/refreshSummary.ts'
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
    const sourceResults: Array<{
      sourceId: string
      sourceName: string
      status: 'succeeded' | 'failed' | 'already_running'
      reason?: string
      discovered: number
      created: number
      updated: number
      review: number
      failed: number
    }> = []
    let runsWithoutSummary = 0
    let alreadyRunning = 0
    for (const source of sources) {
      try {
        const result = await ingestConfiguredSource(client, source, runtime, request.signal)
        results.push(result)
        sourceResults.push({
          sourceId: source.id,
          sourceName: source.name,
          status: result.status,
          discovered: result.discovered,
          created: result.created,
          updated: result.updated,
          review: result.review,
          failed: result.failed,
          ...(result.status === 'failed' ? { reason: result.errors[0] ?? 'source_run_failed' } : {}),
        })
      } catch (sourceError) {
        const classification = classifyRefreshSourceError(sourceError)
        const reason = classification.reason
        if (classification.status === 'already_running') {
          alreadyRunning += 1
          sourceResults.push({
            sourceId: source.id,
            sourceName: source.name,
            status: 'already_running',
            reason,
            discovered: 0,
            created: 0,
            updated: 0,
            review: 0,
            failed: 0,
          })
          continue
        }
        runsWithoutSummary += 1
        sourceResults.push({
          sourceId: source.id,
          sourceName: source.name,
          status: 'failed',
          reason,
          discovered: 0,
          created: 0,
          updated: 0,
          review: 0,
          failed: 1,
        })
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
        sourcesSkipped: skippedSourceCount + alreadyRunning,
        sourcesAlreadyRunning: alreadyRunning,
        failedRuns: failed,
        sourceResults,
        counts,
      },
      // A completed sync with a source-level failure is still a successful HTTP
      // invocation. Clients receive the per-source report instead of a generic
      // "Edge Function returned non-2xx" error; only request/runtime failures
      // should use non-2xx responses.
      200,
    )
  } catch {
    return jsonResponse(request, allowedOrigins, { error: 'Refresh request failed' }, 500)
  }
})
