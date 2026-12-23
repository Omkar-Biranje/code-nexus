// Generated from the Code Nexus staging Supabase schema.
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      admin_users: {
        Row: {
          created_at: string
          granted_by: string | null
          note: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          granted_by?: string | null
          note?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          granted_by?: string | null
          note?: string | null
          user_id?: string
        }
        Relationships: []
      }
      discovered_events: {
        Row: {
          confidence_score: number | null
          created_at: string
          discovered_at: string
          discovery_status: string
          external_url: string | null
          id: string
          last_seen_at: string
          linked_hackathon_id: string | null
          normalized_payload: Json | null
          raw_payload: NonNullable<Json>
          source_id: string
          source_record_id: string | null
          title: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          confidence_score?: number | null
          created_at?: string
          discovered_at?: string
          discovery_status?: string
          external_url?: string | null
          id?: string
          last_seen_at?: string
          linked_hackathon_id?: string | null
          normalized_payload?: Json | null
          raw_payload?: NonNullable<Json>
          source_id: string
          source_record_id?: string | null
          title?: string | null
          updated_at?: string
        }
        Update: {
          confidence_score?: number | null
          created_at?: string
          discovered_at?: string
          discovery_status?: string
          external_url?: string | null
          id?: string
          last_seen_at?: string
          linked_hackathon_id?: string | null
          normalized_payload?: Json | null
          raw_payload?: NonNullable<Json>
          source_id?: string
          source_record_id?: string | null
          title?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "discovered_events_linked_hackathon_id_fkey"
            columns: ["linked_hackathon_id"]
            isOneToOne: false
            referencedRelation: "hackathons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "discovered_events_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "ingestion_source_health"
            referencedColumns: ["source_id"]
          },
          {
            foreignKeyName: "discovered_events_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "ingestion_sources"
            referencedColumns: ["id"]
          },
        ]
      }
      event_link_history: {
        Row: {
          actor_user_id: string | null
          change_note: string | null
          changed_at: string
          field_name: string
          hackathon_id: string
          id: string
          new_value: string | null
          previous_value: string | null
        }
        ComputedFields: never
        Insert: {
          actor_user_id?: string | null
          change_note?: string | null
          changed_at?: string
          field_name: string
          hackathon_id: string
          id?: string
          new_value?: string | null
          previous_value?: string | null
        }
        Update: {
          actor_user_id?: string | null
          change_note?: string | null
          changed_at?: string
          field_name?: string
          hackathon_id?: string
          id?: string
          new_value?: string | null
          previous_value?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_link_history_hackathon_id_fkey"
            columns: ["hackathon_id"]
            isOneToOne: false
            referencedRelation: "hackathons"
            referencedColumns: ["id"]
          },
        ]
      }
      event_source_history: {
        Row: {
          confidence_score: number | null
          created_at: string
          discovered_event_id: string | null
          first_seen_at: string
          hackathon_id: string
          id: string
          last_seen_at: string
          notes: string | null
          source_id: string | null
          source_name: string | null
          source_record_id: string | null
          source_url: string | null
        }
        ComputedFields: never
        Insert: {
          confidence_score?: number | null
          created_at?: string
          discovered_event_id?: string | null
          first_seen_at?: string
          hackathon_id: string
          id?: string
          last_seen_at?: string
          notes?: string | null
          source_id?: string | null
          source_name?: string | null
          source_record_id?: string | null
          source_url?: string | null
        }
        Update: {
          confidence_score?: number | null
          created_at?: string
          discovered_event_id?: string | null
          first_seen_at?: string
          hackathon_id?: string
          id?: string
          last_seen_at?: string
          notes?: string | null
          source_id?: string | null
          source_name?: string | null
          source_record_id?: string | null
          source_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_source_history_discovered_event_id_fkey"
            columns: ["discovered_event_id"]
            isOneToOne: false
            referencedRelation: "discovered_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_source_history_hackathon_id_fkey"
            columns: ["hackathon_id"]
            isOneToOne: false
            referencedRelation: "hackathons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_source_history_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "ingestion_source_health"
            referencedColumns: ["source_id"]
          },
          {
            foreignKeyName: "event_source_history_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "ingestion_sources"
            referencedColumns: ["id"]
          },
        ]
      }
      event_verification_logs: {
        Row: {
          actor_user_id: string | null
          checked_at: string
          created_at: string
          evidence_url: string | null
          hackathon_id: string
          id: string
          new_publication_status: string | null
          new_verification_status: string | null
          notes: string | null
          previous_publication_status: string | null
          previous_verification_status: string | null
        }
        ComputedFields: never
        Insert: {
          actor_user_id?: string | null
          checked_at?: string
          created_at?: string
          evidence_url?: string | null
          hackathon_id: string
          id?: string
          new_publication_status?: string | null
          new_verification_status?: string | null
          notes?: string | null
          previous_publication_status?: string | null
          previous_verification_status?: string | null
        }
        Update: {
          actor_user_id?: string | null
          checked_at?: string
          created_at?: string
          evidence_url?: string | null
          hackathon_id?: string
          id?: string
          new_publication_status?: string | null
          new_verification_status?: string | null
          notes?: string | null
          previous_publication_status?: string | null
          previous_verification_status?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_verification_logs_hackathon_id_fkey"
            columns: ["hackathon_id"]
            isOneToOne: false
            referencedRelation: "hackathons"
            referencedColumns: ["id"]
          },
        ]
      }
      hackathon_enrichment: {
        Row: {
          attempted_at: string | null
          attempts: number
          created_at: string
          enriched_at: string | null
          error_code: string | null
          extracted_fields: NonNullable<Json>
          field_sources: NonNullable<Json>
          hackathon_id: string
          issues: NonNullable<Json>
          page_title: string | null
          page_url: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempted_at?: string | null
          attempts?: number
          created_at?: string
          enriched_at?: string | null
          error_code?: string | null
          extracted_fields?: NonNullable<Json>
          field_sources?: NonNullable<Json>
          hackathon_id: string
          issues?: NonNullable<Json>
          page_title?: string | null
          page_url?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          attempted_at?: string | null
          attempts?: number
          created_at?: string
          enriched_at?: string | null
          error_code?: string | null
          extracted_fields?: NonNullable<Json>
          field_sources?: NonNullable<Json>
          hackathon_id?: string
          issues?: NonNullable<Json>
          page_title?: string | null
          page_url?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "hackathon_enrichment_hackathon_id_fkey"
            columns: ["hackathon_id"]
            isOneToOne: true
            referencedRelation: "hackathons"
            referencedColumns: ["id"]
          },
        ]
      }
      hackathons: {
        Row: {
          confidence_score: number | null
          country: string | null
          created_at: string
          created_by: string | null
          currency: string | null
          description: string | null
          description_source: string | null
          difficulty: string | null
          discovery_source_url: string | null
          eligibility: string | null
          eligible_branches: string[] | null
          eligible_years: string[] | null
          entry_fee: number | null
          event_end_at: string | null
          event_origin: string
          event_start_at: string | null
          first_discovered_at: string | null
          id: string
          is_cancelled: boolean | null
          last_checked_at: string | null
          last_updated_at: string
          location: string | null
          mode: string | null
          official_event_url: string | null
          official_url: string | null
          organizer_name: string | null
          organizer_profile_id: string | null
          organizer_website_url: string | null
          prize_amount: number | null
          prize_description: string | null
          publication_status: string
          registration_deadline: string | null
          registration_host_name: string | null
          registration_host_type: string
          registration_start_at: string | null
          registration_url: string | null
          registration_url_verified_at: string | null
          skills: string[] | null
          slug: string | null
          source_name: string | null
          source_record_id: string | null
          source_url: string | null
          submission_deadline: string | null
          team_size_max: number | null
          team_size_min: number | null
          technologies: string[] | null
          themes: string[] | null
          title: string
          verification_status: string
        }
        ComputedFields: never
        Insert: {
          confidence_score?: number | null
          country?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string | null
          description?: string | null
          description_source?: string | null
          difficulty?: string | null
          discovery_source_url?: string | null
          eligibility?: string | null
          eligible_branches?: string[] | null
          eligible_years?: string[] | null
          entry_fee?: number | null
          event_end_at?: string | null
          event_origin?: string
          event_start_at?: string | null
          first_discovered_at?: string | null
          id?: string
          is_cancelled?: boolean | null
          last_checked_at?: string | null
          last_updated_at?: string
          location?: string | null
          mode?: string | null
          official_event_url?: string | null
          official_url?: string | null
          organizer_name?: string | null
          organizer_profile_id?: string | null
          organizer_website_url?: string | null
          prize_amount?: number | null
          prize_description?: string | null
          publication_status?: string
          registration_deadline?: string | null
          registration_host_name?: string | null
          registration_host_type?: string
          registration_start_at?: string | null
          registration_url?: string | null
          registration_url_verified_at?: string | null
          skills?: string[] | null
          slug?: string | null
          source_name?: string | null
          source_record_id?: string | null
          source_url?: string | null
          submission_deadline?: string | null
          team_size_max?: number | null
          team_size_min?: number | null
          technologies?: string[] | null
          themes?: string[] | null
          title: string
          verification_status?: string
        }
        Update: {
          confidence_score?: number | null
          country?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string | null
          description?: string | null
          description_source?: string | null
          difficulty?: string | null
          discovery_source_url?: string | null
          eligibility?: string | null
          eligible_branches?: string[] | null
          eligible_years?: string[] | null
          entry_fee?: number | null
          event_end_at?: string | null
          event_origin?: string
          event_start_at?: string | null
          first_discovered_at?: string | null
          id?: string
          is_cancelled?: boolean | null
          last_checked_at?: string | null
          last_updated_at?: string
          location?: string | null
          mode?: string | null
          official_event_url?: string | null
          official_url?: string | null
          organizer_name?: string | null
          organizer_profile_id?: string | null
          organizer_website_url?: string | null
          prize_amount?: number | null
          prize_description?: string | null
          publication_status?: string
          registration_deadline?: string | null
          registration_host_name?: string | null
          registration_host_type?: string
          registration_start_at?: string | null
          registration_url?: string | null
          registration_url_verified_at?: string | null
          skills?: string[] | null
          slug?: string | null
          source_name?: string | null
          source_record_id?: string | null
          source_url?: string | null
          submission_deadline?: string | null
          team_size_max?: number | null
          team_size_min?: number | null
          technologies?: string[] | null
          themes?: string[] | null
          title?: string
          verification_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "hackathons_organizer_profile_id_fkey"
            columns: ["organizer_profile_id"]
            isOneToOne: false
            referencedRelation: "organizer_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ingestion_runs: {
        Row: {
          created_at: string
          error_message: string | null
          finished_at: string | null
          id: string
          lease_expires_at: string | null
          metadata: NonNullable<Json>
          records_created: number
          records_discovered: number
          records_skipped: number
          records_updated: number
          source_id: string
          started_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_message?: string | null
          finished_at?: string | null
          id?: string
          lease_expires_at?: string | null
          metadata?: NonNullable<Json>
          records_created?: number
          records_discovered?: number
          records_skipped?: number
          records_updated?: number
          source_id: string
          started_at?: string | null
          status: string
        }
        Update: {
          created_at?: string
          error_message?: string | null
          finished_at?: string | null
          id?: string
          lease_expires_at?: string | null
          metadata?: NonNullable<Json>
          records_created?: number
          records_discovered?: number
          records_skipped?: number
          records_updated?: number
          source_id?: string
          started_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "ingestion_runs_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "ingestion_source_health"
            referencedColumns: ["source_id"]
          },
          {
            foreignKeyName: "ingestion_runs_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "ingestion_sources"
            referencedColumns: ["id"]
          },
        ]
      }
      ingestion_sources: {
        Row: {
          base_url: string | null
          config: NonNullable<Json>
          created_at: string
          id: string
          is_enabled: boolean
          name: string
          notes: string | null
          source_type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          base_url?: string | null
          config?: NonNullable<Json>
          created_at?: string
          id?: string
          is_enabled?: boolean
          name: string
          notes?: string | null
          source_type: string
          updated_at?: string
        }
        Update: {
          base_url?: string | null
          config?: NonNullable<Json>
          created_at?: string
          id?: string
          is_enabled?: boolean
          name?: string
          notes?: string | null
          source_type?: string
          updated_at?: string
        }
        Relationships: []
      }
      notification_preferences: {
        Row: {
          email_enabled: boolean
          in_app_enabled: boolean
          updated_at: string
          user_id: string
          whatsapp_enabled: boolean
          whatsapp_opted_in_at: string | null
          whatsapp_opted_out_at: string | null
          whatsapp_phone: string | null
          whatsapp_verified_at: string | null
        }
        ComputedFields: never
        Insert: {
          email_enabled?: boolean
          in_app_enabled?: boolean
          updated_at?: string
          user_id: string
          whatsapp_enabled?: boolean
          whatsapp_opted_in_at?: string | null
          whatsapp_opted_out_at?: string | null
          whatsapp_phone?: string | null
          whatsapp_verified_at?: string | null
        }
        Update: {
          email_enabled?: boolean
          in_app_enabled?: boolean
          updated_at?: string
          user_id?: string
          whatsapp_enabled?: boolean
          whatsapp_opted_in_at?: string | null
          whatsapp_opted_out_at?: string | null
          whatsapp_phone?: string | null
          whatsapp_verified_at?: string | null
        }
        Relationships: []
      }
      organizer_members: {
        Row: {
          created_at: string
          invited_by: string | null
          member_role: string
          member_status: string
          organizer_profile_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          invited_by?: string | null
          member_role: string
          member_status?: string
          organizer_profile_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          invited_by?: string | null
          member_role?: string
          member_status?: string
          organizer_profile_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "organizer_members_organizer_profile_id_fkey"
            columns: ["organizer_profile_id"]
            isOneToOne: false
            referencedRelation: "organizer_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      organizer_profiles: {
        Row: {
          created_at: string
          created_by: string
          description: string | null
          display_name: string
          id: string
          organizer_type: string
          reviewed_at: string | null
          reviewed_by: string | null
          updated_at: string
          verification_evidence_url: string | null
          verification_review_note: string | null
          verification_status: string
          verified_at: string | null
          verified_by: string | null
          website_url: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          description?: string | null
          display_name: string
          id?: string
          organizer_type: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          updated_at?: string
          verification_evidence_url?: string | null
          verification_review_note?: string | null
          verification_status?: string
          verified_at?: string | null
          verified_by?: string | null
          website_url?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string
          description?: string | null
          display_name?: string
          id?: string
          organizer_type?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          updated_at?: string
          verification_evidence_url?: string | null
          verification_review_note?: string | null
          verification_status?: string
          verified_at?: string | null
          verified_by?: string | null
          website_url?: string | null
        }
        Relationships: []
      }
      organizer_verification_reviews: {
        Row: {
          decision: string
          evidence_url_snapshot: string | null
          id: string
          organizer_profile_id: string
          previous_status: string
          reviewed_at: string
          review_note: string | null
          reviewer_user_id: string
        }
        Insert: {
          decision: string
          evidence_url_snapshot?: string | null
          id?: string
          organizer_profile_id: string
          previous_status: string
          reviewed_at?: string
          review_note?: string | null
          reviewer_user_id: string
        }
        Update: {
          decision?: string
          evidence_url_snapshot?: string | null
          id?: string
          organizer_profile_id?: string
          previous_status?: string
          reviewed_at?: string
          review_note?: string | null
          reviewer_user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "organizer_verification_reviews_organizer_profile_id_fkey"
            columns: ["organizer_profile_id"]
            isOneToOne: false
            referencedRelation: "organizer_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      project_tasks: {
        Row: {
          created_at: string
          created_by: string
          description: string
          due_at: string | null
          id: string
          owner_user_id: string | null
          position: number
          priority: string
          status: string
          team_id: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          description?: string
          due_at?: string | null
          id?: string
          owner_user_id?: string | null
          position?: number
          priority?: string
          status?: string
          team_id: string
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          description?: string
          due_at?: string | null
          id?: string
          owner_user_id?: string | null
          position?: number
          priority?: string
          status?: string
          team_id?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_tasks_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "team_projects"
            referencedColumns: ["id"]
          },
        ]
      }
      saved_hackathons: {
        Row: {
          created_at: string
          hackathon_id: string
          notes: string | null
          saved_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          hackathon_id: string
          notes?: string | null
          saved_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          hackathon_id?: string
          notes?: string | null
          saved_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "saved_hackathons_hackathon_id_fkey"
            columns: ["hackathon_id"]
            isOneToOne: false
            referencedRelation: "hackathons"
            referencedColumns: ["id"]
          },
        ]
      }
      student_profiles: {
        Row: {
          availability: NonNullable<Json>
          bio: string | null
          branch: string | null
          college: string | null
          country: string | null
          created_at: string
          discoverable: boolean
          display_name: string
          experience_level: string
          github_url: string | null
          interests: string[]
          linkedin_url: string | null
          preferred_roles: string[]
          semester: number | null
          timezone: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          availability?: NonNullable<Json>
          bio?: string | null
          branch?: string | null
          college?: string | null
          country?: string | null
          created_at?: string
          discoverable?: boolean
          display_name: string
          experience_level?: string
          github_url?: string | null
          interests?: string[]
          linkedin_url?: string | null
          preferred_roles?: string[]
          semester?: number | null
          timezone?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          availability?: NonNullable<Json>
          bio?: string | null
          branch?: string | null
          college?: string | null
          country?: string | null
          created_at?: string
          discoverable?: boolean
          display_name?: string
          experience_level?: string
          github_url?: string | null
          interests?: string[]
          linkedin_url?: string | null
          preferred_roles?: string[]
          semester?: number | null
          timezone?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      student_skills: {
        Row: {
          created_at: string
          evidence_note: string | null
          id: string
          proficiency: number
          skill_name: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          evidence_note?: string | null
          id?: string
          proficiency: number
          skill_name: string
          user_id: string
        }
        Update: {
          created_at?: string
          evidence_note?: string | null
          id?: string
          proficiency?: number
          skill_name?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "student_skills_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "student_profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      task_comments: {
        Row: {
          author_id: string
          body: string
          created_at: string
          id: string
          task_id: string
        }
        ComputedFields: never
        Insert: {
          author_id: string
          body: string
          created_at?: string
          id?: string
          task_id: string
        }
        Update: {
          author_id?: string
          body?: string
          created_at?: string
          id?: string
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_comments_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "project_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      team_join_requests: {
        Row: {
          applicant_id: string
          created_at: string
          id: string
          message: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          team_id: string
        }
        ComputedFields: never
        Insert: {
          applicant_id: string
          created_at?: string
          id?: string
          message?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          team_id: string
        }
        Update: {
          applicant_id?: string
          created_at?: string
          id?: string
          message?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_join_requests_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "team_projects"
            referencedColumns: ["id"]
          },
        ]
      }
      team_members: {
        Row: {
          created_at: string
          joined_at: string | null
          member_role: string
          status: string
          team_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          joined_at?: string | null
          member_role?: string
          status?: string
          team_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          joined_at?: string | null
          member_role?: string
          status?: string
          team_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_members_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "team_projects"
            referencedColumns: ["id"]
          },
        ]
      }
      team_projects: {
        Row: {
          availability: NonNullable<Json>
          created_at: string
          created_by: string
          description: string
          goal: string | null
          hackathon_id: string | null
          id: string
          interests: string[]
          max_members: number
          name: string
          status: string
          updated_at: string
          visibility: string
        }
        ComputedFields: never
        Insert: {
          availability?: NonNullable<Json>
          created_at?: string
          created_by: string
          description?: string
          goal?: string | null
          hackathon_id?: string | null
          id?: string
          interests?: string[]
          max_members?: number
          name: string
          status?: string
          updated_at?: string
          visibility?: string
        }
        Update: {
          availability?: NonNullable<Json>
          created_at?: string
          created_by?: string
          description?: string
          goal?: string | null
          hackathon_id?: string | null
          id?: string
          interests?: string[]
          max_members?: number
          name?: string
          status?: string
          updated_at?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_projects_hackathon_id_fkey"
            columns: ["hackathon_id"]
            isOneToOne: false
            referencedRelation: "hackathons"
            referencedColumns: ["id"]
          },
        ]
      }
      team_required_skills: {
        Row: {
          id: string
          importance: string
          min_proficiency: number
          role_name: string | null
          skill_name: string
          team_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          importance?: string
          min_proficiency?: number
          role_name?: string | null
          skill_name: string
          team_id: string
        }
        Update: {
          id?: string
          importance?: string
          min_proficiency?: number
          role_name?: string | null
          skill_name?: string
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_required_skills_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "team_projects"
            referencedColumns: ["id"]
          },
        ]
      }
      user_notifications: {
        Row: {
          actor_id: string | null
          body: string
          created_at: string
          dedupe_key: string | null
          id: string
          notification_type: string
          payload: NonNullable<Json>
          read_at: string | null
          target_path: string | null
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          body?: string
          created_at?: string
          dedupe_key?: string | null
          id?: string
          notification_type: string
          payload?: NonNullable<Json>
          read_at?: string | null
          target_path?: string | null
          title: string
          user_id: string
        }
        Update: {
          actor_id?: string | null
          body?: string
          created_at?: string
          dedupe_key?: string | null
          id?: string
          notification_type?: string
          payload?: NonNullable<Json>
          read_at?: string | null
          target_path?: string | null
          title?: string
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      admin_review_queue: {
        Row: {
          confidence_score: number | null
          created_at: string | null
          discovered_event_id: string | null
          hackathon_id: string | null
          last_checked_at: string | null
          official_url: string | null
          organizer_name: string | null
          publication_status: string | null
          registration_url: string | null
          source_name: string | null
          source_url: string | null
          title: string | null
          updated_at: string | null
          verification_status: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      ingestion_source_health: {
        Row: {
          base_url: string | null
          is_enabled: boolean | null
          last_error_message: string | null
          last_run_finished_at: string | null
          last_run_id: string | null
          last_run_started_at: string | null
          last_run_status: string | null
          name: string | null
          records_created: number | null
          records_discovered: number | null
          records_skipped: number | null
          records_updated: number | null
          source_id: string | null
          source_type: string | null
          source_updated_at: string | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      can_manage_hackathon: {
        Args: { p_hackathon_id: string }
        Returns: boolean
      }
      claim_ingestion_run: {
        Args: { p_lease_seconds?: number; p_source_id: string }
        Returns: Json
      }
      create_hackathon_deadline_notifications: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      create_team_with_requirements: {
        Args: {
          p_description: string
          p_goal: string
          p_hackathon_id: string | null
          p_max_members: number
          p_name: string
          p_required_skills: Json
        }
        Returns: string
      }
      expire_stale_hackathons: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      heartbeat_ingestion_run: {
        Args: { p_lease_seconds?: number; p_run_id: string }
        Returns: boolean
      }
      hosted_event_ready_for_auto_publish: {
        Args: {
          p_description: string
          p_event_end_at: string
          p_event_start_at: string
          p_location: string
          p_mode: string
          p_official_event_url: string
          p_registration_deadline: string
          p_registration_host_type: string
          p_registration_url: string
          p_title: string
        }
        Returns: boolean
      }
      is_active_team_member: { Args: { p_team_id: string }; Returns: boolean }
      is_admin: { Args: { uid?: string }; Returns: boolean }
      is_organizer_member: {
        Args: { p_allowed_roles?: string[]; p_organizer_profile_id: string }
        Returns: boolean
      }
      is_team_leader: { Args: { p_team_id: string }; Returns: boolean }
      persist_ingestion_record: {
        Args: { p_record: Json; p_run_id: string }
        Returns: Json
      }
      request_organizer_profile: {
        Args: {
          p_description?: string
          p_display_name: string
          p_organizer_type: string
          p_website_url?: string
        }
        Returns: string
      }
      submit_organizer_application: {
        Args: {
          p_description?: string
          p_display_name: string
          p_organizer_type: string
          p_verification_evidence_url: string
          p_website_url?: string
        }
        Returns: string
      }
      review_organizer_profile: {
        Args: {
          p_decision: string
          p_note?: string
          p_organizer_profile_id: string
        }
        Returns: string
      }
      is_team_visible_member: {
        Args: { p_team_id: string }
        Returns: boolean
      }
      respond_to_team_invite: {
        Args: { p_accept: boolean; p_team_id: string }
        Returns: boolean
      }
      respond_to_team_join_request: {
        Args: { p_accept: boolean; p_request_id: string }
        Returns: boolean
      }
      transfer_team_leadership: {
        Args: { p_new_leader: string; p_team_id: string }
        Returns: boolean
      }
      update_team_member_role: {
        Args: { p_role: string; p_team_id: string; p_user_id: string }
        Returns: boolean
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
