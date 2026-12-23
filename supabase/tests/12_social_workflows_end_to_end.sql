begin;
select no_plan();

select has_function('public','notify_task_comment','task comment notification trigger function exists');
select ok(
  exists (
    select 1 from pg_trigger t
    join pg_class c on c.oid=t.tgrelid
    join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relname='task_comments'
      and t.tgname='task_comments_notify_task_stakeholders'
      and not t.tgisinternal
  ),
  'task comment notification trigger is installed'
);
select ok(
  not has_function_privilege('anon','public.notify_task_comment()','execute')
  and not has_function_privilege('authenticated','public.notify_task_comment()','execute'),
  'task comment notification trigger function cannot be called directly by clients'
);
select ok(
  pg_get_functiondef('public.enqueue_whatsapp_notification()'::regprocedure) like '%task_comment%',
  'task comment notifications are eligible for the consent-gated WhatsApp outbox'
);

create temporary table cnx_workflow_test_users (
  role_name text primary key,
  user_id uuid not null unique,
  email text not null unique
) on commit drop;
grant select on cnx_workflow_test_users to authenticated;

insert into cnx_workflow_test_users(role_name,user_id,email)
values
  ('leader',gen_random_uuid(),'cnx-flow-leader@example.invalid'),
  ('invitee',gen_random_uuid(),'cnx-flow-invitee@example.invalid'),
  ('applicant',gen_random_uuid(),'cnx-flow-applicant@example.invalid'),
  ('outsider',gen_random_uuid(),'cnx-flow-outsider@example.invalid');

-- Create disposable Auth identities. The real signup trigger provisions the
-- matching student profile and notification preferences. The test transaction
-- rolls back all four Auth users and every workflow record at the end.
select lives_ok($$
  insert into auth.users(id,email,raw_user_meta_data)
  select user_id,email,jsonb_build_object('full_name',role_name,'college','CI College','branch','CSE')
  from cnx_workflow_test_users
$$,'disposable authenticated test users can be provisioned');

select is(
  (select count(*) from public.student_profiles sp join cnx_workflow_test_users u on u.user_id=sp.user_id),
  4::bigint,
  'signup trigger creates a private student profile for each disposable test account'
);
select is(
  (select count(*) from public.notification_preferences np join cnx_workflow_test_users u on u.user_id=np.user_id),
  4::bigint,
  'signup trigger creates notification preferences for each test account'
);

select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claims','{"role":"authenticated"}',true);
set local role authenticated;

-- Leader creates a team with a real skill requirement through the production RPC.
select set_config(
  'request.jwt.claim.sub',
  (select user_id::text from cnx_workflow_test_users where role_name='leader'),
  true
);
select set_config(
  'test.workflow_team_id',
  public.create_team_with_requirements(
    'CI Workflow Team'::text,
    'Disposable team for end-to-end workflow checks.'::text,
    'Verify invitations, approvals, tasks and notifications.'::text,
    null::uuid,
    5::smallint,
    '[{"skill_name":"Python","min_proficiency":3,"importance":"required","role_name":"Backend"}]'::jsonb
  )::text,
  true
);
select is(
  (select count(*) from public.team_required_skills where team_id=current_setting('test.workflow_team_id')::uuid and skill_name='Python' and min_proficiency=3),
  1::bigint,
  'team creation persists the required skill and proficiency through its RPC'
);
select is(
  (select count(*) from public.team_members where team_id=current_setting('test.workflow_team_id')::uuid and user_id=(select user_id from cnx_workflow_test_users where role_name='leader') and member_role='leader' and status='active'),
  1::bigint,
  'team creator becomes the active team leader'
);

-- Leader sends an invitation; the member receives an in-app notification.
insert into public.team_members(team_id,user_id,member_role,status)
select current_setting('test.workflow_team_id')::uuid,user_id,'member','invited'
from cnx_workflow_test_users where role_name='invitee';

select throws_ok(
  $$
    insert into public.team_members(team_id,user_id,member_role,status)
    values (
      current_setting('test.workflow_team_id')::uuid,
      (select user_id from cnx_workflow_test_users where role_name='outsider'),
      'member',
      'active'
    )
  $$,
  'P0001',
  'Only a team leader may invite a member',
  'team leaders cannot directly create active memberships outside the join-approval flow'
);

select set_config(
  'request.jwt.claim.sub',
  (select user_id::text from cnx_workflow_test_users where role_name='invitee'),
  true
);

select is(
  (select count(*) from public.user_notifications where user_id=(select user_id from cnx_workflow_test_users where role_name='invitee') and notification_type='team_invite' and payload->>'team_id'=current_setting('test.workflow_team_id')),
  1::bigint,
  'inviting a member creates one invitation notification'
);

-- Invitee accepts through the production RPC.
select set_config(
  'request.jwt.claim.sub',
  (select user_id::text from cnx_workflow_test_users where role_name='invitee'),
  true
);
select lives_ok(
  $$select public.respond_to_team_invite(current_setting('test.workflow_team_id')::uuid,true)$$,
  'invitee can accept their own team invitation'
);
select is(
  (select status from public.team_members where team_id=current_setting('test.workflow_team_id')::uuid and user_id=(select user_id from cnx_workflow_test_users where role_name='invitee')),
  'active',
  'accepted invitation activates team membership'
);

-- A third account requests to join; leader approves through the production RPC.
select set_config(
  'request.jwt.claim.sub',
  (select user_id::text from cnx_workflow_test_users where role_name='applicant'),
  true
);
insert into public.team_join_requests(team_id,applicant_id,message)
select current_setting('test.workflow_team_id')::uuid,user_id,'CI test join request'
from cnx_workflow_test_users where role_name='applicant';
select set_config(
  'test.workflow_request_id',
  (select id::text from public.team_join_requests where team_id=current_setting('test.workflow_team_id')::uuid and applicant_id=(select user_id from cnx_workflow_test_users where role_name='applicant')),
  true
);
select set_config(
  'request.jwt.claim.sub',
  (select user_id::text from cnx_workflow_test_users where role_name='leader'),
  true
);

select is(
  (select count(*) from public.user_notifications where user_id=(select user_id from cnx_workflow_test_users where role_name='leader') and notification_type='join_request' and payload->>'request_id'=current_setting('test.workflow_request_id')),
  1::bigint,
  'new join request creates a leader notification'
);

select lives_ok(
  $$select public.respond_to_team_join_request(current_setting('test.workflow_request_id')::uuid,true)$$,
  'team leader can approve a pending join request'
);
select is(
  (select status from public.team_join_requests where id=current_setting('test.workflow_request_id')::uuid),
  'accepted',
  'join request history records accepted status'
);
select is(
  (select count(*) from public.team_members where team_id=current_setting('test.workflow_team_id')::uuid and user_id=(select user_id from cnx_workflow_test_users where role_name='applicant') and status='active'),
  1::bigint,
  'approved applicant becomes an active team member'
);
select set_config(
  'request.jwt.claim.sub',
  (select user_id::text from cnx_workflow_test_users where role_name='applicant'),
  true
);
select is(
  (select count(*) from public.user_notifications where user_id=(select user_id from cnx_workflow_test_users where role_name='applicant') and notification_type='join_accepted' and payload->>'team_id'=current_setting('test.workflow_team_id')),
  1::bigint,
  'approved applicant receives an acceptance notification'
);

-- A separate applicant can withdraw their own pending request. The withdrawn
-- row remains in history, and the partial unique index permits a new request.
select set_config(
  'request.jwt.claim.sub',
  (select user_id::text from cnx_workflow_test_users where role_name='outsider'),
  true
);
insert into public.team_join_requests(team_id,applicant_id,message)
select current_setting('test.workflow_team_id')::uuid,user_id,'CI withdrawal regression'
from cnx_workflow_test_users where role_name='outsider';
select set_config(
  'test.workflow_withdraw_request_id',
  (select id::text from public.team_join_requests
   where team_id=current_setting('test.workflow_team_id')::uuid
     and applicant_id=(select user_id from cnx_workflow_test_users where role_name='outsider')
     and status='pending'),
  true
);
select is(
  (select status from public.team_join_requests where id=current_setting('test.workflow_withdraw_request_id')::uuid),
  'pending',
  'applicant request starts in pending state before withdrawal'
);
select lives_ok(
  $update public.team_join_requests
    set status='cancelled'
    where id=current_setting('test.workflow_withdraw_request_id')::uuid
      and applicant_id=auth.uid()
      and status='pending'$,
  'applicant can withdraw their own pending join request'
);
select is(
  (select status from public.team_join_requests where id=current_setting('test.workflow_withdraw_request_id')::uuid),
  'cancelled',
  'withdrawal persists cancelled status in request history'
);
select ok(
  (select reviewed_by is null and reviewed_at is null
   from public.team_join_requests
   where id=current_setting('test.workflow_withdraw_request_id')::uuid),
  'withdrawal does not record a leader review'
);

-- A cancelled request does not block a later application from the same user.
insert into public.team_join_requests(team_id,applicant_id,message)
select current_setting('test.workflow_team_id')::uuid,user_id,'CI re-application after withdrawal'
from cnx_workflow_test_users where role_name='outsider';
select is(
  (select count(*) from public.team_join_requests
   where team_id=current_setting('test.workflow_team_id')::uuid
     and applicant_id=(select user_id from cnx_workflow_test_users where role_name='outsider')
     and status='pending'),
  1::bigint,
  'applicant can submit a fresh request after withdrawing the previous one'
);
update public.team_join_requests
set status='cancelled'
where team_id=current_setting('test.workflow_team_id')::uuid
  and applicant_id=(select user_id from cnx_workflow_test_users where role_name='outsider')
  and status='pending';
select is(
  (select count(*) from public.team_join_requests
   where team_id=current_setting('test.workflow_team_id')::uuid
     and applicant_id=(select user_id from cnx_workflow_test_users where role_name='outsider')
     and status='pending'),
  0::bigint,
  're-applied request can also be withdrawn and leaves no pending row'
);

-- Leader creates a task and assigns it to the invited/accepted member.
select set_config(
  'request.jwt.claim.sub',
  (select user_id::text from cnx_workflow_test_users where role_name='leader'),
  true
);
select set_config('test.workflow_task_id', gen_random_uuid()::text, true);
insert into public.project_tasks(id,team_id,title,description,owner_user_id,created_by,priority)
values (
  current_setting('test.workflow_task_id')::uuid,
  current_setting('test.workflow_team_id')::uuid,
  'CI workflow task',
  'Check task creation, assignment, status and comment notifications.',
  (select user_id from cnx_workflow_test_users where role_name='invitee'),
  (select user_id from cnx_workflow_test_users where role_name='leader'),
  'high'
);

select set_config(
  'request.jwt.claim.sub',
  (select user_id::text from cnx_workflow_test_users where role_name='invitee'),
  true
);
select is(
  (select count(*) from public.user_notifications where user_id=(select user_id from cnx_workflow_test_users where role_name='invitee') and notification_type='task_assigned' and payload->>'task_id'=current_setting('test.workflow_task_id')),
  1::bigint,
  'assigning a task sends one notification to the assignee'
);

-- The assignee updates status and posts a comment. Other task stakeholders
-- receive notifications, while the comment author does not notify themselves.
select set_config(
  'request.jwt.claim.sub',
  (select user_id::text from cnx_workflow_test_users where role_name='invitee'),
  true
);
select lives_ok(
  $$update public.project_tasks set status='in_progress' where id=current_setting('test.workflow_task_id')::uuid$$,
  'active assignee can update task status'
);
select lives_ok(
  $$insert into public.task_comments(task_id,author_id,body) values (current_setting('test.workflow_task_id')::uuid,auth.uid(),'CI workflow comment')$$,
  'active team member can comment on a task'
);
select set_config(
  'request.jwt.claim.sub',
  (select user_id::text from cnx_workflow_test_users where role_name='leader'),
  true
);
select is(
  (select count(*) from public.user_notifications where user_id=(select user_id from cnx_workflow_test_users where role_name='leader') and notification_type='task_updated' and payload->>'task_id'=current_setting('test.workflow_task_id')),
  1::bigint,
  'task status change notifies other active team members'
);
select is(
  (select count(*) from public.user_notifications where user_id=(select user_id from cnx_workflow_test_users where role_name='leader') and notification_type='task_comment' and payload->>'task_id'=current_setting('test.workflow_task_id')),
  1::bigint,
  'task comment notifies the task creator'
);
select set_config(
  'request.jwt.claim.sub',
  (select user_id::text from cnx_workflow_test_users where role_name='invitee'),
  true
);
select is(
  (select count(*) from public.user_notifications where user_id=(select user_id from cnx_workflow_test_users where role_name='invitee') and notification_type='task_comment' and payload->>'task_id'=current_setting('test.workflow_task_id')),
  0::bigint,
  'task comment author is not notified about their own comment'
);

-- An unrelated signed-in account cannot read or update this private task,
-- its comments, or other users' notifications.
select set_config(
  'request.jwt.claim.sub',
  (select user_id::text from cnx_workflow_test_users where role_name='outsider'),
  true
);
select is(
  (select count(*) from public.project_tasks where id=current_setting('test.workflow_task_id')::uuid),
  0::bigint,
  'unrelated account cannot read another team task'
);
select is(
  (select count(*) from public.task_comments where task_id=current_setting('test.workflow_task_id')::uuid),
  0::bigint,
  'unrelated account cannot read another team task comments'
);
select is(
  (select count(*) from public.user_notifications where user_id<>(select user_id from cnx_workflow_test_users where role_name='outsider')),
  0::bigint,
  'unrelated account cannot read another users notifications'
);
update public.project_tasks
set status='done'
where id=current_setting('test.workflow_task_id')::uuid;

select set_config(
  'request.jwt.claim.sub',
  (select user_id::text from cnx_workflow_test_users where role_name='leader'),
  true
);
select is(
  (select status from public.project_tasks where id=current_setting('test.workflow_task_id')::uuid),
  'in_progress',
  'unrelated account cannot update another team task'
);

-- WhatsApp remains opt-in only: disposable users have WhatsApp disabled, so
-- workflow notifications do not enqueue outbound messages.
reset role;
select is(
  (select count(*) from public.whatsapp_notification_outbox o join public.user_notifications n on n.id=o.notification_id where n.payload->>'team_id'=current_setting('test.workflow_team_id')),
  0::bigint,
  'in-app workflow notifications do not send WhatsApp without verified opt-in'
);

select * from finish();
rollback;
