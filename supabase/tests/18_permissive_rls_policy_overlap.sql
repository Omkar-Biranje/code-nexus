begin;

select no_plan();

select is(
  (
    select count(*)::bigint
    from (
      select p.tablename, p.cmd, role_name
      from pg_policies p
      cross join lateral unnest(p.roles) as role_rows(role_name)
      where p.schemaname = 'public'
        and p.permissive = 'PERMISSIVE'
        and p.tablename in ('hackathons', 'organizer_members', 'student_skills', 'team_required_skills')
      group by p.tablename, p.cmd, role_name
      having count(*) > 1
    ) as duplicate_policy_groups
  ),
  0::bigint,
  'target tables have at most one permissive policy per action and role'
);

select ok(
  exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'hackathons'
      and policyname = 'hackathons_public_read_anon'
      and cmd = 'SELECT'
      and roles = array['anon']::name[]
  ),
  'anonymous users retain the public hackathon read policy'
);

select ok(
  exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'hackathons'
      and policyname = 'hackathons_authenticated_select'
      and cmd = 'SELECT'
      and roles = array['authenticated']::name[]
  ),
  'authenticated users retain the merged admin, organizer and public read access'
);

select ok(
  has_table_privilege('authenticated', 'public.student_skills', 'SELECT')
  and has_table_privilege('authenticated', 'public.team_required_skills', 'SELECT'),
  'authenticated roles retain read privileges for team and skill workflows'
);

select * from finish();
rollback;
