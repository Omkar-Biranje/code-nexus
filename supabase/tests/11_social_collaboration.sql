begin;

create temp table test_team_ids(id uuid primary key);
create temp table test_profile_ids(id uuid primary key);

select plan(15);

-- Social collaboration schema and least-privilege grants.
select has_table('public','student_profiles','student profile table exists');
select has_table('public','student_skills','student skills table exists');
select has_table('public','team_projects','team project table exists');
select has_table('public','team_members','team members table exists');
select has_table('public','team_join_requests','team join requests table exists');
select has_table('public','project_tasks','project task table exists');
select has_table('public','task_comments','task comments table exists');
select has_table('public','user_notifications','user notifications table exists');
select ok(not has_table_privilege('anon','public.student_profiles','select'),'anonymous cannot read student profiles');
select ok(not has_table_privilege('anon','public.team_projects','select'),'anonymous cannot read team projects');
select ok(not has_table_privilege('anon','public.project_tasks','select'),'anonymous cannot read team tasks');

-- RLS is enabled for every social table.
select ok((select bool_and(c.relrowsecurity) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname in ('student_profiles','student_skills','team_projects','team_members','team_required_skills','team_join_requests','project_tasks','task_comments','user_notifications','notification_preferences')),'RLS enabled on all social tables');

-- Server-side atomic team creation function is authenticated-only.
select ok(has_function_privilege('authenticated','public.create_team_with_requirements(text,text,text,uuid,smallint,jsonb)','execute'),'authenticated users can create teams through validated RPC');
select ok(not has_function_privilege('anon','public.create_team_with_requirements(text,text,text,uuid,smallint,jsonb)','execute'),'anonymous users cannot create teams');

-- The realtime publication carries team task and notification events.
select ok(exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='project_tasks'),'project task table is in realtime publication');
select * from finish();
rollback;
