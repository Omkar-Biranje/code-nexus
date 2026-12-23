begin;
select no_plan();

select ok(to_regclass('public.idx_admin_users_granted_by') is not null, 'admin user grant actor foreign key is indexed');
select ok(to_regclass('public.idx_event_announcements_created_by') is not null, 'event announcement creator foreign key is indexed');
select ok(to_regclass('public.idx_event_link_history_actor_user_id') is not null, 'event link history actor foreign key is indexed');
select ok(to_regclass('public.idx_event_source_history_discovered_event_id') is not null, 'event source history discovered-event foreign key is indexed');
select ok(to_regclass('public.idx_event_source_history_source_id') is not null, 'event source history source foreign key is indexed');
select ok(to_regclass('public.idx_event_verification_logs_actor_user_id') is not null, 'event verification actor foreign key is indexed');
select ok(to_regclass('public.idx_hackathons_created_by') is not null, 'hackathon creator foreign key is indexed');
select ok(to_regclass('public.idx_organizer_members_invited_by') is not null, 'organizer invitation actor foreign key is indexed');
select ok(to_regclass('public.idx_organizer_profiles_created_by') is not null, 'organizer profile creator foreign key is indexed');
select ok(to_regclass('public.idx_organizer_profiles_verified_by') is not null, 'organizer profile verifier foreign key is indexed');
select ok(to_regclass('public.idx_project_tasks_created_by') is not null, 'task creator foreign key is indexed');
select ok(to_regclass('public.idx_project_tasks_owner_user_id') is not null, 'task assignee foreign key is indexed');
select ok(to_regclass('public.idx_task_comments_author_id') is not null, 'task comment author foreign key is indexed');
select ok(to_regclass('public.idx_team_join_requests_applicant_id') is not null, 'join request applicant foreign key is indexed');
select ok(to_regclass('public.idx_team_join_requests_reviewed_by') is not null, 'join request reviewer foreign key is indexed');
select ok(to_regclass('public.idx_user_notifications_actor_id') is not null, 'notification actor foreign key is indexed');
select ok(to_regclass('public.idx_whatsapp_link_codes_user_id') is not null, 'WhatsApp link-code user foreign key is indexed');
select ok(to_regclass('public.idx_whatsapp_notification_outbox_user_id') is not null, 'WhatsApp outbox user foreign key is indexed');

-- These service-managed tables intentionally have no client policies. The
-- explicit privilege assertions ensure that default-deny remains in force.
select ok(
  (select relrowsecurity from pg_class where oid = 'public.event_registration_reminders'::regclass)
  and not has_table_privilege('anon', 'public.event_registration_reminders', 'select')
  and not has_table_privilege('authenticated', 'public.event_registration_reminders', 'select')
  and not has_table_privilege('anon', 'public.event_registration_reminders', 'insert')
  and not has_table_privilege('authenticated', 'public.event_registration_reminders', 'insert'),
  'event registration reminders remain RLS protected and unavailable to client roles'
);

select ok(
  (select relrowsecurity from pg_class where oid = 'public.hackathon_enrichment'::regclass)
  and not has_table_privilege('anon', 'public.hackathon_enrichment', 'select')
  and not has_table_privilege('authenticated', 'public.hackathon_enrichment', 'select')
  and not has_table_privilege('anon', 'public.hackathon_enrichment', 'insert')
  and not has_table_privilege('authenticated', 'public.hackathon_enrichment', 'insert'),
  'hackathon enrichment remains RLS protected and unavailable to client roles'
);

select ok(
  (select relrowsecurity from pg_class where oid = 'public.whatsapp_link_codes'::regclass)
  and not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'whatsapp_link_codes'
  )
  and not has_table_privilege('anon', 'public.whatsapp_link_codes', 'select')
  and not has_table_privilege('authenticated', 'public.whatsapp_link_codes', 'select')
  and not has_table_privilege('anon', 'public.whatsapp_link_codes', 'insert')
  and not has_table_privilege('authenticated', 'public.whatsapp_link_codes', 'insert'),
  'WhatsApp link codes retain service-only default-deny access'
);

select ok(
  (select relrowsecurity from pg_class where oid = 'public.whatsapp_notification_outbox'::regclass)
  and not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'whatsapp_notification_outbox'
  )
  and not has_table_privilege('anon', 'public.whatsapp_notification_outbox', 'select')
  and not has_table_privilege('authenticated', 'public.whatsapp_notification_outbox', 'select')
  and not has_table_privilege('anon', 'public.whatsapp_notification_outbox', 'insert')
  and not has_table_privilege('authenticated', 'public.whatsapp_notification_outbox', 'insert'),
  'WhatsApp notification outbox retains service-only default-deny access'
);

select ok(
  (select relrowsecurity from pg_class where oid = 'public.whatsapp_webhook_receipts'::regclass)
  and not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'whatsapp_webhook_receipts'
  )
  and not has_table_privilege('anon', 'public.whatsapp_webhook_receipts', 'select')
  and not has_table_privilege('authenticated', 'public.whatsapp_webhook_receipts', 'select')
  and not has_table_privilege('anon', 'public.whatsapp_webhook_receipts', 'insert')
  and not has_table_privilege('authenticated', 'public.whatsapp_webhook_receipts', 'insert'),
  'WhatsApp webhook receipts retain service-only default-deny access'
);

select * from finish();
rollback;
