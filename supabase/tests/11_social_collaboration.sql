begin;

create temp table test_team_ids(id uuid primary key);
create temp table test_profile_ids(id uuid primary key);

create temp table test_auth_signup_user(id uuid primary key);
insert into test_auth_signup_user values(gen_random_uuid());

select plan(68);

-- Social collaboration schema and least-privilege grants.
select has_table('public','student_profiles','student profile table exists');
select has_table('public','student_skills','student skills table exists');
select has_table('public','team_projects','team project table exists');
select has_column('public','team_projects','interests','team interests column exists');
select has_column('public','team_projects','availability','team availability column exists');
select has_table('public','team_members','team members table exists');
select has_table('public','team_join_requests','team join requests table exists');
select has_table('public','project_tasks','project task table exists');
select has_table('public','task_comments','task comments table exists');
select has_table('public','user_notifications','user notifications table exists');
select has_table('public','whatsapp_link_codes','WhatsApp one-time phone link codes exist');
select has_table('public','whatsapp_notification_outbox','WhatsApp transactional outbox exists');
select has_table('public','whatsapp_webhook_receipts','WhatsApp webhook idempotency receipts exist');
select ok(not has_table_privilege('anon','public.student_profiles','select'),'anonymous cannot read student profiles');
select ok(not has_table_privilege('anon','public.team_projects','select'),'anonymous cannot read team projects');
select ok(not has_table_privilege('anon','public.project_tasks','select'),'anonymous cannot read team tasks');
select ok(not has_table_privilege('anon','public.whatsapp_link_codes','select'),'anonymous cannot read WhatsApp link codes');
select ok(not has_table_privilege('authenticated','public.whatsapp_link_codes','select'),'authenticated users cannot read raw WhatsApp link codes');
select ok(not has_table_privilege('authenticated','public.whatsapp_notification_outbox','select'),'authenticated users cannot read WhatsApp outbox');
select ok(not has_table_privilege('authenticated','public.whatsapp_webhook_receipts','select'),'authenticated users cannot read webhook receipts');

-- RLS is enabled for every social table.
select ok((select bool_and(c.relrowsecurity) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname in ('student_profiles','student_skills','team_projects','team_members','team_required_skills','team_join_requests','project_tasks','task_comments','user_notifications','notification_preferences','whatsapp_link_codes','whatsapp_notification_outbox','whatsapp_webhook_receipts')),'RLS enabled on social and WhatsApp pipeline tables');

-- SECURITY DEFINER helpers are restricted to the roles and identities
-- that need them; anonymous public reads do not invoke privileged helpers.
select ok(not has_function_privilege('anon','public.is_admin(uuid)','execute'),'anonymous users cannot call the admin helper');
select ok(not has_function_privilege('anon','public.is_organizer_member(uuid,text[])','execute'),'anonymous users cannot call the organiser membership helper');
select ok(not has_function_privilege('anon','public.record_hackathon_link_changes()','execute'),'anonymous users cannot execute the link-history trigger function');
select ok(not has_function_privilege('authenticated','public.record_hackathon_link_changes()','execute'),'signed-in users cannot execute the link-history trigger function');
select ok(has_function_privilege('authenticated','public.is_admin(uuid)','execute'),'authenticated RLS policies retain the admin helper');
select ok(pg_get_functiondef('private.is_admin(uuid)'::regprocedure) like '%uid = auth.uid()%','admin helper binds the checked user id to the caller');
select ok(exists(select 1 from pg_policies where schemaname='public' and tablename='organizer_profiles' and policyname='organizer_profiles_public_read_verified' and 'anon'=any(roles) and coalesce(qual,'') ilike '%verification_status%' and coalesce(qual,'') not ilike '%is_admin%' and coalesce(qual,'') not ilike '%is_organizer_member%'),'anonymous organiser reads are limited to verified profiles');
select ok(exists(select 1 from pg_policies where schemaname='public' and tablename='organizer_profiles' and policyname='organizer_profiles_read_verified_or_member' and 'authenticated'=any(roles)),'authenticated members keep the private organiser profile policy');
select ok(not exists(select 1 from pg_policies where schemaname='public' and 'anon'=any(roles) and (coalesce(qual,'') ilike '%is_admin%' or coalesce(qual,'') ilike '%is_organizer_member%' or coalesce(with_check,'') ilike '%is_admin%' or coalesce(with_check,'') ilike '%is_organizer_member%')),'anonymous RLS policies do not call privileged admin or organiser membership helpers');

-- Server-side atomic team creation function is authenticated-only.
select ok(has_function_privilege('authenticated','public.create_team_with_requirements(text,text,text,uuid,smallint,jsonb)','execute'),'authenticated users can create teams through validated RPC');
select ok(not has_function_privilege('anon','public.create_team_with_requirements(text,text,text,uuid,smallint,jsonb)','execute'),'anonymous users cannot create teams');
select has_function('public','is_team_visible_member','invited team visibility helper exists');
select ok(has_function_privilege('authenticated','public.is_team_visible_member(uuid)','execute'),'authenticated invitees can resolve their team visibility');
select has_function('public','respond_to_team_invite','team invitation response RPC exists');
select ok(has_function_privilege('authenticated','public.respond_to_team_invite(uuid,boolean)','execute'),'authenticated users can respond to their own invitation');
select ok(not has_function_privilege('anon','public.respond_to_team_invite(uuid,boolean)','execute'),'anonymous users cannot respond to team invitations');
select has_function('public','notify_team_invited_member','team invite notification trigger function exists');

-- The realtime publication carries team task and notification events.
select ok(exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='project_tasks'),'project task table is in realtime publication');
select has_function('public','create_hackathon_deadline_notifications','deadline reminder function exists');
select ok(has_function_privilege('service_role','public.create_hackathon_deadline_notifications()','execute'),'service role can run deadline reminder job');
select ok(not has_function_privilege('authenticated','public.create_hackathon_deadline_notifications()','execute'),'normal users cannot trigger bulk deadline notifications');
select has_column('public','user_notifications','dedupe_key','notification dedupe key exists');
select ok(exists(select 1 from cron.job where jobname='code-nexus-hackathon-deadline-reminders'),'hourly deadline reminder job is scheduled');
select ok((select count(*) from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename in ('team_projects','team_members','team_required_skills','team_join_requests','project_tasks','task_comments','user_notifications'))=7,'all collaboration tables are in Realtime publication');
select ok(exists(select 1 from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname='team_members' and t.tgname='team_members_notify_invitee' and not t.tgisinternal),'team invite notification trigger is installed');
select has_function('public','claim_whatsapp_notification_outbox','WhatsApp outbox claim function exists');
select ok(has_function_privilege('service_role','public.claim_whatsapp_notification_outbox(integer)','execute'),'only service role can claim WhatsApp outbox jobs');
select ok(not has_function_privilege('authenticated','public.claim_whatsapp_notification_outbox(integer)','execute'),'authenticated users cannot claim WhatsApp outbox jobs');
select has_function('public','enqueue_whatsapp_notification','WhatsApp enqueue trigger function exists');
select ok(not has_function_privilege('authenticated','public.enqueue_whatsapp_notification()','execute'),'authenticated users cannot execute WhatsApp enqueue function');
select ok(exists(select 1 from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname='user_notifications' and t.tgname='user_notifications_enqueue_whatsapp' and not t.tgisinternal),'in-app notification inserts enqueue eligible WhatsApp messages');
select ok(exists(select 1 from pg_indexes where schemaname='public' and indexname='notification_preferences_whatsapp_phone_uidx'),'one active account per WhatsApp number is enforced');
select has_function('public','guard_whatsapp_preference_changes','WhatsApp verification fields have a database guard');
select ok(not has_function_privilege('authenticated','public.guard_whatsapp_preference_changes()','execute'),'users cannot call the WhatsApp preference guard directly');
select ok(exists(select 1 from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname='notification_preferences' and t.tgname='notification_preferences_guard_whatsapp' and not t.tgisinternal),'WhatsApp consent and verification fields are server-managed');
-- New Supabase Auth accounts receive their own profile and notification
-- preferences before the first browser page is opened.
select ok(exists(select 1 from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname='auth' and c.relname='users' and t.tgname='on_auth_user_created_student_profile' and not t.tgisinternal),'auth signup provisions a student profile');
select has_function('public','handle_new_auth_user_profile','auth user profile bootstrap trigger function exists');
select ok(not has_function_privilege('anon','public.handle_new_auth_user_profile()','execute'),'anonymous users cannot execute the auth profile bootstrap function');
select ok(not has_function_privilege('authenticated','public.handle_new_auth_user_profile()','execute'),'signed-in users cannot execute the auth profile bootstrap function');

-- The WhatsApp dispatcher job reads its credential from Vault rather
-- than embedding a plaintext secret in cron.job.command.
select ok(not exists(select 1 from cron.job where jobname='code-nexus-whatsapp-outbox-dispatch') or exists(select 1 from cron.job where jobname='code-nexus-whatsapp-outbox-dispatch' and command like '%vault.decrypted_secrets%' and command like '%CODE_NEXUS_CRON_SECRET%'),'configured WhatsApp dispatch cron reads its secret from Vault');

-- Exercise the real auth.users trigger inside this rollback-only test
-- transaction; no shared staging user or fake user is ever created.
select lives_ok(
  $auth_insert$
    insert into auth.users(id,email,raw_user_meta_data)
    select id, 'code-nexus-auth-bootstrap-test@example.invalid',
      jsonb_build_object('full_name','Code Nexus Test Student','college','Test College','branch','CSE')
    from test_auth_signup_user
  $auth_insert$,
  'a new Auth user can be inserted while the profile bootstrap trigger runs'
);
select is(
  (select sp.display_name from public.student_profiles sp join test_auth_signup_user t on t.id=sp.user_id),
  'Code Nexus Test Student',
  'Auth signup copies the display name into the student profile'
);
select is(
  (select sp.college from public.student_profiles sp join test_auth_signup_user t on t.id=sp.user_id),
  'Test College',
  'Auth signup copies the college metadata into the student profile'
);
select ok(
  exists(select 1 from public.notification_preferences np join test_auth_signup_user t on t.id=np.user_id),
  'Auth signup creates notification preferences for the new user'
);

-- Join request history is retained, but only one pending request per
-- team/account is allowed. A previous rejection or cancellation can be
-- followed by a fresh request without leaving a permanent uniqueness block.
select ok(
  not exists (
    select 1 from pg_constraint
    where conrelid = 'public.team_join_requests'::regclass
      and conname = 'team_join_requests_team_id_applicant_id_key'
  ),
  'historical join requests no longer block a later application'
);
select ok(
  exists (
    select 1
    from pg_index i
    join pg_class idx on idx.oid = i.indexrelid
    where i.indrelid = 'public.team_join_requests'::regclass
      and idx.relname = 'team_join_requests_one_pending_per_applicant_uidx'
      and i.indisunique
      and i.indpred is not null
  ),
  'a partial unique index allows at most one pending request per team/account'
);
select ok(
  pg_get_functiondef('public.notify_team_invited_member()'::regprocedure) like '%/teams?tab=invitations%',
  'team invite notifications open the invitations tab directly'
);

select * from finish();
rollback;
