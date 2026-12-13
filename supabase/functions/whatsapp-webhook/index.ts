import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.119.2'
import {
  constantTimeEqual,
  hmacSha256Hex,
  normalizeWhatsAppSender,
} from '../_shared/whatsapp.ts'

type JsonRecord = Record<string, unknown>
type WhatsAppMessage = {
  id?: string
  from?: string
  type?: string
  text?: { body?: string }
  button?: { text?: string; payload?: string }
  interactive?: {
    button_reply?: { title?: string; id?: string }
    list_reply?: { title?: string; id?: string }
  }
}
type WhatsAppStatus = {
  id?: string
  status?: string
  timestamp?: string
  recipient_id?: string
  errors?: Array<{ code?: number; title?: string; message?: string }>
}

Deno.serve(async (request: Request) => {
  if (request.method === 'GET') return verifyWebhook(request)
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 })

  const appSecret = Deno.env.get('WHATSAPP_APP_SECRET')
  const signature = request.headers.get('x-hub-signature-256') ?? ''
  if (!appSecret || appSecret.length < 16 || !signature.startsWith('sha256=')) {
    return new Response('Unauthorized', { status: 401 })
  }

  const rawBody = await request.text()
  if (new TextEncoder().encode(rawBody).byteLength > 1_000_000) {
    return new Response('Payload too large', { status: 413 })
  }
  const expected = `sha256=${await hmacSha256Hex(appSecret, rawBody)}`
  if (!constantTimeEqual(signature.toLowerCase(), expected.toLowerCase())) {
    return new Response('Invalid signature', { status: 401 })
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!supabaseUrl || !serviceRoleKey) return new Response('Server configuration is incomplete', { status: 500 })

  let payload: JsonRecord
  try {
    const parsed: unknown = JSON.parse(rawBody)
    if (!isRecord(parsed)) return new Response('Invalid payload', { status: 400 })
    payload = parsed
  } catch {
    return new Response('Invalid payload', { status: 400 })
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  try {
    const entries = Array.isArray(payload.entry) ? payload.entry : []
    for (const entry of entries) {
      if (!isRecord(entry) || !Array.isArray(entry.changes)) continue
      for (const change of entry.changes) {
        if (!isRecord(change) || !isRecord(change.value)) continue
        const value = change.value
        if (Array.isArray(value.messages)) {
          for (const rawMessage of value.messages) {
            if (!isRecord(rawMessage)) continue
            await handleIncomingMessage(admin, rawMessage as WhatsAppMessage)
          }
        }
        if (Array.isArray(value.statuses)) {
          for (const rawStatus of value.statuses) {
            if (!isRecord(rawStatus)) continue
            await handleDeliveryStatus(admin, rawStatus as WhatsAppStatus)
          }
        }
      }
    }
    return new Response('EVENT_RECEIVED', { status: 200 })
  } catch {
    // A non-2xx response asks Meta to retry the webhook delivery.
    return new Response('Webhook processing failed', { status: 500 })
  }
})

function verifyWebhook(request: Request): Response {
  const url = new URL(request.url)
  const mode = url.searchParams.get('hub.mode')
  const token = url.searchParams.get('hub.verify_token') ?? ''
  const challenge = url.searchParams.get('hub.challenge') ?? ''
  const expected = Deno.env.get('WHATSAPP_VERIFY_TOKEN') ?? ''
  if (mode !== 'subscribe' || !expected || !challenge || !constantTimeEqual(token, expected)) {
    return new Response('Forbidden', { status: 403 })
  }
  return new Response(challenge, { status: 200, headers: { 'Content-Type': 'text/plain' } })
}

async function handleIncomingMessage(admin: SupabaseClient, message: WhatsAppMessage): Promise<void> {
  const messageId = message.id
  const sender = normalizeWhatsAppSender(message.from)
  if (!messageId || !sender) return

  const receipt = await admin.from('whatsapp_webhook_receipts').insert({
    event_key: `message:${messageId}`,
  })
  if (receipt.error?.code === '23505') return
  if (receipt.error) throw new Error('webhook_receipt_write_failed')

  try {
    const text = readMessageText(message).trim()
    if (!text) return
    const command = text.replace(/\s+/g, ' ').toUpperCase()

    if (command === 'STOP' || command === 'UNSUBSCRIBE' || command === 'CANCEL') {
      await stopWhatsAppNotifications(admin, sender)
      await sendTextReply(sender, 'WhatsApp notifications are now turned off for Code Nexus. Your in-app notifications remain available. To reconnect, sign in to Code Nexus and enable WhatsApp again.')
      return
    }

    if (command === 'START') {
      await sendTextReply(sender, 'To enable Code Nexus WhatsApp notifications, sign in to your Code Nexus profile, explicitly opt in, and link your number again. This keeps your consent under your control.')
      return
    }

    const linkMatch = /^LINK\s+(\d{8})$/i.exec(text)
    if (linkMatch) {
      await verifyLinkCode(admin, sender, linkMatch[1])
      return
    }

    const preferences = await getLinkedPreferences(admin, sender)
    if (!preferences || !preferences.whatsapp_enabled || !preferences.whatsapp_verified_at || !preferences.whatsapp_opted_in_at || preferences.whatsapp_opted_out_at) {
      await sendTextReply(sender, 'This number is not connected to Code Nexus notifications. Sign in to Code Nexus, open your profile, choose WhatsApp notifications, and complete the phone-linking step.')
      return
    }

    const userId = preferences.user_id
    const searchMatch = /^SEARCH\s+(.+)$/i.exec(text.trim())
    if (searchMatch) {
      const keyword = searchMatch[1].trim()
      await sendTextReply(sender, keyword.length < 2
        ? 'Please enter at least two characters. Example: SEARCH artificial intelligence'
        : await getHackathonListSummary(admin, keyword))
      return
    }

    switch (command) {
      case 'HELP':
      case 'HI':
      case 'HELLO':
        await sendTextReply(sender, 'Code Nexus WhatsApp Assistant\n\nHACKATHONS — upcoming events\nSEARCH <keyword> — find events by title\nMY EVENTS — your registrations\nMY TEAM — your active teams\nTASKS — your open team tasks\nDEADLINES — saved event deadlines\nHELP — show commands\nSTOP — turn off WhatsApp notifications.')
        return
      case 'HACKATHONS':
      case 'UPCOMING':
        await sendTextReply(sender, await getHackathonListSummary(admin))
        return
      case 'MY EVENTS':
      case 'EVENTS':
        await sendTextReply(sender, await getMyEventsSummary(admin, userId))
        return
      case 'MY TEAM':
      case 'TEAMS':
        await sendTextReply(sender, await getTeamsSummary(admin, userId))
        return
      case 'TASKS':
        await sendTextReply(sender, await getOpenTasksSummary(admin, userId))
        return
      case 'DEADLINES':
        await sendTextReply(sender, await getDeadlinesSummary(admin, userId))
        return
      case 'SEARCH':
        await sendTextReply(sender, 'Use SEARCH followed by a topic. Example: SEARCH artificial intelligence')
        return
      default:
        await sendTextReply(sender, 'I did not recognise that command. Send HELP to see Code Nexus commands, or STOP to turn off WhatsApp notifications.')
    }
  } catch (error) {
    await admin.from('whatsapp_webhook_receipts')
      .delete()
      .eq('event_key', `message:${messageId}`)
    throw error
  }
}

async function stopWhatsAppNotifications(admin: SupabaseClient, phone: string): Promise<void> {
  const now = new Date().toISOString()
  const { data, error } = await admin.from('notification_preferences')
    .update({
      whatsapp_enabled: false,
      whatsapp_phone: null,
      whatsapp_opted_in_at: null,
      whatsapp_opted_out_at: now,
      whatsapp_verified_at: null,
    })
    .eq('whatsapp_phone', phone)
    .eq('whatsapp_enabled', true)
    .select('user_id')
  if (error) throw new Error('whatsapp_opt_out_failed')

  const userIds = (data ?? []).map((row) => row.user_id).filter((id): id is string => typeof id === 'string')
  if (!userIds.length) return

  await admin.from('whatsapp_link_codes')
    .update({ consumed_at: now })
    .in('user_id', userIds)
    .is('consumed_at', null)
  await admin.from('whatsapp_notification_outbox')
    .update({ status: 'cancelled', last_error: 'user_opted_out', updated_at: now })
    .in('user_id', userIds)
    .in('status', ['queued', 'processing'])
}

async function verifyLinkCode(admin: SupabaseClient, phone: string, code: string): Promise<void> {
  const pepper = Deno.env.get('WHATSAPP_LINK_CODE_PEPPER')
  if (!pepper || pepper.length < 32) {
    await sendTextReply(phone, 'Phone verification is temporarily unavailable. Please try again later.')
    return
  }

  const codeHash = await hmacSha256Hex(pepper, code)
  const now = new Date().toISOString()
  const { data: linkCode, error } = await admin.from('whatsapp_link_codes')
    .select('id,user_id,phone_e164,attempts,expires_at')
    .eq('code_hash', codeHash)
    .eq('phone_e164', phone)
    .is('consumed_at', null)
    .gt('expires_at', now)
    .maybeSingle()

  if (error) throw new Error('link_code_lookup_failed')
  if (!linkCode || linkCode.attempts >= 5) {
    const { data: activeCode } = await admin.from('whatsapp_link_codes')
      .select('id,attempts')
      .eq('phone_e164', phone)
      .is('consumed_at', null)
      .gt('expires_at', now)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (activeCode && activeCode.attempts < 5) {
      await admin.from('whatsapp_link_codes')
        .update({ attempts: activeCode.attempts + 1 })
        .eq('id', activeCode.id)
    }
    await sendTextReply(phone, 'That linking code is invalid or expired. Request a fresh code from your Code Nexus profile.')
    return
  }

  const { data: updatedPreference, error: updateError } = await admin.from('notification_preferences')
    .update({ whatsapp_verified_at: now })
    .eq('user_id', linkCode.user_id)
    .eq('whatsapp_phone', phone)
    .eq('whatsapp_enabled', true)
    .not('whatsapp_opted_in_at', 'is', null)
    .is('whatsapp_opted_out_at', null)
    .select('user_id')
    .maybeSingle()

  if (updateError || !updatedPreference) {
    await sendTextReply(phone, 'This link request is no longer active. Sign in to Code Nexus and request a new linking code.')
    return
  }

  await admin.from('whatsapp_link_codes')
    .update({ consumed_at: now, attempts: linkCode.attempts + 1 })
    .eq('id', linkCode.id)
  await sendTextReply(phone, 'Your Code Nexus number is verified. You can now receive the notifications you opted into. Send HELP for bot commands or STOP to unsubscribe.')
}

async function getLinkedPreferences(admin: SupabaseClient, phone: string) {
  const { data, error } = await admin.from('notification_preferences')
    .select('user_id,whatsapp_enabled,whatsapp_verified_at,whatsapp_opted_in_at,whatsapp_opted_out_at')
    .eq('whatsapp_phone', phone)
    .eq('whatsapp_enabled', true)
    .maybeSingle()
  if (error) throw new Error('whatsapp_preferences_lookup_failed')
  return data
}

async function getOpenTasksSummary(admin: SupabaseClient, userId: string): Promise<string> {
  const { data: memberships, error: membershipError } = await admin.from('team_members')
    .select('team_id')
    .eq('user_id', userId)
    .eq('status', 'active')
    .limit(30)
  if (membershipError) throw new Error('team_membership_lookup_failed')
  const teamIds = (memberships ?? []).map((row) => row.team_id)
  if (!teamIds.length) return 'You are not in an active team yet. Find teammates in Code Nexus to get started.'

  const { data: tasks, error } = await admin.from('project_tasks')
    .select('title,status,due_at')
    .in('team_id', teamIds)
    .neq('status', 'done')
    .order('due_at', { ascending: true, nullsFirst: false })
    .limit(6)
  if (error) throw new Error('task_summary_lookup_failed')
  if (!tasks?.length) return 'No open team tasks right now. You are all caught up.'
  return ['Your next open Code Nexus tasks:', ...tasks.map((task, index) => {
    const due = task.due_at ? ` · due ${new Date(task.due_at).toLocaleDateString('en-IN')}` : ''
    return `${index + 1}. ${task.title} (${task.status.replace('_', ' ')})${due}`
  })].join('\n')
}

async function getTeamsSummary(admin: SupabaseClient, userId: string): Promise<string> {
  const { data: memberships, error } = await admin.from('team_members')
    .select('team_id,member_role')
    .eq('user_id', userId)
    .eq('status', 'active')
    .limit(20)
  if (error) throw new Error('team_membership_lookup_failed')
  const teamIds = (memberships ?? []).map((row) => row.team_id)
  if (!teamIds.length) return 'You have no active Code Nexus teams yet.'
  const { data: teams, error: teamError } = await admin.from('team_projects')
    .select('name,status')
    .in('id', teamIds)
  if (teamError) throw new Error('team_lookup_failed')
  return teams?.length
    ? ['Your active Code Nexus teams:', ...teams.map((team) => `• ${team.name} — ${team.status}`)].join('\n')
    : 'You have no active Code Nexus teams yet.'
}

async function getDeadlinesSummary(admin: SupabaseClient, userId: string): Promise<string> {
  const { data: saved, error: savedError } = await admin.from('saved_hackathons')
    .select('hackathon_id')
    .eq('user_id', userId)
    .limit(100)
  if (savedError) throw new Error('saved_hackathon_lookup_failed')
  const ids = (saved ?? []).map((row) => row.hackathon_id)
  if (!ids.length) return 'You have no saved hackathons yet. Explore and save events in Code Nexus to track their deadlines.'

  const now = new Date().toISOString()
  const { data: events, error } = await admin.from('hackathons')
    .select('title,registration_deadline,official_url,registration_url')
    .in('id', ids)
    .not('registration_deadline', 'is', null)
    .gt('registration_deadline', now)
    .order('registration_deadline', { ascending: true })
    .limit(6)
  if (error) throw new Error('hackathon_deadline_lookup_failed')
  if (!events?.length) return 'None of your saved hackathons have an upcoming registration deadline recorded.'
  return ['Your saved hackathon deadlines:', ...events.map((event, index) => {
    const date = new Date(event.registration_deadline!).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
    return `${index + 1}. ${event.title} — ${date}`
  })].join('\n')
}

async function getHackathonListSummary(admin: SupabaseClient, keyword?: string): Promise<string> {
  let query = admin.from('hackathons')
    .select('title,registration_deadline,event_start_at,event_end_at,registration_url,official_url,mode,is_cancelled')
    .eq('publication_status', 'published')

  if (keyword) {
    const escaped = keyword.trim().replace(/[\\%_]/g, '\\$&')
    query = query.ilike('title', '%' + escaped + '%')
  }

  const { data, error } = await query
    .order('registration_deadline', { ascending: true, nullsFirst: false })
    .limit(40)
  if (error) throw new Error('hackathon_search_failed')

  const now = Date.now()
  const events = (data ?? []).filter((event) => {
    const closingDate = event.event_end_at ?? event.registration_deadline ?? event.event_start_at
    return event.is_cancelled !== true && (!closingDate || new Date(closingDate).getTime() >= now)
  }).slice(0, 4)

  if (!events.length) {
    return keyword
      ? 'No upcoming published hackathons matched "' + keyword + '". Try another keyword or send HACKATHONS.'
      : 'There are no upcoming published hackathons in Code Nexus right now. Check again soon.'
  }

  const heading = keyword ? 'Hackathons matching "' + keyword + '":' : 'Upcoming Code Nexus hackathons:'
  const lines = events.map((event, index) => {
    const dateValue = event.registration_deadline ?? event.event_start_at
    const date = dateValue
      ? new Date(dateValue).toLocaleString('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' })
      : 'Date not listed'
    const mode = event.mode ? ' · ' + event.mode.replace('_', ' ') : ''
    const link = event.registration_url ?? event.official_url
    const safeLink = typeof link === 'string' && link.length <= 180 && /^https?:\/\//i.test(link) ? link : null
    return (index + 1) + '. ' + event.title.slice(0, 100) +
      '\n   Deadline/start: ' + date + mode + (safeLink ? '\n   ' + safeLink : '')
  })
  return [heading, ...lines, 'Open Code Nexus for full event details and registration.'].join('\n')
}

async function getMyEventsSummary(admin: SupabaseClient, userId: string): Promise<string> {
  const { data: registrations, error } = await admin.from('event_registrations')
    .select('hackathon_id,status,registered_at')
    .eq('participant_user_id', userId)
    .order('registered_at', { ascending: false })
    .limit(8)
  if (error) throw new Error('my_event_registrations_lookup_failed')
  if (!registrations?.length) {
    return 'You have no Code Nexus event registrations yet. Browse HACKATHONS and register on the event page.'
  }

  const eventIds = [...new Set(registrations.map((registration) => registration.hackathon_id))]
  const { data: events, error: eventError } = await admin.from('hackathons')
    .select('id,title')
    .in('id', eventIds)
  if (eventError) throw new Error('my_registered_events_lookup_failed')

  const eventsById = new Map((events ?? []).map((event) => [event.id, event]))
  const lines = registrations.map((registration, index) => {
    const event = eventsById.get(registration.hackathon_id)
    return (index + 1) + '. ' + (event?.title ?? 'Event details unavailable') +
      ' — ' + registration.status.replace('_', ' ')
  })
  return ['Your Code Nexus registrations:', ...lines, 'Open Code Nexus → My Registrations for full details.'].join('\n')
}

async function handleDeliveryStatus(admin: SupabaseClient, status: WhatsAppStatus): Promise<void> {')
    query = query.ilike('title', \`%\${escaped}%\`)
  }

  const { data, error } = await query
    .order('registration_deadline', { ascending: true, nullsFirst: false })
    .limit(40)
  if (error) throw new Error('hackathon_search_failed')

  const now = Date.now()
  const events = (data ?? []).filter((event) => {
    const closingDate = event.event_end_at ?? event.registration_deadline ?? event.event_start_at
    return !closingDate || new Date(closingDate).getTime() >= now
  }).slice(0, 4)

  if (!events.length) {
    return keyword
      ? \`No upcoming published hackathons matched "\${keyword}". Try another keyword or send HACKATHONS.\`
      : 'There are no upcoming published hackathons in Code Nexus right now. Check again soon.'
  }

  const heading = keyword ? \`Hackathons matching "\${keyword}":\` : 'Upcoming Code Nexus hackathons:'
  const lines = events.map((event, index) => {
    const dateValue = event.registration_deadline ?? event.event_start_at
    const date = dateValue
      ? new Date(dateValue).toLocaleString('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' })
      : 'Date not listed'
    const mode = event.mode ? \` · \${event.mode.replace('_', ' ')}\` : ''
    const link = event.registration_url ?? event.official_url
    const safeLink = typeof link === 'string' && link.length <= 180 && /^https?:\/\//i.test(link) ? link : null
    return \`\${index + 1}. \${event.title.slice(0, 100)}\n   Deadline/start: \${date}\${mode}\${safeLink ? \`\n   \${safeLink}\` : ''}\`
  })
  return [heading, ...lines, 'Open Code Nexus for full event details and registration.'].join('\n')
}

async function getMyEventsSummary(admin: SupabaseClient, userId: string): Promise<string> {
  const { data: registrations, error } = await admin.from('event_registrations')
    .select('hackathon_id,status,registered_at')
    .eq('participant_user_id', userId)
    .order('registered_at', { ascending: false })
    .limit(8)
  if (error) throw new Error('my_event_registrations_lookup_failed')
  if (!registrations?.length) {
    return 'You have no Code Nexus event registrations yet. Browse HACKATHONS and register on the event page.'
  }

  const eventIds = [...new Set(registrations.map((registration) => registration.hackathon_id))]
  const { data: events, error: eventError } = await admin.from('hackathons')
    .select('id,title')
    .in('id', eventIds)
  if (eventError) throw new Error('my_registered_events_lookup_failed')

  const eventsById = new Map((events ?? []).map((event) => [event.id, event]))
  const lines = registrations.map((registration, index) => {
    const event = eventsById.get(registration.hackathon_id)
    return \`\${index + 1}. \${event?.title ?? 'Event details unavailable'} — \${registration.status.replace('_', ' ')}\`
  })
  return ['Your Code Nexus registrations:', ...lines, 'Open Code Nexus → My Registrations for full details.'].join('\n')
}

async function handleDeliveryStatus(admin: SupabaseClient, status: WhatsAppStatus): Promise<void> {
  if (!status.id || !status.status) return
  const eventKey = `status:${status.id}:${status.status}:${status.timestamp ?? ''}`
  const receipt = await admin.from('whatsapp_webhook_receipts').insert({ event_key: eventKey })
  if (receipt.error?.code === '23505') return
  if (receipt.error) throw new Error('webhook_receipt_write_failed')

  const now = new Date().toISOString()
  const patch: Record<string, unknown> = { updated_at: now }
  switch (status.status) {
    case 'sent':
      patch.status = 'sent'
      patch.sent_at = now
      break
    case 'delivered':
      patch.status = 'delivered'
      patch.delivered_at = now
      break
    case 'read':
      patch.status = 'read'
      patch.read_at = now
      break
    case 'failed':
      patch.status = 'failed'
      patch.failed_at = now
      patch.last_error = (status.errors ?? []).map((item) => item.title ?? item.message ?? String(item.code ?? 'provider_error')).join('; ').slice(0, 500)
      break
    default:
      return
  }
  const { error: updateError } = await admin.from('whatsapp_notification_outbox')
    .update(patch)
    .eq('provider_message_id', status.id)
  if (updateError) {
    await admin.from('whatsapp_webhook_receipts').delete().eq('event_key', eventKey)
    throw new Error('delivery_status_update_failed')
  }
}

async function sendTextReply(to: string, message: string): Promise<void> {
  const token = Deno.env.get('WHATSAPP_ACCESS_TOKEN')
  const phoneNumberId = Deno.env.get('WHATSAPP_PHONE_NUMBER_ID')
  const version = Deno.env.get('WHATSAPP_API_VERSION') ?? 'v27.0'
  if (!token || !phoneNumberId || !/^v\d+\.\d+$/.test(version)) return

  const url = `https://graph.facebook.com/${version}/${phoneNumberId}/messages`
  const response = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: to.replace(/^\+/, ''),
      type: 'text',
      text: { preview_url: false, body: message.slice(0, 1024) },
    }),
    signal: AbortSignal.timeout(10_000),
  })
  if (!response.ok) {
    // Do not expose provider responses or tokens to webhook callers.
    await response.body?.cancel()
    throw new Error('whatsapp_reply_delivery_failed')
  }
}

function readMessageText(message: WhatsAppMessage): string {
  if (message.type === 'text') return message.text?.body ?? ''
  if (message.type === 'button') return message.button?.payload ?? message.button?.text ?? ''
  if (message.type === 'interactive') {
    return message.interactive?.button_reply?.id
      ?? message.interactive?.button_reply?.title
      ?? message.interactive?.list_reply?.id
      ?? message.interactive?.list_reply?.title
      ?? ''
  }
  return ''
}

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
