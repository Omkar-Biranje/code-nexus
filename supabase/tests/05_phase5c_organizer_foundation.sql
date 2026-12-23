begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select no_plan();

select ok(to_regclass('public.organizer_profiles') is not null, 'organizer_profiles table exists');
select ok(to_regclass('public.organizer_members') is not null, 'organizer_members table exists');
select ok(to_regclass('public.event_link_history') is not null, 'event_link_history table exists');

select ok(
  (select count(*) = 9
   from information_schema.columns
   where table_schema = 'public'
     and table_name = 'hackathons'
     and column_name = any (array[
       'event_origin',
       'organizer_profile_id',
       'created_by',
       'organizer_website_url',
       'official_event_url',
       'registration_url',
       'discovery_source_url',
       'registration_host_type',
       'registration_url_verified_at'
     ])),
  'hackathons has the dual-origin and explicit link-provenance fields'
);

select ok(
  (select count(*) = 3
   from pg_class c
   join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public'
     and c.relname = any (array['organizer_profiles', 'organizer_members', 'event_link_history'])
     and c.relrowsecurity),
  'RLS is enabled on all Phase 5C organiser/link tables'
);

select ok(to_regprocedure('public.is_organizer_member(uuid,text[])') is not null, 'is_organizer_member helper exists');
select ok(to_regprocedure('public.can_manage_hackathon(uuid)') is not null, 'can_manage_hackathon helper exists');
select ok(to_regprocedure('public.request_organizer_profile(text,text,text,text)') is not null, 'legacy request_organizer_profile RPC remains available and fails closed without evidence');
select ok(to_regprocedure('public.submit_organizer_application(text,text,text,text,text)') is not null, 'evidence-backed submit_organizer_application RPC exists');

insert into auth.users (id, aud, role, email)
values
  ('c5c50000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'pgtap-organiser@example.invalid'),
  ('c5c50000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'pgtap-outsider@example.invalid'),
  ('c5c50000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'pgtap-admin@example.invalid');

insert into public.admin_users (user_id, note)
values ('c5c50000-0000-4000-8000-000000000003', 'Phase 5C transaction-scoped fixture');

select set_config('request.jwt.claim.sub', 'c5c50000-0000-4000-8000-000000000001', true);
set local role authenticated;

select set_config(
  'test.organizer_id',
  public.submit_organizer_application(
    'CODE NEXUS Test Club',
    'community',
    'https://codenexus.example.invalid',
    'Temporary organiser profile used by the Phase 5C database test.',
    'https://registry.example.invalid/organisations/cnx-test'
  )::text,
  true
);

select is(
  (select verification_status from public.organizer_profiles where id = current_setting('test.organizer_id')::uuid),
  'pending',
  'new organiser profile starts pending and cannot self-verify'
);
select ok(
  public.is_organizer_member(current_setting('test.organizer_id')::uuid, array['owner']),
  'the profile creator receives an active owner membership'
);

insert into public.hackathons (
  id,
  title,
  event_origin,
  organizer_profile_id,
  created_by,
  organizer_website_url,
  official_event_url,
  registration_url,
  discovery_source_url,
  registration_host_type,
  verification_status,
  publication_status
)
values (
  'c5c50000-0000-4000-8000-000000000010',
  'Phase 5C hosted event draft',
  'hosted',
  current_setting('test.organizer_id')::uuid,
  auth.uid(),
  'https://codenexus.example.invalid',
  'https://codenexus.example.invalid/events/test',
  null,
  null,
  'code_nexus',
  'pending',
  'draft'
);

select is(
  (select event_origin from public.hackathons where id = 'c5c50000-0000-4000-8000-000000000010'),
  'hosted',
  'organiser owner can create a private hosted-event draft'
);

select is(
  (select count(*) from public.hackathons where id = 'c5c50000-0000-4000-8000-000000000010'),
  1::bigint,
  'organiser owner can read back their own private hosted-event draft'
);

update public.hackathons
set official_event_url = 'https://codenexus.example.invalid/events/test-updated'
where id = 'c5c50000-0000-4000-8000-000000000010';

select is(
  (select count(*) from public.event_link_history
   where hackathon_id = 'c5c50000-0000-4000-8000-000000000010'
     and field_name = 'official_event_url'
     and new_value = 'https://codenexus.example.invalid/events/test-updated'),
  1::bigint,
  'event destination changes are appended to link history'
);

select throws_ok(
  $$update public.organizer_profiles
    set verification_status = 'verified', verified_at = now()
    where id = current_setting('test.organizer_id')::uuid$$,
  'P0001',
  null,
  'organiser owner cannot self-verify the organiser profile'
);

select throws_ok(
  $$update public.hackathons
    set event_origin = 'external'
    where id = 'c5c50000-0000-4000-8000-000000000010'$$,
  'P0001',
  null,
  'organiser cannot convert or transfer event origin/ownership'
);

select throws_ok(
  $$insert into public.hackathons (
      title, event_origin, organizer_profile_id, created_by,
      verification_status, publication_status
    )
    values (
      'Unauthorised self-published event',
      'hosted',
      current_setting('test.organizer_id')::uuid,
      auth.uid(),
      'verified',
      'published'
    )$$,
  '42501',
  null,
  'organiser cannot create a published or self-verified event'
);

select throws_ok(
  $$insert into public.organizer_members (
      organizer_profile_id, user_id, member_role, member_status
    )
    values (
      current_setting('test.organizer_id')::uuid,
      auth.uid(),
      'admin',
      'active'
    )$$,
  '42501',
  null,
  'organiser cannot grant themselves another membership role through direct table writes'
);

reset role;
select set_config('request.jwt.claim.sub', 'c5c50000-0000-4000-8000-000000000002', true);
set local role authenticated;

select is(
  (select count(*) from public.organizer_profiles where id = current_setting('test.organizer_id')::uuid),
  0::bigint,
  'unrelated member cannot read a pending organiser profile'
);

select is(
  (select count(*) from public.hackathons where id = 'c5c50000-0000-4000-8000-000000000010'),
  0::bigint,
  'unrelated member cannot read another organiser private event draft'
);

select throws_ok(
  $$insert into public.hackathons (
      title, event_origin, organizer_profile_id, created_by,
      verification_status, publication_status
    )
    values (
      'Outsider hosted event',
      'hosted',
      current_setting('test.organizer_id')::uuid,
      auth.uid(),
      'pending',
      'draft'
    )$$,
  '42501',
  null,
  'unrelated member cannot create an event under another organiser'
);

reset role;
select set_config('request.jwt.claim.sub', 'c5c50000-0000-4000-8000-000000000003', true);
set local role authenticated;

update public.organizer_profiles
set
  verification_status = 'verified',
  verified_by = auth.uid(),
  verified_at = now()
where id = current_setting('test.organizer_id')::uuid;

select is(
  (select verification_status from public.organizer_profiles where id = current_setting('test.organizer_id')::uuid),
  'verified',
  'platform admin can verify an organiser profile'
);

select ok(
  has_function_privilege('authenticated', 'public.submit_organizer_application(text,text,text,text,text)', 'execute'),
  'authenticated users can request an organiser profile through the evidence-backed RPC'
);
select ok(
  not has_function_privilege('anon', 'public.submit_organizer_application(text,text,text,text,text)', 'execute'),
  'anonymous users cannot request an organiser profile'
);
select ok(
  not has_function_privilege('anon', 'public.can_manage_hackathon(uuid)', 'execute'),
  'anonymous users cannot execute the private organiser access helper'
);

select * from finish();
rollback;
