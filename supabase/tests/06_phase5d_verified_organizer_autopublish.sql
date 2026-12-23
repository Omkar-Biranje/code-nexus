begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select no_plan();

select ok(
  to_regprocedure('public.hosted_event_ready_for_auto_publish(text,text,text,text,text,text,text,timestamp with time zone,timestamp with time zone,timestamp with time zone)') is not null,
  'hosted event publication completeness helper exists'
);
select ok(
  has_function_privilege('anon', 'public.hosted_event_ready_for_auto_publish(text,text,text,text,text,text,text,timestamp with time zone,timestamp with time zone,timestamp with time zone)', 'execute'),
  'anonymous role can evaluate the safe hosted-event predicate required by public RLS'
);
select ok(
  exists (
    select 1 from pg_trigger
    where tgname = 'hackathons_auto_publish_verified_organizer'
      and not tgisinternal
  ),
  'hosted event auto-publish trigger exists'
);
select ok(
  exists (
    select 1 from pg_trigger
    where tgname = 'organizer_profiles_sync_hosted_event_publication'
      and not tgisinternal
  ),
  'organizer verification changes synchronize hosted event publication'
);

select ok(
  exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'hackathons'
      and policyname = 'hackathons_organizer_create_verified_published'
  ),
  'verified organizers have the dedicated complete-event insert policy'
);
select ok(
  exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'hackathons'
      and policyname = 'hackathons_organizer_update_verified_published'
  ),
  'verified organizers have the dedicated published-event update policy'
);

insert into auth.users (id, aud, role, email)
values
  ('c5d50000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'pgtap-auto-owner@example.invalid'),
  ('c5d50000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'pgtap-auto-outsider@example.invalid'),
  ('c5d50000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'pgtap-auto-admin@example.invalid');

insert into public.admin_users (user_id, note)
values ('c5d50000-0000-4000-8000-000000000003', 'Phase 5D transaction-scoped fixture');

-- Create an unverified organizer and a complete hosted draft.
select set_config('request.jwt.claim.sub', 'c5d50000-0000-4000-8000-000000000001', true);
set local role authenticated;

select set_config(
  'test.auto_organizer_id',
  public.submit_organizer_application(
    'Auto Publish Test Club',
    'community',
    'https://auto-publish.example.invalid',
    'Temporary organizer profile for the verified-organizer publication tests.',
    'https://registry.example.invalid/organisations/auto-publish-club'
  )::text,
  true
);

insert into public.hackathons (
  id, title, description, organizer_name, event_origin, organizer_profile_id, created_by,
  official_event_url, registration_url, registration_host_type, mode,
  registration_deadline, event_start_at, event_end_at,
  verification_status, publication_status
)
values (
  'c5d50000-0000-4000-8000-000000000010',
  'Pending Organizer Event',
  'A complete event description with the format, goals, participation details, and expected outcomes.',
  'Auto Publish Test Club',
  'hosted',
  current_setting('test.auto_organizer_id')::uuid,
  auth.uid(),
  'https://auto-publish.example.invalid/events/pending',
  'https://events.example.invalid/register/pending',
  'official_event_platform',
  'online',
  now() + interval '7 days',
  now() + interval '8 days',
  now() + interval '9 days',
  'pending',
  'draft'
);

select is(
  (select publication_status from public.hackathons where id = 'c5d50000-0000-4000-8000-000000000010'),
  'draft',
  'a complete event from a pending organizer remains a private draft'
);
select throws_ok(
  $$update public.hackathons
    set publication_status = 'published'
    where id = 'c5d50000-0000-4000-8000-000000000010'$$,
  '42501',
  null,
  'an unverified organizer cannot publish an otherwise complete event'
);

reset role;
-- The trusted platform admin verifies the organizer profile.
select set_config('request.jwt.claim.sub', 'c5d50000-0000-4000-8000-000000000003', true);
set local role authenticated;

update public.organizer_profiles
set verification_status = 'verified', verified_by = auth.uid(), verified_at = now()
where id = current_setting('test.auto_organizer_id')::uuid;

select is(
  (select publication_status from public.hackathons where id = 'c5d50000-0000-4000-8000-000000000010'),
  'published',
  'verifying an organizer automatically publishes their complete existing draft'
);
select is(
  (select verification_status from public.hackathons where id = 'c5d50000-0000-4000-8000-000000000010'),
  'pending',
  'automatic publication does not falsely mark the event itself as verified'
);
select is(
  (select count(*) from public.event_verification_logs
   where hackathon_id = 'c5d50000-0000-4000-8000-000000000010'
     and new_publication_status = 'published'
     and notes like 'Automatically published:%'),
  1::bigint,
  'automatic publication is recorded in the event audit log'
);

reset role;
-- A verified organizer owner creates a complete event as a draft; the trigger
-- promotes it automatically during the insert transaction.
select set_config('request.jwt.claim.sub', 'c5d50000-0000-4000-8000-000000000001', true);
set local role authenticated;

insert into public.hackathons (
  id, title, description, event_origin, organizer_profile_id, created_by,
  official_event_url, registration_url, registration_host_type, mode,
  registration_deadline, event_start_at, event_end_at,
  verification_status, publication_status
)
values (
  'c5d50000-0000-4000-8000-000000000011',
  'Verified Organizer New Event',
  'A complete event description with the format, goals, participation details, and expected outcomes.',
  'hosted',
  current_setting('test.auto_organizer_id')::uuid,
  auth.uid(),
  'https://auto-publish.example.invalid/events/new',
  'https://events.example.invalid/register/new',
  'official_event_platform',
  'online',
  now() + interval '12 days',
  now() + interval '13 days',
  now() + interval '14 days',
  'pending',
  'draft'
);

select is(
  (select publication_status from public.hackathons where id = 'c5d50000-0000-4000-8000-000000000011'),
  'published',
  'a verified organizer complete new event is automatically published'
);
select is(
  (select organizer_name from public.hackathons where id = 'c5d50000-0000-4000-8000-000000000011'),
  'Auto Publish Test Club',
  'organizer name is filled from the verified organizer profile when omitted'
);

reset role;
set local role anon;
select is(
  (select count(*) from public.hackathons where id = 'c5d50000-0000-4000-8000-000000000011'),
  1::bigint,
  'public readers can see complete events from verified organizers'
);
reset role;
select set_config('request.jwt.claim.sub', 'c5d50000-0000-4000-8000-000000000001', true);
set local role authenticated;

-- A missing registration destination is not publishable, even for a verified organizer.
insert into public.hackathons (
  id, title, description, event_origin, organizer_profile_id, created_by,
  official_event_url, mode, registration_deadline, event_start_at, event_end_at,
  verification_status, publication_status
)
values (
  'c5d50000-0000-4000-8000-000000000012',
  'Incomplete Verified Event',
  'A complete event description with the format, goals, participation details, and expected outcomes.',
  'hosted',
  current_setting('test.auto_organizer_id')::uuid,
  auth.uid(),
  'https://auto-publish.example.invalid/events/incomplete',
  'online',
  now() + interval '17 days',
  now() + interval '18 days',
  now() + interval '19 days',
  'pending',
  'draft'
);

select is(
  (select publication_status from public.hackathons where id = 'c5d50000-0000-4000-8000-000000000012'),
  'draft',
  'an incomplete event remains a private draft even for a verified organizer'
);
select throws_ok(
  $$update public.hackathons
    set publication_status = 'published'
    where id = 'c5d50000-0000-4000-8000-000000000012'$$,
  '42501',
  null,
  'a verified organizer cannot publish an event that fails readiness checks'
);

reset role;
select set_config('request.jwt.claim.sub', 'c5d50000-0000-4000-8000-000000000002', true);
set local role authenticated;

update public.hackathons
set publication_status = 'archived'
where id = 'c5d50000-0000-4000-8000-000000000011';
select is(
  (select publication_status from public.hackathons where id = 'c5d50000-0000-4000-8000-000000000011'),
  'published',
  'an unrelated user cannot archive another organizer event'
);

select throws_ok(
  $$insert into public.hackathons (
      title, description, event_origin, organizer_profile_id, created_by,
      official_event_url, registration_url, registration_host_type, mode,
      registration_deadline, event_start_at, event_end_at,
      verification_status, publication_status
    ) values (
      'Outsider Cannot Publish',
      'A complete event description with the format, goals, participation details, and expected outcomes.',
      'hosted',
      current_setting('test.auto_organizer_id')::uuid,
      auth.uid(),
      'https://outsider.example.invalid/event',
      'https://outsider.example.invalid/register',
      'official_event_platform',
      'online',
      now() + interval '20 days',
      now() + interval '21 days',
      now() + interval '22 days',
      'pending',
      'published'
    )$$,
  '42501',
  null,
  'an unrelated user cannot publish under another organizer profile'
);

reset role;
set local role postgres;
update public.hackathons
set
  registration_deadline = now() - interval '2 days',
  event_start_at = now() - interval '1 day',
  event_end_at = now() - interval '12 hours'
where id = 'c5d50000-0000-4000-8000-000000000011';

reset role;
select set_config('request.jwt.claim.sub', 'c5d50000-0000-4000-8000-000000000001', true);
set local role authenticated;

update public.hackathons
set publication_status = 'archived'
where id = 'c5d50000-0000-4000-8000-000000000011';
select is(
  (select publication_status from public.hackathons where id = 'c5d50000-0000-4000-8000-000000000011'),
  'archived',
  'verified organizer can archive their own event after registration and event dates pass'
);

reset role;
select set_config('request.jwt.claim.sub', 'c5d50000-0000-4000-8000-000000000003', true);
set local role authenticated;

update public.organizer_profiles
set verification_status = 'suspended'
where id = current_setting('test.auto_organizer_id')::uuid;

select is(
  (select count(*) from public.hackathons
   where organizer_profile_id = current_setting('test.auto_organizer_id')::uuid
     and publication_status = 'published'),
  0::bigint,
  'suspending an organizer automatically hides all of their hosted events'
);
select is(
  (select count(*) from public.hackathons
   where organizer_profile_id = current_setting('test.auto_organizer_id')::uuid
     and publication_status = 'draft'),
  2::bigint,
  'suspended organizer events are retained as drafts, not deleted'
);
update public.hackathons
set title = title || ' (admin updated)'
where id = 'c5d50000-0000-4000-8000-000000000011';
select is(
  (select title from public.hackathons where id = 'c5d50000-0000-4000-8000-000000000011'),
  'Verified Organizer New Event (admin updated)',
  'admin retains update access to archived hosted events'
);

select * from finish();
rollback;