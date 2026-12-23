-- Add covering indexes for foreign-key columns identified by the Supabase
-- performance advisor on 23 December 2026.
--
-- These indexes support joins and parent-row update/delete checks. They do not
-- alter application data, constraints, access policies or RLS behavior.
-- The largest affected table in the audit was event_link_history (~7.9k rows).

create index if not exists idx_admin_users_granted_by
  on public.admin_users (granted_by);
create index if not exists idx_event_announcements_created_by
  on public.event_announcements (created_by);
create index if not exists idx_event_link_history_actor_user_id
  on public.event_link_history (actor_user_id);
create index if not exists idx_event_source_history_discovered_event_id
  on public.event_source_history (discovered_event_id);
create index if not exists idx_event_source_history_source_id
  on public.event_source_history (source_id);
create index if not exists idx_event_verification_logs_actor_user_id
  on public.event_verification_logs (actor_user_id);
create index if not exists idx_hackathons_created_by
  on public.hackathons (created_by);
create index if not exists idx_organizer_members_invited_by
  on public.organizer_members (invited_by);
create index if not exists idx_organizer_profiles_created_by
  on public.organizer_profiles (created_by);
create index if not exists idx_organizer_profiles_verified_by
  on public.organizer_profiles (verified_by);
create index if not exists idx_project_tasks_created_by
  on public.project_tasks (created_by);
create index if not exists idx_project_tasks_owner_user_id
  on public.project_tasks (owner_user_id);
create index if not exists idx_task_comments_author_id
  on public.task_comments (author_id);
create index if not exists idx_team_join_requests_applicant_id
  on public.team_join_requests (applicant_id);
create index if not exists idx_team_join_requests_reviewed_by
  on public.team_join_requests (reviewed_by);
create index if not exists idx_user_notifications_actor_id
  on public.user_notifications (actor_id);
create index if not exists idx_whatsapp_link_codes_user_id
  on public.whatsapp_link_codes (user_id);
create index if not exists idx_whatsapp_notification_outbox_user_id
  on public.whatsapp_notification_outbox (user_id);
