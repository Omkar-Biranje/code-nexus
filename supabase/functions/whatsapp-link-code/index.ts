import { createClient } from 'npm:@supabase/supabase-js@2.119.2'
import {
  getAllowedOrigins,
  getMissingWhatsAppConfiguration,
  jsonResponse,
  normalizeWhatsAppPhone,
  readJsonBody,
  hmacSha256Hex,
  getWhatsAppLinkConfigurationIssues,
} from '../_shared/whatsapp.ts'

Deno.serve(async (request: Request) => {
  const allowedOrigins = getAllowedOrigins()
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: jsonResponse(request, allowedOrigins, {}).headers })
  }
  if (request.method !== 'POST') return jsonResponse(request, allowedOrigins, { error: 'Method not allowed' }, 405)

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return jsonResponse(request, allowedOrigins, { error: 'Server configuration is incomplete' }, 500)
  }

  const authorization = request.headers.get('authorization') ?? ''
  if (!authorization.startsWith('Bearer ')) {
    return jsonResponse(request, allowedOrigins, { error: 'Sign in to manage WhatsApp notifications' }, 401)
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: authorization } },
  })
  const { data: authData, error: authError } = await userClient.auth.getUser()
  if (authError || !authData.user) {
    return jsonResponse(request, allowedOrigins, { error: 'Your session is invalid or has expired' }, 401)
  }

  const body = await readJsonBody(request)
  if (!body) return jsonResponse(request, allowedOrigins, { error: 'A valid JSON body is required' }, 400)

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const userId = authData.user.id

  if (body.action === 'disconnect') {
    const now = new Date().toISOString()
    const { error: preferenceError } = await admin.from('notification_preferences').upsert({
      user_id: userId,
      whatsapp_enabled: false,
      whatsapp_phone: null,
      whatsapp_verified_at: null,
      whatsapp_opted_in_at: null,
      whatsapp_opted_out_at: now,
    }, { onConflict: 'user_id' })
    if (preferenceError) {
      return jsonResponse(request, allowedOrigins, { error: 'Could not disconnect WhatsApp notifications' }, 500)
    }

    await admin.from('whatsapp_link_codes').update({ consumed_at: now }).eq('user_id', userId).is('consumed_at', null)
    await admin.from('whatsapp_notification_outbox')
      .update({ status: 'cancelled', last_error: 'user_disconnected', updated_at: now })
      .eq('user_id', userId)
      .in('status', ['queued', 'processing'])

    return jsonResponse(request, allowedOrigins, { ok: true, connected: false })
  }

  if (body.action !== 'link') {
    return jsonResponse(request, allowedOrigins, { error: 'Unsupported action' }, 400)
  }

  const missingConfiguration = getMissingWhatsAppConfiguration({
    WHATSAPP_ACCESS_TOKEN: Deno.env.get('WHATSAPP_ACCESS_TOKEN'),
    WHATSAPP_PHONE_NUMBER_ID: Deno.env.get('WHATSAPP_PHONE_NUMBER_ID'),
    WHATSAPP_APP_SECRET: Deno.env.get('WHATSAPP_APP_SECRET'),
    WHATSAPP_VERIFY_TOKEN: Deno.env.get('WHATSAPP_VERIFY_TOKEN'),
    WHATSAPP_BUSINESS_DISPLAY_NUMBER: Deno.env.get('WHATSAPP_BUSINESS_DISPLAY_NUMBER'),
    WHATSAPP_LINK_CODE_PEPPER: Deno.env.get('WHATSAPP_LINK_CODE_PEPPER'),
    WHATSAPP_TEMPLATE_NAME: Deno.env.get('WHATSAPP_TEMPLATE_NAME'),
    WHATSAPP_TEMPLATE_LANGUAGE: Deno.env.get('WHATSAPP_TEMPLATE_LANGUAGE'),
    WHATSAPP_API_VERSION: Deno.env.get('WHATSAPP_API_VERSION'),
  })
  if (missingConfiguration.length > 0) {
    return jsonResponse(request, allowedOrigins, {
      error: 'WhatsApp is not fully configured. Phone linking is disabled until the business sender, webhook and approved template settings are complete.',
      configurationMissing: missingConfiguration,
      connected: false,
    }, 503)
  }
  if (body.consent !== true) {
    return jsonResponse(request, allowedOrigins, { error: 'Explicit WhatsApp consent is required' }, 400)
  }

  const phone = normalizeWhatsAppPhone(body.phone)
  if (!phone) {
    return jsonResponse(request, allowedOrigins, { error: 'Enter a valid international phone number, for example +919876543210' }, 400)
  }

  const pepper = Deno.env.get('WHATSAPP_LINK_CODE_PEPPER')
  const missingConfiguration = getWhatsAppLinkConfigurationIssues({
    businessDisplayNumber: Deno.env.get('WHATSAPP_BUSINESS_DISPLAY_NUMBER'),
    phoneNumberId: Deno.env.get('WHATSAPP_PHONE_NUMBER_ID'),
    accessToken: Deno.env.get('WHATSAPP_ACCESS_TOKEN'),
    appSecret: Deno.env.get('WHATSAPP_APP_SECRET'),
    verifyToken: Deno.env.get('WHATSAPP_VERIFY_TOKEN'),
    linkCodePepper: pepper,
    apiVersion: Deno.env.get('WHATSAPP_API_VERSION'),
  })
  if (missingConfiguration.length > 0) {
    return jsonResponse(request, allowedOrigins, {
      ok: false,
      setupRequired: true,
      missingConfiguration,
      error: `WhatsApp setup is incomplete. No linking code was created. Missing: ${missingConfiguration.join(', ')}.`,
    }, 503)
  }

  const { data: current, error: currentError } = await admin.from('notification_preferences')
    .select('whatsapp_enabled,whatsapp_phone,whatsapp_verified_at,whatsapp_opted_out_at')
    .eq('user_id', userId)
    .maybeSingle()
  if (currentError) return jsonResponse(request, allowedOrigins, { error: 'Could not read notification preferences' }, 500)

  if (
    current?.whatsapp_enabled === true &&
    current.whatsapp_phone === phone &&
    current.whatsapp_verified_at &&
    !current.whatsapp_opted_out_at
  ) {
    return jsonResponse(request, allowedOrigins, {
      ok: true,
      connected: true,
      alreadyLinked: true,
      businessNumber: Deno.env.get('WHATSAPP_BUSINESS_DISPLAY_NUMBER') ?? null,
    })
  }

  const { data: recentCode, error: recentError } = await admin.from('whatsapp_link_codes')
    .select('created_at')
    .eq('user_id', userId)
    .is('consumed_at', null)
    .gt('expires_at', new Date().toISOString())
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (recentError) return jsonResponse(request, allowedOrigins, { error: 'Could not check phone-link rate limits' }, 500)
  if (recentCode && Date.now() - new Date(recentCode.created_at).getTime() < 30_000) {
    return jsonResponse(request, allowedOrigins, { error: 'Wait 30 seconds before requesting another linking code' }, 429)
  }

  const now = new Date()
  const nowIso = now.toISOString()
  const expiresAt = new Date(now.getTime() + 10 * 60_000).toISOString()
  const random = new Uint32Array(1)
  crypto.getRandomValues(random)
  const code = String(random[0] % 100_000_000).padStart(8, '0')
  const codeHash = await hmacSha256Hex(pepper, code)

  const { error: preferenceError } = await admin.from('notification_preferences').upsert({
    user_id: userId,
    whatsapp_enabled: true,
    whatsapp_phone: phone,
    whatsapp_verified_at: null,
    whatsapp_opted_in_at: nowIso,
    whatsapp_opted_out_at: null,
  }, { onConflict: 'user_id' })
  if (preferenceError) {
    return jsonResponse(request, allowedOrigins, { error: 'Could not save WhatsApp consent' }, 500)
  }

  await admin.from('whatsapp_link_codes')
    .update({ consumed_at: nowIso })
    .eq('user_id', userId)
    .is('consumed_at', null)

  const { error: codeError } = await admin.from('whatsapp_link_codes').insert({
    user_id: userId,
    phone_e164: phone,
    code_hash: codeHash,
    attempts: 0,
    expires_at: expiresAt,
  })
  if (codeError) {
    return jsonResponse(request, allowedOrigins, { error: 'Could not create a phone-linking code' }, 500)
  }

  return jsonResponse(request, allowedOrigins, {
    ok: true,
    connected: false,
    pendingVerification: true,
    code,
    expiresAt,
    businessNumber: Deno.env.get('WHATSAPP_BUSINESS_DISPLAY_NUMBER') ?? null,
  })
})
