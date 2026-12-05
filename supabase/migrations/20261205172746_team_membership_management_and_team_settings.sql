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
  elsif tg_op='UPDATE' then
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
  end if;
  return coalesce(new,old);
end;
$body$;

create or replace function public.update_team_member_role(p_team_id uuid,p_user_id uuid,p_role text)
returns boolean language plpgsql security definer set search_path=''
as $body$
declare v_active_leaders integer;
begin
 if auth.uid() is null or not public.is_team_leader(p_team_id) then raise exception 'Only the team leader may update member roles'; end if;
 if p_role not in ('leader','member') then raise exception 'Invalid team role'; end if;
 if not exists(select 1 from public.team_members where team_id=p_team_id and user_id=p_user_id and status='active') then raise exception 'Active team member not found'; end if;
 if p_role='member' and exists(select 1 from public.team_members where team_id=p_team_id and user_id=p_user_id and member_role='leader') then
   select count(*) into v_active_leaders from public.team_members where team_id=p_team_id and status='active' and member_role='leader';
   if v_active_leaders<=1 then raise exception 'Transfer leadership before demoting the only leader'; end if;
 end if;
 update public.team_members set member_role=p_role where team_id=p_team_id and user_id=p_user_id;
 return true;
end;
$body$;
revoke all on function public.update_team_member_role(uuid,uuid,text) from public,anon;
grant execute on function public.update_team_member_role(uuid,uuid,text) to authenticated;

create or replace function public.transfer_team_leadership(p_team_id uuid,p_new_leader uuid)
returns boolean language plpgsql security definer set search_path=''
as $body$
begin
 if auth.uid() is null or not public.is_team_leader(p_team_id) then raise exception 'Only the team leader may transfer leadership'; end if;
 if not exists(select 1 from public.team_members where team_id=p_team_id and user_id=p_new_leader and status='active') then raise exception 'New leader must already be an active team member'; end if;
 update public.team_members set member_role='member' where team_id=p_team_id and user_id=auth.uid();
 update public.team_members set member_role='leader' where team_id=p_team_id and user_id=p_new_leader;
 update public.team_projects set created_by=p_new_leader where id=p_team_id;
 return true;
end;
$body$;
revoke all on function public.transfer_team_leadership(uuid,uuid) from public,anon;
grant execute on function public.transfer_team_leadership(uuid,uuid) to authenticated;