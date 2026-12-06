create or replace function public.create_team_with_requirements(
  p_name text,
  p_description text,
  p_goal text,
  p_hackathon_id uuid,
  p_max_members smallint,
  p_required_skills jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $body$
declare
  v_user_id uuid := auth.uid();
  v_team_id uuid;
  v_skill jsonb;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;
  if char_length(btrim(p_name)) < 2 or char_length(p_name) > 100 then
    raise exception 'Team name must be between 2 and 100 characters';
  end if;
  if p_max_members < 2 or p_max_members > 20 then
    raise exception 'Team size must be between 2 and 20';
  end if;
  if jsonb_typeof(coalesce(p_required_skills, '[]'::jsonb)) <> 'array' then
    raise exception 'Required skills must be a JSON array';
  end if;

  insert into public.team_projects(name, description, goal, hackathon_id, created_by, max_members)
  values (btrim(p_name), coalesce(p_description,''), nullif(btrim(coalesce(p_goal,'')),''), p_hackathon_id, v_user_id, p_max_members)
  returning id into v_team_id;

  insert into public.team_members(team_id,user_id,member_role,status,joined_at)
  values(v_team_id,v_user_id,'leader','active',now());

  for v_skill in select value from jsonb_array_elements(coalesce(p_required_skills, '[]'::jsonb))
  loop
    if nullif(btrim(v_skill->>'skill_name'),'') is null then
      raise exception 'Every required skill needs a name';
    end if;
    insert into public.team_required_skills(team_id,skill_name,min_proficiency,importance,role_name)
    values(
      v_team_id,
      btrim(v_skill->>'skill_name'),
      least(5,greatest(1,coalesce((v_skill->>'min_proficiency')::int,2))),
      case when v_skill->>'importance' = 'preferred' then 'preferred' else 'required' end,
      nullif(btrim(coalesce(v_skill->>'role_name','')),'')
    );
  end loop;
  return v_team_id;
end;
$body$;

revoke all on function public.create_team_with_requirements(text,text,text,uuid,smallint,jsonb) from public,anon;
grant execute on function public.create_team_with_requirements(text,text,text,uuid,smallint,jsonb) to authenticated;

create or replace function public.respond_to_team_join_request(
  p_request_id uuid,
  p_accept boolean
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $body$
declare
  v_request public.team_join_requests%rowtype;
  v_team public.team_projects%rowtype;
  v_user_id uuid := auth.uid();
  v_active_count integer;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  select * into v_request from public.team_join_requests where id=p_request_id for update;
  if not found then raise exception 'Join request not found'; end if;
  if not public.is_team_leader(v_request.team_id) then raise exception 'Only the team leader can review requests'; end if;
  if v_request.status <> 'pending' then raise exception 'This request has already been reviewed'; end if;

  select * into v_team from public.team_projects where id=v_request.team_id for update;
  if p_accept then
    select count(*) into v_active_count from public.team_members
      where team_id=v_request.team_id and status='active';
    if v_active_count >= v_team.max_members then raise exception 'This team is already full'; end if;

    insert into public.team_members(team_id,user_id,member_role,status,joined_at)
    values(v_request.team_id,v_request.applicant_id,'member','active',now())
    on conflict (team_id,user_id) do update set status='active',member_role='member',joined_at=now();

    update public.team_join_requests set status='accepted',reviewed_by=v_user_id,reviewed_at=now()
    where id=p_request_id;
    insert into public.user_notifications(user_id,actor_id,notification_type,title,body,target_path,payload)
    values(v_request.applicant_id,v_user_id,'join_accepted','Your join request was accepted',
      'You are now a member of '||v_team.name,'/workspace/'||v_team.id,jsonb_build_object('team_id',v_team.id));
  else
    update public.team_join_requests set status='rejected',reviewed_by=v_user_id,reviewed_at=now()
    where id=p_request_id;
    insert into public.user_notifications(user_id,actor_id,notification_type,title,body,target_path,payload)
    values(v_request.applicant_id,v_user_id,'join_rejected','Your join request was not accepted',
      'The team '||v_team.name||' did not accept this request.','/teams',jsonb_build_object('team_id',v_team.id));
  end if;
  return true;
end;
$body$;

revoke all on function public.respond_to_team_join_request(uuid,boolean) from public,anon;
grant execute on function public.respond_to_team_join_request(uuid,boolean) to authenticated;

create or replace function public.notify_team_join_request()
returns trigger language plpgsql security definer set search_path=''
as $body$
declare
  v_team public.team_projects%rowtype;
begin
  select * into v_team from public.team_projects where id=new.team_id;
  insert into public.user_notifications(user_id,actor_id,notification_type,title,body,target_path,payload)
  select tm.user_id,new.applicant_id,'join_request','New team join request',
    (select display_name from public.student_profiles where user_id=new.applicant_id)||' wants to join '||v_team.name,
    '/workspace/'||v_team.id,jsonb_build_object('team_id',v_team.id,'request_id',new.id)
  from public.team_members tm where tm.team_id=new.team_id and tm.member_role='leader' and tm.status='active';
  return new;
end;
$body$;

revoke all on function public.notify_team_join_request() from public,anon,authenticated;
drop trigger if exists team_join_requests_notify_leader on public.team_join_requests;
create trigger team_join_requests_notify_leader after insert on public.team_join_requests
for each row execute function public.notify_team_join_request();

create or replace function public.notify_task_assignment()
returns trigger language plpgsql security definer set search_path=''
as $body$
begin
  if new.owner_user_id is not null
     and (tg_op = 'INSERT' or new.owner_user_id is distinct from old.owner_user_id) then
    insert into public.user_notifications(user_id,actor_id,notification_type,title,body,target_path,payload)
    values(new.owner_user_id,new.created_by,'task_assigned','A task was assigned to you',
      new.title,'/workspace/'||new.team_id,jsonb_build_object('team_id',new.team_id,'task_id',new.id));
  end if;
  return new;
end;
$body$;

revoke all on function public.notify_task_assignment() from public,anon,authenticated;
drop trigger if exists project_tasks_notify_assignment on public.project_tasks;
create trigger project_tasks_notify_assignment after insert or update of owner_user_id on public.project_tasks
for each row execute function public.notify_task_assignment();

create or replace function public.notify_task_status_change()
returns trigger language plpgsql security definer set search_path=''
as $body$
begin
  if new.status is distinct from old.status then
    insert into public.user_notifications(user_id,actor_id,notification_type,title,body,target_path,payload)
    select tm.user_id,new.created_by,'task_updated','Project task updated',new.title||' is now '||replace(new.status,'_',' '),
      '/workspace/'||new.team_id,jsonb_build_object('team_id',new.team_id,'task_id',new.id)
    from public.team_members tm
    where tm.team_id=new.team_id and tm.status='active' and tm.user_id <> auth.uid();
  end if;
  return new;
end;
$body$;

revoke all on function public.notify_task_status_change() from public,anon,authenticated;
drop trigger if exists project_tasks_notify_status on public.project_tasks;
create trigger project_tasks_notify_status after update of status on public.project_tasks
for each row execute function public.notify_task_status_change();

-- Only the service role or explicit admin can bypass provider-controlled WhatsApp guards.
