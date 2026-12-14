import type { SupabaseClient } from '@supabase/supabase-js'
import { getSupabaseClient } from './supabase'
import type { HackathonRecord } from '../types/hackathon'

const db = () => getSupabaseClient() as unknown as SupabaseClient | null

export type ExternalRegistrationStatus = 'pending_external' | 'registered' | 'withdrawn'

export interface ExternalEventRegistration {
  id: string
  hackathon_id: string
  user_id: string
  status: ExternalRegistrationStatus
  registration_method: 'self_reported' | 'code_nexus_handoff'
  registration_url_snapshot: string
  registered_at: string
  updated_at: string
  event?: Pick<HackathonRecord, 'id' | 'title' | 'slug' | 'registration_deadline' | 'event_start_at' | 'event_end_at' | 'registration_url'>
}

export async function getExternalRegistration(
  userId: string,
  hackathonId: string,
): Promise<ExternalEventRegistration | null> {
  const client = db()
  if (!client) throw new Error('Supabase is not configured.')
  const { data, error } = await client
    .from('external_event_registrations')
    .select('id,hackathon_id,user_id,status,registration_method,registration_url_snapshot,registered_at,updated_at')
    .eq('user_id', userId)
    .eq('hackathon_id', hackathonId)
    .maybeSingle()
  if (error) throw error
  return data as ExternalEventRegistration | null
}

export async function startExternalRegistration(
  userId: string,
  hackathonId: string,
  registrationUrl: string,
): Promise<ExternalEventRegistration> {
  const client = db()
  if (!client) throw new Error('Supabase is not configured.')
  if (!/^https:\/\//i.test(registrationUrl)) {
    throw new Error('A secure organiser registration link is required.')
  }
  const existing = await getExternalRegistration(userId, hackathonId)
  if (existing?.status === 'registered' || existing?.status === 'pending_external') return existing
  const now = new Date().toISOString()
  const { data, error } = await client
    .from('external_event_registrations')
    .upsert({
      hackathon_id: hackathonId,
      user_id: userId,
      status: 'pending_external',
      registration_method: 'code_nexus_handoff',
      registration_url_snapshot: registrationUrl,
      registered_at: now,
      updated_at: now,
    }, { onConflict: 'hackathon_id,user_id' })
    .select('id,hackathon_id,user_id,status,registration_method,registration_url_snapshot,registered_at,updated_at')
    .single()
  if (error) throw error
  return data as ExternalEventRegistration
}

export async function markExternalRegistration(
  userId: string,
  hackathonId: string,
  registrationUrl: string,
): Promise<ExternalEventRegistration> {
  const client = db()
  if (!client) throw new Error('Supabase is not configured.')
  if (!/^https:\/\//i.test(registrationUrl)) {
    throw new Error('A secure organiser registration link is required.')
  }
  const now = new Date().toISOString()
  const { data, error } = await client
    .from('external_event_registrations')
    .upsert({
      hackathon_id: hackathonId,
      user_id: userId,
      status: 'registered',
      registration_method: 'self_reported',
      registration_url_snapshot: registrationUrl,
      registered_at: now,
      updated_at: now,
    }, { onConflict: 'hackathon_id,user_id' })
    .select('id,hackathon_id,user_id,status,registration_method,registration_url_snapshot,registered_at,updated_at')
    .single()
  if (error) throw error
  return data as ExternalEventRegistration
}

export async function updateExternalRegistrationStatus(
  userId: string,
  registrationId: string,
  status: ExternalRegistrationStatus,
): Promise<void> {
  const client = db()
  if (!client) throw new Error('Supabase is not configured.')
  const { error } = await client
    .from('external_event_registrations')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', registrationId)
    .eq('user_id', userId)
    .select('id')
    .single()
  if (error) throw error
}

export async function getMyExternalRegistrations(userId: string): Promise<ExternalEventRegistration[]> {
  const client = db()
  if (!client) throw new Error('Supabase is not configured.')
  const { data, error } = await client
    .from('external_event_registrations')
    .select('id,hackathon_id,user_id,status,registration_method,registration_url_snapshot,registered_at,updated_at,event:hackathons(id,title,slug,registration_deadline,event_start_at,event_end_at,registration_url)')
    .eq('user_id', userId)
    .order('registered_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as unknown as ExternalEventRegistration[]
}
