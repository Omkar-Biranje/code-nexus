begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select no_plan();

insert into public.ingestion_sources (id, name, source_type)
values ('b5b50000-0000-4000-8000-000000000001', 'pgtap permissions fixture', 'test');

insert into public.hackathons (
  id, title, event_origin, verification_status, publication_status,
  official_event_url, registration_url, registration_url_verified_at,
  registration_host_type, registration_deadline, event_start_at
)
values
  ('b5b50000-0000-4000-8000-000000000002', 'pgtap draft fixture', 'external', 'pending', 'draft',
   null, null, null, null, null, now() + interval '30 days'),
  ('b5b50000-0000-4000-8000-000000000003', 'pgtap published verified fixture', 'external', 'verified', 'published',
   'https://pgtap.example.invalid/event', 'https://pgtap.example.invalid/register', now(),
   'official_event_platform', now() + interval '21 days', now() + interval '30 days'),
  ('b5b50000-0000-4000-8000-000000000007', 'pgtap published pending fixture', 'external', 'pending', 'published',
   'https://pgtap.example.invalid/pending-event', 'https://pgtap.example.invalid/pending-register', null,
   'official_event_platform', now() + interval '21 days', now() + interval '30 days'),
  ('b5b50000-0000-4000-8000-000000000008', 'pgtap closed registration with future event end', 'external', 'verified', 'published',
   'https://pgtap.example.invalid/closed-event', 'https://pgtap.example.invalid/closed-register', now(),
   'official_event_platform', now() - interval '1 day', now() + interval '30 days');

insert into auth.users (id, aud, role, email)
values
  ('b5b50000-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'pgtap-nonadmin@example.invalid'),
  ('b5b50000-0000-4000-8000-000000000005', 'authenticated', 'authenticated', 'pgtap-admin@example.invalid');

insert into public.admin_users (user_id, note)
values ('b5b50000-0000-4000-8000-000000000005', 'transaction-scoped pgTAP fixture');

select set_config('request.jwt.claim.sub', 'b5b50000-0000-4000-8000-000000000004', true);
set local role anon;

select throws_ok(
  $$insert into public.ingestion_sources (name, source_type) values ('anon should not add source', 'test')$$,
  '42501'::char(5),
  null,
  'anonymous writes to ingestion sources are rejected by RLS'
);
select throws_ok(
  $$insert into public.admin_users (user_id) values ('b5b50000-0000-4000-8000-000000000004')$$,
  '42501'::char(5),
  null,
  'anonymous writes to the admin membership table are rejected by RLS'
);
select ok(not has_table_privilege('anon', 'public.admin_review_queue', 'select'), 'anonymous role has no access to the admin review view');
select ok(not has_table_privilege('anon', 'public.ingestion_source_health', 'select'), 'anonymous role has no access to the source health view');

reset role;
set local role authenticated;
select is(public.is_admin(auth.uid()), false, 'a non-admin authenticated identity is not treated as an admin');
select throws_ok(
  $$insert into public.hackathons (title) values ('non-admin write must fail')$$,
  '42501'::char(5),
  null,
  'authenticated non-admin cannot create or publish hackathons'
);
select throws_ok(
  $$insert into public.ingestion_sources (name, source_type) values ('non-admin source write', 'test')$$,
  '42501'::char(5),
  null,
  'authenticated non-admin cannot administer ingestion sources'
);
select is(
  (select count(*) from public.ingestion_source_health where source_id = 'b5b50000-0000-4000-8000-000000000001'),
  0::bigint,
  'security-invoker source health view obeys underlying RLS'
);
select is(
  (select count(*) from public.admin_review_queue where hackathon_id = 'b5b50000-0000-4000-8000-000000000002'),
  0::bigint,
  'security-invoker review view cannot reveal a draft hidden by hackathon RLS'
);
select is(
  (select count(*) from public.hackathons where id = 'b5b50000-0000-4000-8000-000000000003'),
  1::bigint,
  'a published external event with verified event and registration pages is publicly readable'
);
select is(
  (select count(*) from public.admin_review_queue where hackathon_id = 'b5b50000-0000-4000-8000-000000000003'),
  0::bigint,
  'security-invoker review view excludes an event after it passes verification'
);
select is(
  (select count(*) from public.hackathons where id = 'b5b50000-0000-4000-8000-000000000007'),
  0::bigint,
  'public readers cannot see a pending external event even when it is marked published'
);
select is(
  (select count(*) from public.admin_review_queue where hackathon_id = 'b5b50000-0000-4000-8000-000000000007'),
  0::bigint,
  'security-invoker review view also obeys the public RLS gate for pending external events'
);
select is(
  (select count(*) from public.hackathons where id = 'b5b50000-0000-4000-8000-000000000008'),
  0::bigint,
  'public readers cannot see an event whose registration deadline passed even when its event end is in the future'
);

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'b5b50000-0000-4000-8000-000000000005', true);
select is(public.is_admin(auth.uid()), true, 'admin authorization is derived from the admin_users membership row');
insert into public.hackathons (id, title, verification_status, publication_status)
values ('b5b50000-0000-4000-8000-000000000006', 'authorized admin fixture', 'pending', 'draft');
reset role;
select is(
  (select count(*) from public.hackathons where id = 'b5b50000-0000-4000-8000-000000000006'),
  1::bigint,
  'verified admin can perform an admin-only hackathon insert'
);

select ok(not has_function_privilege('anon', 'public.claim_ingestion_run(uuid,integer)', 'execute'), 'anonymous role cannot execute claim_ingestion_run');
select ok(not has_function_privilege('authenticated', 'public.claim_ingestion_run(uuid,integer)', 'execute'), 'authenticated role cannot execute claim_ingestion_run');
select ok(has_function_privilege('service_role', 'public.claim_ingestion_run(uuid,integer)', 'execute'), 'service_role can execute claim_ingestion_run');
select ok(not has_function_privilege('anon', 'public.heartbeat_ingestion_run(uuid,integer)', 'execute'), 'anonymous role cannot execute heartbeat_ingestion_run');
select ok(not has_function_privilege('authenticated', 'public.heartbeat_ingestion_run(uuid,integer)', 'execute'), 'authenticated role cannot execute heartbeat_ingestion_run');
select ok(has_function_privilege('service_role', 'public.heartbeat_ingestion_run(uuid,integer)', 'execute'), 'service_role can execute heartbeat_ingestion_run');
select ok(not has_function_privilege('anon', 'public.persist_ingestion_record(uuid,jsonb)', 'execute'), 'anonymous role cannot execute persist_ingestion_record');
select ok(not has_function_privilege('authenticated', 'public.persist_ingestion_record(uuid,jsonb)', 'execute'), 'authenticated role cannot execute persist_ingestion_record');
select ok(has_function_privilege('service_role', 'public.persist_ingestion_record(uuid,jsonb)', 'execute'), 'service_role can execute persist_ingestion_record');
select ok(not has_function_privilege('anon', 'public.expire_stale_hackathons()', 'execute'), 'anonymous role cannot execute expire_stale_hackathons');
select ok(not has_function_privilege('authenticated', 'public.expire_stale_hackathons()', 'execute'), 'authenticated role cannot execute expire_stale_hackathons');
select ok(has_function_privilege('service_role', 'public.expire_stale_hackathons()', 'execute'), 'service_role can execute expire_stale_hackathons');

select * from finish();
rollback;
