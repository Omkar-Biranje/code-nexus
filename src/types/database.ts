export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  public: {
    Tables: {
      admin_users: {
        Row: {
          user_id: string
          granted_by: string | null
          note: string | null
          created_at: string
        }
        Insert: {
          user_id: string
          granted_by?: string | null
          note?: string | null
          created_at?: string
        }
        Update: {
          user_id?: string
          granted_by?: string | null
          note?: string | null
          created_at?: string
        }
        Relationships: []
      }
      hackathons: {
        Row: {
          id: string
          title: string
          slug: string | null
          description: string | null
          organizer_name: string | null
          official_url: string | null
          organizer_website_url: string | null
          official_event_url: string | null
          discovery_source_url: string | null
          registration_url: string | null
          registration_host_type: 'organizer_domain' | 'official_event_platform' | 'third_party_listing' | 'code_nexus' | 'unknown'
          registration_host_name: string | null
          registration_url_verified_at: string | null
          event_origin: 'external' | 'hosted'
          organizer_profile_id: string | null
          created_by: string | null
          is_cancelled: boolean | null
          source_name: string | null
          source_url: string | null
          source_record_id: string | null
          mode: 'online' | 'in_person' | 'hybrid' | 'unknown' | null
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
          verification_status: 'unverified' | 'pending' | 'verified' | 'rejected'
          publication_status: 'draft' | 'published' | 'archived'
          confidence_score: number | null
          first_discovered_at: string | null
          last_checked_at: string | null
          last_updated_at: string
          created_at: string
        }
        Insert: {
          id?: string
          title: string
          slug?: string | null
          description?: string | null
          organizer_name?: string | null
          official_url?: string | null
          organizer_website_url?: string | null
          official_event_url?: string | null
          discovery_source_url?: string | null
          registration_url?: string | null
          registration_host_type?: 'organizer_domain' | 'official_event_platform' | 'third_party_listing' | 'code_nexus' | 'unknown'
          registration_host_name?: string | null
          registration_url_verified_at?: string | null
          event_origin?: 'external' | 'hosted'
          organizer_profile_id?: string | null
          created_by?: string | null
          is_cancelled?: boolean | null
          source_name?: string | null
          source_url?: string | null
          source_record_id?: string | null
          mode?: 'online' | 'in_person' | 'hybrid' | 'unknown' | null
          location?: string | null
          country?: string | null
          themes?: string[] | null
          skills?: string[] | null
          technologies?: string[] | null
          difficulty?: string | null
          eligibility?: string | null
          eligible_branches?: string[] | null
          eligible_years?: string[] | null
          team_size_min?: number | null
          team_size_max?: number | null
          prize_description?: string | null
          prize_amount?: number | null
          currency?: string | null
          entry_fee?: number | null
          registration_start_at?: string | null
          registration_deadline?: string | null
          event_start_at?: string | null
          event_end_at?: string | null
          submission_deadline?: string | null
          verification_status?: 'unverified' | 'pending' | 'verified' | 'rejected'
          publication_status?: 'draft' | 'published' | 'archived'
          confidence_score?: number | null
          first_discovered_at?: string | null
          last_checked_at?: string | null
          last_updated_at?: string
          created_at?: string
        }
        Update: {
          id?: string
          title?: string
          slug?: string | null
          description?: string | null
          organizer_name?: string | null
          official_url?: string | null
          registration_url?: string | null
          source_name?: string | null
          source_url?: string | null
          source_record_id?: string | null
          mode?: 'online' | 'in_person' | 'hybrid' | 'unknown' | null
          location?: string | null
          country?: string | null
          themes?: string[] | null
          skills?: string[] | null
          technologies?: string[] | null
          difficulty?: string | null
          eligibility?: string | null
          eligible_branches?: string[] | null
          eligible_years?: string[] | null
          team_size_min?: number | null
          team_size_max?: number | null
          prize_description?: string | null
          prize_amount?: number | null
          currency?: string | null
          entry_fee?: number | null
          registration_start_at?: string | null
          registration_deadline?: string | null
          event_start_at?: string | null
          event_end_at?: string | null
          submission_deadline?: string | null
          verification_status?: 'unverified' | 'pending' | 'verified' | 'rejected'
          publication_status?: 'draft' | 'published' | 'archived'
          confidence_score?: number | null
          first_discovered_at?: string | null
          last_checked_at?: string | null
          last_updated_at?: string
          created_at?: string
        }
        Relationships: []
      }
      ingestion_sources: {
        Row: {
          id: string
          name: string
          source_type: string
          base_url: string | null
          is_enabled: boolean
          config: Json
          notes: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          name: string
          source_type: string
          base_url?: string | null
          is_enabled?: boolean
          config?: Json
          notes?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          name?: string
          source_type?: string
          base_url?: string | null
          is_enabled?: boolean
          config?: Json
          notes?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      ingestion_runs: {
        Row: {
          id: string
          source_id: string
          status: 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled'
          started_at: string | null
          finished_at: string | null
          records_discovered: number
          records_created: number
          records_updated: number
          records_skipped: number
          error_message: string | null
          metadata: Json
          created_at: string
        }
        Insert: {
          id?: string
          source_id: string
          status: 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled'
          started_at?: string | null
          finished_at?: string | null
          records_discovered?: number
          records_created?: number
          records_updated?: number
          records_skipped?: number
          error_message?: string | null
          metadata?: Json
          created_at?: string
        }
        Update: {
          id?: string
          source_id?: string
          status?: 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled'
          started_at?: string | null
          finished_at?: string | null
          records_discovered?: number
          records_created?: number
          records_updated?: number
          records_skipped?: number
          error_message?: string | null
          metadata?: Json
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ingestion_runs_source_id_fkey"
            columns: ["source_id"]
            referencedRelation: "ingestion_sources"
            referencedColumns: ["id"]
          },
        ]
      }
      discovered_events: {
        Row: {
          id: string
          source_id: string
          source_record_id: string | null
          external_url: string | null
          title: string | null
          raw_payload: Json
          normalized_payload: Json | null
          discovery_status: 'discovered' | 'matched' | 'rejected' | 'imported' | 'error'
          linked_hackathon_id: string | null
          confidence_score: number | null
          discovered_at: string
          last_seen_at: string
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          source_id: string
          source_record_id?: string | null
          external_url?: string | null
          title?: string | null
          raw_payload?: Json
          normalized_payload?: Json | null
          discovery_status?: 'discovered' | 'matched' | 'rejected' | 'imported' | 'error'
          linked_hackathon_id?: string | null
          confidence_score?: number | null
          discovered_at?: string
          last_seen_at?: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          source_id?: string
          source_record_id?: string | null
          external_url?: string | null
          title?: string | null
          raw_payload?: Json
          normalized_payload?: Json | null
          discovery_status?: 'discovered' | 'matched' | 'rejected' | 'imported' | 'error'
          linked_hackathon_id?: string | null
          confidence_score?: number | null
          discovered_at?: string
          last_seen_at?: string
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "discovered_events_source_id_fkey"
            columns: ["source_id"]
            referencedRelation: "ingestion_sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "discovered_events_linked_hackathon_id_fkey"
            columns: ["linked_hackathon_id"]
            referencedRelation: "hackathons"
            referencedColumns: ["id"]
          },
        ]
      }
      event_source_history: {
        Row: {
          id: string
          hackathon_id: string
          source_id: string | null
          discovered_event_id: string | null
          source_name: string | null
          source_url: string | null
          source_record_id: string | null
          confidence_score: number | null
          first_seen_at: string
          last_seen_at: string
          notes: string | null
          created_at: string
        }
        Insert: {
          id?: string
          hackathon_id: string
          source_id?: string | null
          discovered_event_id?: string | null
          source_name?: string | null
          source_url?: string | null
          source_record_id?: string | null
          confidence_score?: number | null
          first_seen_at?: string
          last_seen_at?: string
          notes?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          hackathon_id?: string
          source_id?: string | null
          discovered_event_id?: string | null
          source_name?: string | null
          source_url?: string | null
          source_record_id?: string | null
          confidence_score?: number | null
          first_seen_at?: string
          last_seen_at?: string
          notes?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_source_history_hackathon_id_fkey"
            columns: ["hackathon_id"]
            referencedRelation: "hackathons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_source_history_source_id_fkey"
            columns: ["source_id"]
            referencedRelation: "ingestion_sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_source_history_discovered_event_id_fkey"
            columns: ["discovered_event_id"]
            referencedRelation: "discovered_events"
            referencedColumns: ["id"]
          },
        ]
      }
      event_verification_logs: {
        Row: {
          id: string
          hackathon_id: string
          actor_user_id: string | null
          previous_verification_status: string | null
          new_verification_status: string | null
          previous_publication_status: string | null
          new_publication_status: string | null
          evidence_url: string | null
          notes: string | null
          checked_at: string
          created_at: string
        }
        Insert: {
          id?: string
          hackathon_id: string
          actor_user_id?: string | null
          previous_verification_status?: string | null
          new_verification_status?: string | null
          previous_publication_status?: string | null
          new_publication_status?: string | null
          evidence_url?: string | null
          notes?: string | null
          checked_at?: string
          created_at?: string
        }
        Update: {
          id?: string
          hackathon_id?: string
          actor_user_id?: string | null
          previous_verification_status?: string | null
          new_verification_status?: string | null
          previous_publication_status?: string | null
          new_publication_status?: string | null
          evidence_url?: string | null
          notes?: string | null
          checked_at?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_verification_logs_hackathon_id_fkey"
            columns: ["hackathon_id"]
            referencedRelation: "hackathons"
            referencedColumns: ["id"]
          },
        ]
      }
      hackathon_enrichment: {
        Row: {
          hackathon_id: string
          status: 'pending' | 'processing' | 'partial' | 'succeeded' | 'needs_review' | 'blocked' | 'failed'
          attempts: number
          attempted_at: string | null
          enriched_at: string | null
          page_url: string | null
          page_title: string | null
          extracted_fields: Json
          field_sources: Json
          issues: Json
          error_code: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          hackathon_id: string
          status?: 'pending' | 'processing' | 'partial' | 'succeeded' | 'needs_review' | 'blocked' | 'failed'
          attempts?: number
          attempted_at?: string | null
          enriched_at?: string | null
          page_url?: string | null
          page_title?: string | null
          extracted_fields?: Json
          field_sources?: Json
          issues?: Json
          error_code?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          hackathon_id?: string
          status?: 'pending' | 'processing' | 'partial' | 'succeeded' | 'needs_review' | 'blocked' | 'failed'
          attempts?: number
          attempted_at?: string | null
          enriched_at?: string | null
          page_url?: string | null
          page_title?: string | null
          extracted_fields?: Json
          field_sources?: Json
          issues?: Json
          error_code?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "hackathon_enrichment_hackathon_id_fkey"
            columns: ["hackathon_id"]
            referencedRelation: "hackathons"
            referencedColumns: ["id"]
          },
        ]
      }
      event_link_history: {
        Row: {
          id: string
          hackathon_id: string
          actor_user_id: string | null
          field_name: 'organizer_website_url' | 'official_event_url' | 'registration_url' | 'discovery_source_url' | 'registration_host_type' | 'registration_host_name'
          previous_value: string | null
          new_value: string | null
          change_note: string | null
          changed_at: string
        }
        Insert: {
          id?: string
          hackathon_id: string
          actor_user_id?: string | null
          field_name: 'organizer_website_url' | 'official_event_url' | 'registration_url' | 'discovery_source_url' | 'registration_host_type' | 'registration_host_name'
          previous_value?: string | null
          new_value?: string | null
          change_note?: string | null
          changed_at?: string
        }
        Update: {
          id?: string
          hackathon_id?: string
          actor_user_id?: string | null
          field_name?: 'organizer_website_url' | 'official_event_url' | 'registration_url' | 'discovery_source_url' | 'registration_host_type' | 'registration_host_name'
          previous_value?: string | null
          new_value?: string | null
          change_note?: string | null
          changed_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_link_history_hackathon_id_fkey"
            columns: ["hackathon_id"]
            referencedRelation: "hackathons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_link_history_actor_user_id_fkey"
            columns: ["actor_user_id"]
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      saved_hackathons: {
        Row: {
          user_id: string
          hackathon_id: string
          notes: string | null
          saved_at: string
          created_at: string
        }
        Insert: {
          user_id: string
          hackathon_id: string
          notes?: string | null
          saved_at?: string
          created_at?: string
        }
        Update: {
          user_id?: string
          hackathon_id?: string
          notes?: string | null
          saved_at?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "saved_hackathons_hackathon_id_fkey"
            columns: ["hackathon_id"]
            referencedRelation: "hackathons"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: Record<string, never>
    Functions: {
      is_admin: {
        Args: { uid?: string }
        Returns: boolean
      }
    }
    Enums: Record<string, never>
    CompositeTypes: Record<string, never>
  }
}

export type HackathonRow = Database['public']['Tables']['hackathons']['Row']
