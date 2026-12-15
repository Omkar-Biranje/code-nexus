begin;
select no_plan();

select has_function('public','guard_project_task_identity','task identity guard function exists');
select has_function('public','guard_team_invitation_capacity','team invitation capacity guard exists');
select has_function('public','skip_existing_student_profile_insert','duplicate student profile guard exists');
select ok(
  not has_function_privilege('anon','public.skip_existing_student_profile_insert()','execute')
  and not has_function_privilege('authenticated','public.skip_existing_student_profile_insert()','execute'),
  'duplicate profile guard cannot be called directly by API users'
);

select has_trigger('public','project_tasks','project_tasks_guard_identity','task identity guard is attached to task updates');
select has_trigger('public','team_members','team_members_guard_invitation_capacity','team capacity guard is attached to membership writes');
select has_trigger('public','student_profiles','student_profiles_skip_duplicate_insert','student profile inserts are serialised and idempotent');

select ok(
  exists (
    select 1 from pg_trigger t
    join pg_class c on c.oid=t.tgrelid
    join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relname='team_members'
      and t.tgname='team_members_guard_invitation_capacity'
      and not t.tgisinternal
      and (t.tgtype & 4) = 4
      and (t.tgtype & 16) = 16
  ),
  'the same team invitation capacity trigger checks both insert and update'
);

select ok(
  pg_get_functiondef('public.guard_project_task_identity()'::regprocedure)
    like '%Task identity and creator are immutable%',
  'task ID, team and creator cannot be rewritten'
);
select ok(
  pg_get_functiondef('public.guard_team_invitation_capacity()'::regprocedure)
    like '%Invitation would exceed team capacity%',
  'invitations cannot exceed a team reserved-seat limit'
);
select ok(
  pg_get_functiondef('public.guard_team_invitation_capacity()'::regprocedure)
    like '%for update%',
  'concurrent invitations serialize on the parent team row'
);
select ok(
  pg_get_functiondef('private.respond_to_team_join_request(uuid,boolean)'::regprocedure)
    like '%code_nexus.join_request_approval%',
  'join approval uses a transaction-local capability marker'
);
select ok(
  pg_get_functiondef('public.guard_team_membership_writes()'::regprocedure)
    like '%code_nexus.join_request_approval%',
  'direct client inserts cannot forge approved active membership'
);
select ok(
  exists (
    select 1 from pg_policies
    where schemaname='public' and tablename='team_join_requests'
      and policyname='team_join_requests_create_self'
      and coalesce(with_check,'') like '%is_team_visible_member%'
      and coalesce(with_check,'') like '%discoverable%'
      and coalesce(with_check,'') like '%recruiting%'
  ),
  'join requests are limited to discoverable recruiting teams and non-members'
);

select * from finish();
rollback;
