export type HackathonMode = 'online' | 'in_person' | 'hybrid' | 'unknown'
export type VerificationStatus = 'unverified' | 'pending' | 'verified' | 'rejected'
export type PublicationStatus = 'draft' | 'published' | 'archived'

export interface HackathonRecord {
  id: string
  title: string
  slug: string | null
  description: string | null
  description_source?: 'source_listing' | 'metadata_summary' | 'enriched_page' | null
  organizer_name: string | null
  official_url: string | null
  organizer_website_url: string | null
  official_event_url: string | null
  discovery_source_url: string | null
  registration_url: string | null
  registration_url_verified_at?: string | null
  registration_host_type: 'organizer_domain' | 'official_event_platform' | 'third_party_listing' | 'code_nexus' | 'unknown' | null
  registration_host_name: string | null
  event_origin: 'external' | 'hosted'
  registration_capacity?: number | null
  registration_waitlist_enabled?: boolean
  is_cancelled: boolean | null
  source_name: string | null
  source_url: string | null
  source_record_id: string | null
  mode: HackathonMode | string | null
  location: string | null
  country: string | null
  themes: string[] | null
  skills: string[] | null
  technologies: string[] | null
  difficulty: string | null
  eligibility: string | null
  eligible_branches: string[] | null
  eligible_years: string[] | null
  team_size_min: number | null
  team_size_max: number | null
  prize_description: string | null
  prize_amount: number | null
  currency: string | null
  entry_fee: number | null
  registration_start_at: string | null
  registration_deadline: string | null
  event_start_at: string | null
  event_end_at: string | null
  submission_deadline: string | null
  verification_status: VerificationStatus | string | null
  publication_status: PublicationStatus | string | null
  confidence_score: number | null
  first_discovered_at: string | null
  last_checked_at: string | null
  last_updated_at: string | null
  created_at: string | null
}

export type HackathonSortOption =
  | 'registration_deadline_asc'
  | 'registration_deadline_desc'
  | 'event_start_asc'
  | 'last_checked_desc'
  | 'title_asc'

export interface HackathonFilters {
  search: string
  skills: string
  technologies: string
  themes: string
  difficulty: string
  mode: string
  location: string
  country: string
  teamSize: string
  entryFee: 'all' | 'free' | 'paid' | 'not_specified'
  prize: 'all' | 'has_prize' | 'not_specified'
  registrationDeadline: 'all' | 'upcoming_7_days' | 'upcoming_30_days' | 'open'
  eligibility: string
  verificationStatus: 'all' | 'verified' | 'pending' | 'unverified' | 'rejected'
  registrationLinkStatus: 'all' | 'verified' | 'unverified'
  sort: HackathonSortOption
  page: number
  pageSize: number
}

export interface HackathonListResult {
  records: HackathonRecord[]
  total: number
  page: number
  pageSize: number
}

export interface HackathonQueryState {
  status: 'idle' | 'loading' | 'ready' | 'empty' | 'error' | 'not_configured' | 'not_found'
  error?: string
}