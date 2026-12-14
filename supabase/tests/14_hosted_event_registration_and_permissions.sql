begin;

select no_plan();

create temporary table cnx_hosted_test_users (
  role_name text primary key,
  user_id uuid not null unique,
  email text not null unique
) on commit drop;
grant select on cnx_hosted_test_users to authenticated;

insert into cnx_hosted_test_users(role_name,user_id,email)
values
  ('owner',gen_random_uuid(),'cnx-hosted-owner@example.invalid'),
  ('participant_a',gen_random_uuid(),'cnx-hosted-a@example.invalid'),
  ('participant_b',gen_random_uuid(),'cnx-hosted-b@example.invalid'),
  ('outsider',gen_random_uuid(),'cnx-hosted-outsider@example.invalid');

select lives_ok($$
  insert into auth.users(id,email,raw_user_meta_data)
  select user_id,email,jsonb_build_object('full_name',role_name,'college','Code Nexus CI','branch','CSE')
  from cnx_hosted_test_users
$$,'disposable hosted-registration users are provisioned');

select is(
  (select count(*) from public.student_profiles where user_id in (select user_id from cnx_hosted_test_users)),
  4::bigint,
  'new Auth users receive student profiles'
);

create temporary table cnx_hosted_test_refs (
  ref_name text primary key,
  id uuid not null unique
) on commit drop;
grant select,insert,update on cnx_hosted_test_refs to authenticated;

insert into cnx_hosted_test_refs(ref_name,id)
values
  ('organizer_profile',gen_random_uuid()),
  ('hosted_event',gen_random_uuid()),
  ('external_event',gen_random_uuid());

-- A verified organiser exists only as a deterministic fixture in this
-- rollback-only CI database. The owner is also a registered participant
-- manager; participant A is deliberately only an editor.
insert into public.organizer_profiles(
  id,display_name,organizer_type,website_url,description,
  verification_status,verified_by,verified_at,created_by
)
select
  r.id,'Code Nexus CI QA Organizer','community','https://example.invalid',
  'Temporary organiser profile for rollback-only hosted registration tests.',
  'verified',u.user_id,now(),u.user_id
from cnx_hosted_test_refs r
cross join cnx_hosted_test_users u
where r.ref_name='organizer_profile' and u.role_name='owner';

insert into public.organizer_members(
  organizer_profile_id,user_id,member_role,member_status,invited_by
)
select r.id,u.user_id,'owner','active',u.user_id
from cnx_hosted_test_refs r
cross join cnx_hosted_test_users u
where r.ref_name='organizer_profile' and u.role_name='owner';

insert into public.organizer_members(
  organizer_profile_id,user_id,member_role,member_status,invited_by
)
select r.id,u.user_id,'editor','active',u.user_id
from cnx_hosted_test_refs r
cross join cnx_hosted_test_users u
where r.ref_name='organizer_profile' and u.role_name='participant_a';

insert into public.hackathons(
  id,title,slug,description,organizer_name,mode,country,
  event_origin,organizer_profile_id,created_by,organizer_website_url,
  official_event_url,registration_url,registration_host_type,
  registration_url_verified_at,registration_start_at,registration_deadline,
  event_start_at,event_end_at,registration_capacity,registration_waitlist_enabled,
  verification_status,publication_status
)
select
  r.id,'Code Nexus CI Hosted Registration Event','cnx-ci-hosted-'||substr(r.id::text,1,8),
  'Temporary hosted registration fixture used only by rollback-only CI tests.',
  'Code Nexus CI QA Organizer','online','India',
  'hosted',o.id,u.user_id,'https://example.invalid',
  'https://example.invalid/events/cnx-ci-hosted',
  'https://example.invalid/cnx-ci-hosted/register','code_nexus',
  now(),now()-interval '1 hour',now()+interval '2 days',
  now()+interval '3 days',now()+interval '4 days',1,true,
  'pending','published'
from cnx_hosted_test_refs r
cross join cnx_hosted_test_refs o
cross join cnx_hosted_test_users u
where r.ref_name='hosted_event' and o.ref_name='organizer_profile' and u.role_name='owner';

insert into public.hackathons(
  id,title,slug,description,organizer_name,mode,country,
  event_origin,official_event_url,registration_url,registration_host_type,
  registration_url_verified_at,registration_start_at,registration_deadline,
  event_start_at,event_end_at,verification_status,publication_status
)
select
  r.id,'Code Nexus CI External Registration Event','cnx-ci-external-'||substr(r.id::text,1,8),
  'Temporary external event fixture; registration must remain on the organiser website.',
  'External CI Organizer','online','India',
  'external','https://example.invalid/events/external',
  'https://example.invalid/events/external/register','organizer_domain',
  now(),now()-interval '1 hour',now()+interval '2 days',
  now()+interval '3 days',now()+interval '4 days','verified','published'
from cnx_hosted_test_refs r
where r.ref_name='external_event';

-- Exercise the same SECURITY DEFINER RPCs used by the web application with
-- real per-user JWT identity claims and the authenticated database role.
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claims','{"role":"authenticated"}',true);
set local role authenticated;

select set_config(
  'request.jwt.claim.sub',
  (select user_id::text from cnx_hosted_test_users where role_name='owner'),
  true
);
select ok(
  public.can_manage_hackathon((select id from cnx_hosted_test_refs where ref_name='hosted_event')),
  'verified organiser owner can manage the hosted event'
);

-- Student A takes the only place.
select set_config(
  'request.jwt.claim.sub',
  (select user_id::text from cnx_hosted_test_users where role_name='participant_a'),
  true
);
with registration as (
  select public.register_for_hosted_event(
    (select id from cnx_hosted_test_refs where ref_name='hosted_event'),
    'CI Team A','First participant in capacity-one test.',true
  ) as result
)
insert into cnx_hosted_test_refs(ref_name,id)
select 'registration_a',(result->>'registration_id')::uuid from registration;

select is(
  (select status from public.event_registrations where id=(select id from cnx_hosted_test_refs where ref_name='registration_a')),
  'registered',
  'first participant receives the only registration place'
);

-- Student B must be waitlisted rather than overfilling the event.
select set_config(
  'request.jwt.claim.sub',
  (select user_id::text from cnx_hosted_test_users where role_name='participant_b'),
  true
);
with registration as (
  select public.register_for_hosted_event(
    (select id from cnx_hosted_test_refs where ref_name='hosted_event'),
    'CI Team B','Second participant must be waitlisted.',true
  ) as result
)
insert into cnx_hosted_test_refs(ref_name,id)
select 'registration_b',(result->>'registration_id')::uuid from registration;

select is(
  (select status from public.event_registrations where id=(select id from cnx_hosted_test_refs where ref_name='registration_b')),
  'waitlisted',
  'second participant is waitlisted when capacity is full'
);
-- The owner can see both participants, unlike either student whose
-- registration rows are intentionally scoped by RLS.
select set_config(
  'request.jwt.claim.sub',
  (select user_id::text from cnx_hosted_test_users where role_name='owner'),
  true
);
select is(
  (select count(*) from public.event_registrations where hackathon_id=(select id from cnx_hosted_test_refs where ref_name='hosted_event') and status in ('registered','accepted')),
  1::bigint,
  'active registrations never exceed event capacity'
);
select set_config(
  'request.jwt.claim.sub',
  (select user_id::text from cnx_hosted_test_users where role_name='participant_b'),
  true
);

select throws_ok(
  $$select public.register_for_hosted_event((select id from cnx_hosted_test_refs where ref_name='hosted_event'),null,null,true)$$,
  'P0001',
  'You already have an active registration for this hackathon',
  'a participant cannot create a duplicate active registration'
);

select throws_ok(
  $$select public.register_for_hosted_event((select id from cnx_hosted_test_refs where ref_name='external_event'),null,null,true)$$,
  'P0001',
  'This hackathon does not support Code Nexus registration',
  'external hackathons are never enrolled through first-party registration'
);

-- Student A withdraws; the database promotes the oldest waitlisted participant.
select set_config(
  'request.jwt.claim.sub',
  (select user_id::text from cnx_hosted_test_users where role_name='participant_a'),
  true
);
select lives_ok(
  $$select public.withdraw_hosted_event_registration((select id from cnx_hosted_test_refs where ref_name='registration_a'))$$,
  'a participant can withdraw their own active registration'
);
select is(
  (select status from public.event_registrations where id=(select id from cnx_hosted_test_refs where ref_name='registration_a')),
  'withdrawn',
  'withdrawal persists on the original registration'
);
select is(
  (select status from public.event_registrations where id=(select id from cnx_hosted_test_refs where ref_name='registration_b')),
  'registered',
  'the next waitlisted participant is promoted automatically'
);
select set_config(
  'request.jwt.claim.sub',
  (select user_id::text from cnx_hosted_test_users where role_name='participant_b'),
  true
);
select is(
  (select count(*) from public.user_notifications where user_id=auth.uid() and notification_type='event_registration_status' and payload->>'status'='registered'),
  1::bigint,
  'the promoted participant receives a targeted in-app notification'
);
select set_config(
  'request.jwt.claim.sub',
  (select user_id::text from cnx_hosted_test_users where role_name='participant_a'),
  true
);
select is(
  (select count(*) from public.user_notifications where user_id=auth.uid() and payload->>'status'='withdrawn'),
  0::bigint,
  'withdrawal does not emit a misleading status notification to the withdrawing student'
);

-- An organiser editor may view/manage the event workspace but cannot exercise
-- owner/admin-only participant decisions or publish announcements.
select throws_ok(
  $$select public.update_hosted_event_registration_status((select id from cnx_hosted_test_refs where ref_name='registration_b'),'accepted')$$,
  'P0001',
  'You do not have permission to manage this registration',
  'an organiser editor cannot accept/reject/cancel a participant'
);
select throws_ok(
  $$select public.publish_event_announcement((select id from cnx_hosted_test_refs where ref_name='hosted_event'),'CI test announcement','Only an organiser owner or admin may publish this announcement.')$$,
  'P0001',
  'Only the organiser owner or admin can publish announcements',
  'an organiser editor cannot publish participant announcements'
);

-- An unrelated student cannot read another participant's registration.
select set_config(
  'request.jwt.claim.sub',
  (select user_id::text from cnx_hosted_test_users where role_name='outsider'),
  true
);
select is(
  (select count(*) from public.event_registrations where id=(select id from cnx_hosted_test_refs where ref_name='registration_b')),
  0::bigint,
  'an unrelated account cannot read another student registration'
);
select is(
  (select count(*) from public.event_announcements where hackathon_id=(select id from cnx_hosted_test_refs where ref_name='hosted_event')),
  0::bigint,
  'an unrelated account cannot read private participant announcements'
);

-- The verified owner performs an organiser decision and publishes an update.
select set_config(
  'request.jwt.claim.sub',
  (select user_id::text from cnx_hosted_test_users where role_name='owner'),
  true
);
select lives_ok(
  $$select public.update_hosted_event_registration_status((select id from cnx_hosted_test_refs where ref_name='registration_b'),'accepted')$$,
  'organiser owner can accept a registered participant'
);
select is(
  (select status from public.event_registrations where id=(select id from cnx_hosted_test_refs where ref_name='registration_b')),
  'accepted',
  'organiser decision is persisted'
);
select lives_ok(
  $$select public.publish_event_announcement((select id from cnx_hosted_test_refs where ref_name='hosted_event'),'CI test announcement','The venue briefing is now available in this rollback-only test.')$$,
  'organiser owner can publish an announcement'
);
select is(
  (select count(*) from public.event_announcements where hackathon_id=(select id from cnx_hosted_test_refs where ref_name='hosted_event')),
  1::bigint,
  'announcement is persisted for the hosted event'
);
select set_config(
  'request.jwt.claim.sub',
  (select user_id::text from cnx_hosted_test_users where role_name='participant_b'),
  true
);
select is(
  (select count(*) from public.user_notifications where user_id=auth.uid() and notification_type='event_announcement'),
  1::bigint,
  'only the active accepted participant receives the announcement notification'
);
select set_config(
  'request.jwt.claim.sub',
  (select user_id::text from cnx_hosted_test_users where role_name='participant_a'),
  true
);
select is(
  (select count(*) from public.user_notifications where user_id=auth.uid() and notification_type='event_announcement'),
  0::bigint,
  'withdrawn participants do not receive new participant announcements'
);
select set_config(
  'request.jwt.claim.sub',
  (select user_id::text from cnx_hosted_test_users where role_name='owner'),
  true
);
select is(
  (select count(*) from public.get_event_participant_profiles((select id from cnx_hosted_test_refs where ref_name='hosted_event'))),
  1::bigint,
  'organiser roster exposes only active participants who consented to profile sharing'
);

-- A participant sees the announcement and can only change their own read state.
select set_config(
  'request.jwt.claim.sub',
  (select user_id::text from cnx_hosted_test_users where role_name='participant_b'),
  true
);
select is(
  (select count(*) from public.event_announcements where hackathon_id=(select id from cnx_hosted_test_refs where ref_name='hosted_event')),
  1::bigint,
  'an accepted participant can read their event announcement'
);
select lives_ok(
  $$update public.user_notifications set read_at=now() where user_id=auth.uid() and notification_type='event_announcement' and read_at is null$$,
  'announcement recipient can mark their own notification as read'
);
select is(
  (select count(*) from public.user_notifications where user_id=auth.uid() and notification_type='event_announcement' and read_at is not null),
  1::bigint,
  'notification read state persists for the correct recipient'
);

select * from finish();
rollback;
