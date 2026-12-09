import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.119.2'
import { constantTimeEqual } from '../_shared/whatsapp.ts'

type OutboxRow = {
  id: string
  user_id: string
  phone_e164: string
  title: string
  body: string
  template_name: string
  template_language: string
  attempt_count: number
}

type ProviderResponse = {
  messages?: Array<{ id?: string }>
  error?: { code?: number; error_subcode?: number; message?: string }
}

Deno.serve(async (request: Request) => {
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 })

  const supplied = request.headers.get('x-cron-secret') ?? ''
  const configuredSecrets = [
    Deno.env.get('WHATSAPP_DISPATCH_SECRET'),
    Deno.env.get('PHASE5B_CRON_SECRET'),
  ].filter((value): value is string => Boolean(value && value.length >= 32))
  if (!configuredSecrets.some((secret) => constantTimeEqual(supplied, secret))) {
    return new Response('Unauthorized', { status: 401 })
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const accessToken = Deno.env.get('WHATSAPP_ACCESS_TOKEN')
  const phoneNumberId = Deno.env.get('WHATSAPP_PHONE_NUMBER_ID')
  const apiVersion = Deno.env.get('WHATSAPP_API_VERSION') ?? 'v27.0'
  const templateNameOverride = Deno.env.get('WHATSAPP_TEMPLATE_NAME')
  const templateLanguageOverride = Deno.env.get('WHATSAPP_TEMPLATE_LANGUAGE')

  if (!supabaseUrl || !serviceRoleKey) return new Response('Server configuration is incomplete', { status: 500 })
  const missingConfiguration = [
    ...(!accessToken ? ['WHATSAPP_ACCESS_TOKEN'] : []),
    ...(!phoneNumberId ? ['WHATSAPP_PHONE_NUMBER_ID'] : []),
    ...(!/^v\\d+\\.\\d+$/.test(apiVersion) ? ['WHATSAPP_API_VERSION'] : []),
  ]
  if (missingConfiguration.length > 0) {
    // Keep the scheduled worker healthy while Meta onboarding is pending.
    // No rows are claimed and no message is sent until provider credentials exist.
    return Response.json({
      ok: true,
      paused: true,
      reason: 'whatsapp_provider_not_configured',
      missingConfiguration,
    })
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  const { data: claimed, error: claimError } = await admin.rpc(
    'claim_whatsapp_notification_outbox',
    { p_batch_size: 25 },
  )
  if (claimError) {
    return Response.json({ error: 'Could not claim WhatsApp notification jobs' }, { status: 500 })
  }

  const rows = Array.isArray(claimed) ? claimed as OutboxRow[] : []
  let sent = 0
  let cancelled = 0
  let retried = 0
  let failed = 0

  for (const row of rows) {
    const outcome = await deliverOne(
      admin,
      row,
      accessToken,
      phoneNumberId,
      apiVersion,
      templateNameOverride,
      templateLanguageOverride,
    )
    if (outcome === 'sent') sent += 1
    else if (outcome === 'cancelled') cancelled += 1
    else if (outcome === 'retried') retried += 1
    else failed += 1
  }

  return Response.json({ ok: true, claimed: rows.length, sent, cancelled, retried, failed })
})

async function deliverOne(
  admin: SupabaseClient,
  row: OutboxRow,
  accessToken: string,
  phoneNumberId: string,
  apiVersion: string,
  templateNameOverride?: string,
  templateLanguageOverride?: string,
): Promise<'sent' | 'cancelled' | 'retried' | 'failed'> {
  const { data: preference, error: preferenceError } = await admin.from('notification_preferences')
    .select('whatsapp_enabled,whatsapp_phone,whatsapp_verified_at,whatsapp_opted_in_at,whatsapp_opted_out_at')
    .eq('user_id', row.user_id)
    .maybeSingle()

  if (preferenceError) {
    return scheduleRetry(admin, row, 'preference_lookup_failed')
  }

  const eligible =
    preference?.whatsapp_enabled === true &&
    preference.whatsapp_phone === row.phone_e164 &&
    Boolean(preference.whatsapp_verified_at) &&
    Boolean(preference.whatsapp_opted_in_at) &&
    !preference.whatsapp_opted_out_at

  if (!eligible) {
    await admin.from('whatsapp_notification_outbox')
      .update({ status: 'cancelled', last_error: 'consent_or_verification_inactive', locked_at: null, updated_at: new Date().toISOString() })
      .eq('id', row.id)
    return 'cancelled'
  }

  const templateName = templateNameOverride || row.template_name
  const templateLanguage = templateLanguageOverride || row.template_language
  const endpoint = `https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: row.phone_e164.replace(/^\+/, ''),
        type: 'template',
        template: {
          name: templateName,
          language: { code: templateLanguage },
          components: [{
            type: 'body',
            parameters: [
              { type: 'text', text: row.title.slice(0, 60) },
              { type: 'text', text: row.body.slice(0, 900) || 'Open Code Nexus to view this update.' },
            ],
          }],
        },
      }),
      signal: AbortSignal.timeout(15_000),
    })

    const responseText = await response.text()
    let payload: ProviderResponse = {}
    try {
      const parsed: unknown = JSON.parse(responseText)
      if (isRecord(parsed)) payload = parsed as ProviderResponse
    } catch {
      // A non-JSON provider response is treated as a failed attempt.
    }

    const providerMessageId = payload.messages?.[0]?.id
    if (response.ok && providerMessageId) {
      const { error } = await admin.from('whatsapp_notification_outbox')
        .update({
          status: 'sent',
          provider_message_id: providerMessageId,
          sent_at: new Date().toISOString(),
          locked_at: null,
          last_error: null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', row.id)
      if (error) return 'retried'
      return 'sent'
    }

    const providerCode = payload.error?.code ?? response.status
    return scheduleRetry(admin, row, `meta_error_${providerCode}`)
  } catch {
    return scheduleRetry(admin, row, 'provider_request_failed')
  }
}

async function scheduleRetry(
  admin: SupabaseClient,
  row: OutboxRow,
  errorCode: string,
): Promise<'retried' | 'failed'> {
  const terminal = row.attempt_count >= 5
  const delaysMinutes = [1, 5, 15, 60, 240]
  const retryAt = new Date(Date.now() + delaysMinutes[Math.min(Math.max(row.attempt_count - 1, 0), 4)] * 60_000).toISOString()
  const patch = terminal
    ? {
        status: 'failed',
        failed_at: new Date().toISOString(),
        locked_at: null,
        last_error: errorCode,
        updated_at: new Date().toISOString(),
      }
    : {
        status: 'queued',
        next_attempt_at: retryAt,
        locked_at: null,
        last_error: errorCode,
        updated_at: new Date().toISOString(),
      }
  await admin.from('whatsapp_notification_outbox').update(patch).eq('id', row.id)
  return terminal ? 'failed' : 'retried'
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
