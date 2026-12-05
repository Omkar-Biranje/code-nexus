-- Prevent public invite flows from inserting arbitrary membership and
-- use atomic join-request review with notifications.
create or replace function public.respond_to_team_join_request(
  p_request_id uuid, p_accept boolean
)
returns boolean
language plpgsql
security definer
set search_path=''
as $body$
declare
  v_request public.team_join_requests%rowtype;
  v_team public.team_projects%rowtype;
  v_user_id uuid := auth.uid();
  v_count integer;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  select * into v_request from public.team_join_requests where id=p_request_id for update;
  if not found then raise exception 'Join request not found'; end if;
  if not public.is_team_leader(v_request.team_id) then raise exception 'Only the team leader can review requests'; end if;
  if v_request.status <> 'pending' then raise exception 'Request is already processed'; end if;
  select * into v_team from public.team_projects where id=v_request.team_id for update;

  if p_accept then
    select count(*) into v_count from public.team_members where team_id=v_team.id and status='active';
    if v_count >= v_team.max_members then raise exception 'This team is already full'; end if;
    insert into public.team_members(team_id,user_id,member_role,status,joined_at)
    values(v_team.id,v_request.applicant_id,'member','active',now())
    on conflict(team_id,user_id) do update set member_role='member',status='active',joined_at=now();
    update public.team_join_requests set status='accepted',reviewed_by=v_user_id,reviewed_at=now() where id=p_request_id;
    insert into public.user_notifications(user_id,actor_id,notification_type,title,body,target_path,payload)
    values(v_request.applicant_id,v_user_id,'join_accepted','Your join request was accepted','You are now a member of '||v_team.name,'/workspace/'||v_team.id,jsonb_build_object('team_id',v_team.id));
  else
    update public.team_join_requests set status='rejected',reviewed_by=v_user_id,reviewed_at=now() where id=p_request_id;
    insert into public.user_notifications(user_id,actor_id,notification_type,title,body,target_path,payload)
    values(v_request.applicant_id,v_user_id,'join_rejected','Your join request was declined','The team '||v_team.name||' did not accept this request.','/teams',jsonb_build_object('team_id',v_team.id));
  end if;

  insert into public.user_notifications(user_id,actor_id,notification_type,title,body,target_path,payload)
  values(v_user_id,v_request.applicant_id,'system',
    case when p_accept then 'Team member added' else 'Join request declined' end,
    'You reviewed a join request for '||v_team.name,'/workspace/'||v_team.id,
    jsonb_build_object('team_id',v_team.id,'request_id',p_request_id));
  return true;
end;
$body$;

revoke all on function public.respond_to_team_join_request(uuid,boolean) from public,anon;
grant execute on function public.respond_to_team_join_request(uuid,boolean) to authenticated;

create or replace function public.guard_team_membership_writes()
returns trigger language plpgsql security invoker set search_path=public
as $body$
begin
  if auth.role()='service_role' or public.is_admin(auth.uid()) then return coalesce(new,old); end if;
  if tg_op='INSERT' then
    if new.member_role='leader' and new.user_id=auth.uid()
       and exists(select 1 from public.team_projects tp where tp.id=new.team_id and tp.created_by=auth.uid()) then
      return new;
    end if;
    if not public.is_team_leader(new.team_id) or new.member_role<>'member' or new.status<>'invited' then
      raise exception 'Only a team leader may invite a member';
    end if;
    return new;
  end if;
  if public.is_team_leader(old.team_id) then
    if new.team_id is distinct from old.team_id or new.user_id is distinct from old.user_id
       or new.created_at is distinct from old.created_at then
      raise exception 'Membership identity cannot be changed';
    end if;
    if new.member_role not in ('leader','member') or new.status not in ('invited','active','left','removed') then
      raise exception 'Invalid membership transition';
    end if;
  elsif old.user_id=auth.uid() and new.user_id=old.user_id and new.team_id=old.team_id
       and new.member_role='member' and new.status='left' then
    return new;
  else
    raise exception 'Only the team leader can manage membership';
  end if;
  return new;
end;
$body$;

revoke all on function public.guard_team_membership_writes() from public,anon,authenticated;
drop trigger if exists team_members_guard_writes on public.team_members;
create trigger team_members_guard_writes before insert or update on public.team_members
for each row execute function public.guard_team_membership_writes();

create or replace function public.guard_team_join_request_updates()
returns trigger language plpgsql security invoker set search_path=public
as $body$
begin
  if auth.role()='service_role' or public.is_admin(auth.uid()) then return new; end if;
  if new.id is distinct from old.id or new.team_id is distinct from old.team_id
    or new.applicant_id is distinct from old.applicant_id or new.message is distinct from old.message
    or new.created_at is distinct from old.created_at then
    raise exception 'Join request identity and message cannot be changed';
  end if;
  if old.applicant_id=auth.uid() then
    if new.status<>'cancelled' or new.reviewed_by is not null or new.reviewed_at is not null then
      raise exception 'Applicants may only cancel their own pending request';
    end if;
  elsif public.is_team_leader(old.team_id) then
    if new.status not in ('accepted','rejected') or new.reviewed_by is distinct from auth.uid() then
      raise exception 'Leaders may only accept or reject requests';
    end if;
  else
    raise exception 'Not authorized to update join request';
  end if;
  return new;
end;
$body$;

revoke all on function public.guard_team_join_request_updates() from public,anon,authenticated;
drop trigger if exists team_join_requests_guard_updates on public.team_join_requests;
create trigger team_join_requests_guard_updates before update on public.team_join_requests
for each row execute function public.guard_team_join_request_updates();

-- Restrict browser updates to notification read state only.
create or replace function public.guard_user_notification_read_only()
returns trigger language plpgsql security invoker set search_path=public
as $body$
begin
  if auth.role()<>'service_role' and not public.is_admin(auth.uid()) and (
    new.user_id is distinct from old.user_id or new.actor_id is distinct from old.actor_id
    or new.notification_type is distinct from old.notification_type or new.title is distinct from old.title
    or new.body is distinct from old.body or new.target_path is distinct from old.target_path
    or new.payload is distinct from old.payload or new.created_at is distinct from old.created_at
  ) then raise exception 'Only read state can be changed by the recipient'; end if;
  return new;
end;
$body$;
revoke all on function public.guard_user_notification_read_only() from public,anon,authenticated;
drop trigger if exists user_notifications_guard_read_only on public.user_notifications;
create trigger user_notifications_guard_read_only before update on public.user_notifications
for each row execute function public.guard_user_notification_read_only();

-- Enforce membership for all task mutations. Owners must remain team members.
drop policy if exists project_tasks_update_team on public.project_tasks;
create policy project_tasks_update_team on public.project_tasks
for update to authenticated
using(public.is_active_team_member(team_id))
with check(
  public.is_active_team_member(team_id)
  and (owner_user_id is null or exists(
    select 1 from public.team_members tm where tm.team_id=project_tasks.team_id
    and tm.user_id=project_tasks.owner_user_id and tm.status='active'
  ))
);
drop policy if exists project_tasks_delete_leader_or_creator on public.project_tasks;
create policy project_tasks_delete_leader_or_creator on public.project_tasks
for delete to authenticated
using(public.is_team_leader(team_id) or (created_by=auth.uid() and public.is_active_team_member(team_id)));

-- Request cancellation and leader response are only accepted from pending rows.
drop policy if exists team_join_requests_update_applicant_cancel_or_leader_review on public.team_join_requests;
create policy team_join_requests_update_applicant_cancel_or_leader_review on public.team_join_requests
for update to authenticated
using(status='pending' and (applicant_id=auth.uid() or public.is_team_leader(team_id)))
with check(
  (applicant_id=auth.uid() and status='cancelled' and reviewed_by is null)
  or (public.is_team_leader(team_id) and status in ('accepted','rejected') and reviewed_by=auth.uid())
);
