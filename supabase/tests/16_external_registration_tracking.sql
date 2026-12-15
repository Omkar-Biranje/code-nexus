begin;

select no_plan();

select is(
  (select column_default from information_schema.columns
   where table_schema='public' and table_name='external_event_registrations' and column_name='status'),
  '''pending_external''::text',
  'new external handoffs default to in-progress, never completed'
);
select is(
  (select column_default from information_schema.columns
   where table_schema='public' and table_name='external_event_registrations' and column_name='registration_method'),
  '''code_nexus_handoff''::text',
  'new external handoffs default to code nexus handoff provenance'
);

create temporary table cnx_external_registration_test_users (
  role_name text primary key,
  user_id uuid not null unique,
  email text not null unique
) on commit drop;
grant select on cnx_external_registration_test_users to authenticated;

insert into cnx_external_registration_test_users(role_name,user_id,email)
values
  ('student_a',gen_random_uuid(),'cnx-external-a@example.invalid'),
  ('student_b',gen_random_uuid(),'cnx-external-b@example.invalid');

select lives_ok($$
  insert into auth.users(id,email,raw_user_meta_data)
  select user_id,email,jsonb_build_object('full_name',role_name,'college','Code Nexus CI','branch','CSE')
  from cnx_external_registration_test_users
$$,'two disposable external-registration users are provisioned');

create temporary table cnx_external_registration_test_events (
  event_type text primary key,
  event_id uuid not null unique
) on commit drop;
grant select on cnx_external_registration_test_events to authenticated;

insert into cnx_external_registration_test_events(event_type,event_id)
values ('external',gen_random_uuid()),('hosted',gen_random_uuid());

-- Hosted events must reference a real organizer profile and creator. Provision
-- that owner in the disposable transaction so the fixture satisfies the same
-- ownership invariant enforced for production rows.
insert into public.organizer_profiles(display_name,organizer_type,created_by)
select 'CI Hosted Organizer','community',user_id
from cnx_external_registration_test_users
where role_name='student_a';

insert into public.hackathons(
  id,title,slug,event_origin,publication_status,verification_status,
  official_event_url,registration_url,registration_host_type,registration_url_verified_at,
  organizer_profile_id,created_by
)
select
  e.event_id,
  case e.event_type when 'external' then 'CI External Event' else 'CI Hosted Event' end,
  'cnx-ci-'||e.event_type||'-'||substr(e.event_id::text,1,8),
  e.event_type,
  'published',
  'verified',
  'https://example.invalid/'||e.event_type,
  'https://example.invalid/'||e.event_type||'/register',
  case e.event_type when 'external' then 'official_event_platform' else 'code_nexus' end,
  now(),
  case when e.event_type='hosted' then (
    select op.id from public.organizer_profiles op
    where op.created_by=(select user_id from cnx_external_registration_test_users where role_name='student_a')
    order by op.created_at desc limit 1
  ) else null end,
  case when e.event_type='hosted' then (
    select user_id from cnx_external_registration_test_users where role_name='student_a'
  ) else null end
from cnx_external_registration_test_events e;

select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claims','{"role":"authenticated"}',true);
set local role authenticated;

select set_config(
  'request.jwt.claim.sub',
  (select user_id::text from cnx_external_registration_test_users where role_name='student_a'),
  true
);
insert into public.external_event_registrations(
  hackathon_id,user_id,status,registration_method,registration_url_snapshot
)
values(
  (select event_id from cnx_external_registration_test_events where event_type='external'),
  auth.uid(),'pending_external','code_nexus_handoff','https://example.invalid/external/register'
);
select pass('a student can start an external organiser registration handoff');

select is(
  (select count(*) from public.external_event_registrations where user_id=auth.uid()),
  1::bigint,
  'a student can read their own external registration record'
);
select is(
  (select status from public.external_event_registrations where user_id=auth.uid()),
  'pending_external',
  'a handoff is stored as in progress rather than falsely marked registered'
);
update public.external_event_registrations
set status='registered',registration_method='self_reported',updated_at=now()
where user_id=auth.uid();
select is(
  (select status from public.external_event_registrations where user_id=auth.uid()),
  'registered',
  'a student can mark their external registration complete after returning from the organiser site'
);

do $test$
declare denied boolean := false;
begin
  begin
    insert into public.external_event_registrations(
      hackathon_id,user_id,status,registration_method,registration_url_snapshot
    )
    values(
      (select event_id from cnx_external_registration_test_events where event_type='hosted'),
      auth.uid(),'registered','self_reported','https://example.invalid/hosted/register'
    );
  exception when insufficient_privilege then
    denied := true;
  end;
  if not denied then raise exception 'external tracker unexpectedly accepted a hosted event'; end if;
end;
$test$;
select pass('the external tracker cannot be used for Code Nexus-hosted events');

do $test$
declare denied boolean := false;
begin
  begin
    insert into public.external_event_registrations(
      hackathon_id,user_id,status,registration_method,registration_url_snapshot
    )
    values(
      (select event_id from cnx_external_registration_test_events where event_type='external'),
      (select user_id from cnx_external_registration_test_users where role_name='student_b'),
      'registered','self_reported','https://example.invalid/external/register'
    );
  exception when insufficient_privilege then
    denied := true;
  end;
  if not denied then raise exception 'student wrote another account registration'; end if;
end;
$test$;
select pass('a student cannot create an external registration for another user');

do $test$
declare rejected boolean := false;
begin
  begin
    insert into public.external_event_registrations(
      hackathon_id,user_id,status,registration_method,registration_url_snapshot
    )
    values(
      (select event_id from cnx_external_registration_test_events where event_type='external'),
      auth.uid(),'registered','provider_verified','https://example.invalid/external/register'
    );
  exception when check_violation then
    rejected := true;
  end;
  if not rejected then raise exception 'provider-verified status was accepted without integration'; end if;
end;
$test$;
select pass('the tracking record cannot claim provider-verified status');

select set_config(
  'request.jwt.claim.sub',
  (select user_id::text from cnx_external_registration_test_users where role_name='student_b'),
  true
);
select is(
  (select count(*) from public.external_event_registrations),
  0::bigint,
  'a different student cannot read another users external registration'
);

do $test$
declare denied boolean := false;
begin
  begin
    insert into public.external_event_registrations(
      hackathon_id,user_id,status,registration_method,registration_url_snapshot
    )
    values(
      (select event_id from cnx_external_registration_test_events where event_type='external'),
      (select user_id from cnx_external_registration_test_users where role_name='student_a'),
      'registered','self_reported','https://example.invalid/external/register'
    );
  exception when insufficient_privilege then
    denied := true;
  end;
  if not denied then raise exception 'student wrote another account registration'; end if;
end;
$test$;
select pass('a different student cannot write another users registration');

select set_config(
  'request.jwt.claim.sub',
  (select user_id::text from cnx_external_registration_test_users where role_name='student_a'),
  true
);
update public.external_event_registrations
set status='withdrawn',updated_at=now()
where user_id=auth.uid()
  and hackathon_id=(select event_id from cnx_external_registration_test_events where event_type='external');
select is(
  (select status from public.external_event_registrations where user_id=auth.uid()),
  'withdrawn',
  'the external status update persists'
);

select ok(
  not has_table_privilege('anon','public.external_event_registrations','SELECT')
  and not has_table_privilege('anon','public.external_event_registrations','INSERT')
  and not has_table_privilege('anon','public.external_event_registrations','UPDATE'),
  'anonymous users cannot access external registration tracking'
);

select * from finish();
rollback;
