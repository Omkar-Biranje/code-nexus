alter table public.team_projects replica identity full;
alter table public.team_members replica identity full;
alter table public.team_required_skills replica identity full;
alter table public.team_join_requests replica identity full;
alter table public.project_tasks replica identity full;
alter table public.task_comments replica identity full;
alter table public.user_notifications replica identity full;

do $body$
declare v_table text;
begin
 foreach v_table in array array['team_projects','team_members','team_required_skills','team_join_requests','project_tasks','task_comments','user_notifications']
 loop
   if not exists (
     select 1 from pg_publication_tables
     where pubname='supabase_realtime' and schemaname='public' and tablename=v_table
   ) then
     execute format('alter publication supabase_realtime add table public.%I',v_table);
   end if;
 end loop;
end
$body$;