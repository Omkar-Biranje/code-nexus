import type { SupabaseClient } from '@supabase/supabase-js'
import { getSupabaseClient } from './supabase'
import type { HackathonRecord } from '../types/hackathon'

const db = () => getSupabaseClient() as unknown as SupabaseClient | null

export interface OrganizerProfile {
  id: string
  display_name: string
  organizer_type: string
  website_url: string | null
  description: string | null
  verification_status: 'pending' | 'verified' | 'rejected' | 'suspended'
  verification_evidence_url: string | null
  verification_review_note: string | null
  reviewed_at: string | null
  created_at: string
}

export interface OrganizerMembership {
  organizer_profile_id: string
  member_role: 'owner' | 'admin' | 'editor'
  member_status: string
  organizer_profiles: OrganizerProfile
}

export interface EventRegistration {
  id: string
  hackathon_id: string
  participant_user_id: string
  status: 'registered' | 'waitlisted' | 'accepted' | 'rejected' | 'cancelled' | 'withdrawn'
  team_name: string | null
  participant_note: string | null
  registered_at: string
  participant?: { display_name: string; college: string | null; branch: string | null }
  event?: HackathonRecord
}

interface ParticipantProfileRow {
  participant_user_id: string
  display_name: string | null
  college: string | null
  branch: string | null
}

export interface HostedEventDraft {
  title: string
  description: string
  mode: 'online' | 'in_person' | 'hybrid'
  location: string | null
  country: string
  registrationStart: string
  registrationDeadline: string
  eventStart: string
  eventEnd: string
  capacity: number | null
  waitlistEnabled: boolean
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'The request could not be completed.'
}

export function slugifyEventTitle(title: string): string {
  const base = title.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 56)
  return base || 'code-nexus-event'
}

export function buildHostedEventPayload(
  draft: HostedEventDraft,
  organizer: OrganizerProfile,
  userId: string,
  origin: string,
  slugSuffix: string,
) {
  const slug = `${slugifyEventTitle(draft.title)}-${slugSuffix.slice(0, 8)}`
  const eventUrl = `${origin.replace(/\/$/, '')}/hackathons/${slug}`
  return {
    title: draft.title.trim(),
    slug,
    description: draft.description.trim(),
    organizer_name: organizer.display_name,
    event_origin: 'hosted',
    organizer_profile_id: organizer.id,
    created_by: userId,
    official_url: eventUrl,
    official_event_url: eventUrl,
    registration_url: eventUrl,
    registration_url_verified_at: new Date().toISOString(),
    registration_host_type: 'code_nexus',
    registration_host_name: 'Code Nexus',
    mode: draft.mode,
    location: draft.mode === 'online' ? 'Online' : draft.location?.trim() || null,
    country: draft.country.trim() || 'Global',
    registration_start_at: draft.registrationStart || new Date().toISOString(),
    registration_deadline: new Date(draft.registrationDeadline).toISOString(),
    event_start_at: new Date(draft.eventStart).toISOString(),
    event_end_at: new Date(draft.eventEnd).toISOString(),
    registration_capacity: draft.capacity,
    registration_waitlist_enabled: draft.waitlistEnabled,
    publication_status: 'draft',
    verification_status: 'unverified',
    is_cancelled: false,
  }
}

export async function getOrganizerMemberships(): Promise<OrganizerMembership[]> {
  const client = db()
  if (!client) throw new Error('Supabase is not configured.')
  const { data: auth } = await client.auth.getUser()
  if (!auth.user) throw new Error('Sign in to open the organiser portal.')
  const { data, error } = await client.from('organizer_members')
    .select('organizer_profile_id,member_role,member_status,organizer_profiles(id,display_name,organizer_type,website_url,description,verification_status,verification_evidence_url,verification_review_note,reviewed_at,created_at)')
    .eq('user_id', auth.user.id).eq('member_status', 'active')
  if (error) throw error
  return (data ?? []) as unknown as OrganizerMembership[]
}

export async function requestOrganizerProfile(input: {
  displayName: string; type: string; website?: string; description?: string; evidenceUrl: string
}): Promise<string> {
  const client = db()
  if (!client) throw new Error('Supabase is not configured.')
  const { data, error } = await client.rpc('submit_organizer_application', {
    p_display_name: input.displayName.trim(),
    p_organizer_type: input.type,
    p_website_url: input.website?.trim() || null,
    p_description: input.description?.trim() || null,
    p_verification_evidence_url: input.evidenceUrl.trim(),
  })
  if (error) throw error
  return String(data)
}

export async function createHostedEvent(
  draft: HostedEventDraft,
  organizer: OrganizerProfile,
): Promise<string> {
  const client = db()
  if (!client) throw new Error('Supabase is not configured.')
  const { data: auth } = await client.auth.getUser()
  if (!auth.user) throw new Error('Sign in to create an event.')
  const payload = buildHostedEventPayload(
    draft, organizer, auth.user.id, window.location.origin, crypto.randomUUID(),
  )
  const { data, error } = await client.from('hackathons').insert(payload).select('id').single()
  if (error) throw error
  return String(data.id)
}

export async function getOrganizerEvents(organizerId: string): Promise<Array<Record<string, unknown>>> {
  const client = db()
  if (!client) throw new Error('Supabase is not configured.')
  const { data, error } = await client.from('hackathons').select('*')
    .eq('event_origin', 'hosted').eq('organizer_profile_id', organizerId)
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as Array<Record<string, unknown>>
}

export async function getEventRegistrations(hackathonId: string): Promise<EventRegistration[]> {
  const client = db()
  if (!client) throw new Error('Supabase is not configured.')
  const { data, error } = await client.from('event_registrations').select('*')
    .eq('hackathon_id', hackathonId).order('registered_at', { ascending: true })
  if (error) throw error
  const registrations = (data ?? []) as unknown as EventRegistration[]
  const ids = [...new Set(registrations.map((row) => row.participant_user_id))]
  if (ids.length === 0) return registrations
  const { data: profiles, error: profileError } = await client.rpc(
    'get_event_participant_profiles',
    { p_hackathon_id: hackathonId },
  )
  if (profileError) throw profileError
  const profileRows = (profiles ?? []) as ParticipantProfileRow[]
  const byUser = new Map<string, ParticipantProfileRow>(profileRows.map((profile): [string, ParticipantProfileRow] => [profile.participant_user_id, profile]))
  return registrations.map((row) => {
    const profile = byUser.get(row.participant_user_id)
    return {
      ...row,
      participant: profile ? {
        display_name: profile.display_name ?? 'Student',
        college: profile.college,
        branch: profile.branch,
      } : { display_name: 'Student', college: null, branch: null },
    }
  })
}


export async function hasActiveRegistration(userId: string, hackathonId: string): Promise<boolean> {
  const client = db()
  if (!client) throw new Error('Supabase is not configured.')
  const { data, error } = await client.from('event_registrations').select('id')
    .eq('participant_user_id', userId).eq('hackathon_id', hackathonId)
    .in('status', ['registered','waitlisted','accepted']).maybeSingle()
  if (error) throw error
  return Boolean(data)
}

export async function registerForHostedEvent(input: {
  hackathonId: string; teamName?: string; note?: string; shareProfile: boolean
}): Promise<{ registration_id: string; status: 'registered' | 'waitlisted' }> {
  const client = db()
  if (!client) throw new Error('Supabase is not configured.')
  const { data, error } = await client.rpc('register_for_hosted_event', {
    p_hackathon_id: input.hackathonId,
    p_team_name: input.teamName?.trim() || null,
    p_participant_note: input.note?.trim() || null,
    p_share_profile_consent: input.shareProfile,
  })
  if (error) throw error
  return data as { registration_id: string; status: 'registered' | 'waitlisted' }
}

export async function getMyRegistrations(userId: string): Promise<EventRegistration[]> {
  const client = db()
  if (!client) throw new Error('Supabase is not configured.')
  const { data, error } = await client.from('event_registrations').select('*')
    .eq('participant_user_id', userId).order('registered_at', { ascending: false })
  if (error) throw error
  const registrations = (data ?? []) as unknown as EventRegistration[]
  const eventIds = [...new Set(registrations.map((row) => row.hackathon_id))]
  if (eventIds.length === 0) return registrations
  const { data: events, error: eventError } = await client.from('hackathons')
    .select('id,title,slug,mode,location,country,registration_deadline,event_start_at,event_end_at,event_origin')
    .in('id', eventIds)
  if (eventError) throw eventError
  const byId = new Map((events ?? []).map((event) => [event.id, event as unknown as HackathonRecord]))
  return registrations.map((row) => ({ ...row, event: byId.get(row.hackathon_id) }))
}

export async function withdrawRegistration(registrationId: string): Promise<void> {
  const client = db()
  if (!client) throw new Error('Supabase is not configured.')
  const { error } = await client.rpc('withdraw_hosted_event_registration', { p_registration_id: registrationId })
  if (error) throw error
}

export async function updateRegistrationStatus(
  registrationId: string,
  status: 'accepted' | 'rejected' | 'cancelled',
): Promise<void> {
  const client = db()
  if (!client) throw new Error('Supabase is not configured.')
  const { error } = await client.rpc('update_hosted_event_registration_status', {
    p_registration_id: registrationId, p_status: status,
  })
  if (error) throw error
}

export async function publishEventAnnouncement(
  hackathonId: string, title: string, body: string,
): Promise<void> {
  const client = db()
  if (!client) throw new Error('Supabase is not configured.')
  const { error } = await client.rpc('publish_event_announcement', {
    p_hackathon_id: hackathonId, p_title: title.trim(), p_body: body.trim(),
  })
  if (error) throw error
}

export async function getEventAnnouncements(hackathonId: string): Promise<Array<Record<string, unknown>>> {
  const client = db()
  if (!client) throw new Error('Supabase is not configured.')
  const { data, error } = await client.from('event_announcements').select('*')
    .eq('hackathon_id', hackathonId).order('published_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as Array<Record<string, unknown>>
}

export function getErrorText(error: unknown): string {
  return errorMessage(error)
}
