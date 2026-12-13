begin;
select no_plan();

create temporary table cnx_notification_test_users (
  role_name text primary key,
  user_id uuid not null unique,
  email text not null unique
) on commit drop;
grant select on cnx_notification_test_users to authenticated;

insert into cnx_notification_test_users(role_name,user_id,email)
values
  ('owner',gen_random_uuid(),'cnx-notification-owner@example.invalid'),
  ('actor',gen_random_uuid(),'cnx-notification-actor@example.invalid'),
  ('outsider',gen_random_uuid(),'cnx-notification-outsider@example.invalid');

select lives_ok($$
  insert into auth.users(id,email,raw_user_meta_data)
  select user_id,email,jsonb_build_object('full_name',role_name,'college','CI College','branch','CSE')
  from cnx_notification_test_users
$$,'disposable notification test users can be provisioned');

create temporary table cnx_notification_test_refs (id uuid primary key) on commit drop;
grant select on cnx_notification_test_refs to authenticated;

with created as (
  insert into public.user_notifications(user_id,actor_id,notification_type,title,body,target_path,payload)
  select owner.user_id,actor.user_id,'system','Test notification','A notification used by the rollback-only RLS test.','/notifications','{}'::jsonb
  from cnx_notification_test_users owner
  cross join cnx_notification_test_users actor
  where owner.role_name='owner' and actor.role_name='actor'
  returning id
)
insert into cnx_notification_test_refs select id from created;

select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claims','{"role":"authenticated"}',true);
select set_config(
  'request.jwt.claim.sub',
  (select user_id::text from cnx_notification_test_users where role_name='owner'),
  true
);
set local role authenticated;

select is(
  (select count(*) from public.user_notifications where id=(select id from cnx_notification_test_refs)),
  1::bigint,
  'recipient can read their own notification'
);
select lives_ok(
  $$update public.user_notifications set read_at=now() where id=(select id from cnx_notification_test_refs) and read_at is null$$,
  'recipient can mark their notification as read without recursive RLS'
);
select throws_ok(
  $$update public.user_notifications set actor_id=auth.uid() where id=(select id from cnx_notification_test_refs)$$,
  'P0001',
  'Users may only mark their own notifications read or unread',
  'recipient cannot change notification actor or other protected content'
);
select ok(
  has_column_privilege('authenticated','public.user_notifications','read_at','UPDATE')
  and not has_column_privilege('authenticated','public.user_notifications','actor_id','UPDATE')
  and not has_column_privilege('authenticated','public.user_notifications','title','UPDATE'),
  'authenticated users receive UPDATE privilege only for read_at'
);

select set_config(
  'request.jwt.claim.sub',
  (select user_id::text from cnx_notification_test_users where role_name='outsider'),
  true
);
select is(
  (select count(*) from public.user_notifications where id=(select id from cnx_notification_test_refs)),
  0::bigint,
  'unrelated account cannot read another user notification'
);
select lives_ok(
  $$update public.user_notifications set read_at=null where id=(select id from cnx_notification_test_refs)$$,
  'unrelated account cannot update another user notification'
);

reset role;
select * from finish();
rollback;
