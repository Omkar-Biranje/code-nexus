-- Secure invitation delivery and acceptance for discoverable teammates.
begin;

-- Use a SECURITY DEFINER membership predicate so the team_projects policy
-- does not recurse through team_members row-level policies.
create or replace function public.is_team_visible_member(p_team_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $body$
  select exists (
    select 1 from public.team_members tm
    where tm.team_id = p_team_id
      and tm.user_id = auth.uid()
      and tm.status in ('active', 'invited')
  );
$body$;

revoke all on function public.is_team_visible_member(uuid) from public, anon;
grant execute on function public.is_team_visible_member(uuid) to authenticated;

-- Invitees may view only the team record to which they have a pending invite.
drop policy if exists team_projects_read_discoverable_or_member on public.team_projects;
create policy team_projects_read_discoverable_or_member on public.team_projects
for select to authenticated
using (
  visibility = 'discoverable'
  or created_by = (select auth.uid())
  or public.is_active_team_member(id)
  or public.is_team_visible_member(id)
);

-- The invitee may accept or decline only their own outstanding invitation.
-- Direct table updates remain blocked by RLS; the authenticated-only RPC below
-- performs this transition after checking invitation state and team capacity.
create or replace function public.guard_team_membership_writes()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $body$
begin
  if auth.role() = 'service_role' or public.is_admin(auth.uid()) then
    return coalesce(new, old);
  end if;

  if tg_op = 'INSERT' then
    if new.member_role = 'leader'
       and new.user_id = auth.uid()
       and exists (
         select 1 from public.team_projects tp
         where tp.id = new.team_id and tp.created_by = auth.uid()
       ) then
      return new;
    end if;

    if not public.is_team_leader(new.team_id)
       or new.member_role <> 'member'
       or new.status <> 'invited' then
      raise exception 'Only a team leader may invite a member';
    end if;
    return new;
  end if;

  if public.is_team_leader(old.team_id) then
    if new.team_id is distinct from old.team_id
       or new.user_id is distinct from old.user_id
       or new.created_at is distinct from old.created_at then
      raise exception 'Membership identity cannot be changed';
    end if;
    if new.member_role not in ('leader', 'member')
       or new.status not in ('invited', 'active', 'left', 'removed') then
      raise exception 'Invalid membership transition';
    end if;
    return new;
  end if;

  if old.user_id = auth.uid()
     and old.status = 'invited'
     and new.user_id = old.user_id
     and new.team_id = old.team_id
     and new.member_role = 'member'
     and new.status in ('active', 'removed') then
    return new;
  end if;

  if old.user_id = auth.uid()
     and new.user_id = old.user_id
     and new.team_id = old.team_id
     and new.member_role = 'member'
     and new.status = 'left' then
    return new;
  end if;

  raise exception 'Only the team leader or invited member can manage this membership';
end;
$body$;

revoke all on function public.guard_team_membership_writes() from public, anon, authenticated;
drop trigger if exists team_members_guard_writes on public.team_members;
create trigger team_members_guard_writes
before insert or update on public.team_members
for each row execute function public.guard_team_membership_writes();

create or replace function public.notify_team_invited_member()
returns trigger
language plpgsql
security definer
set search_path = ''
as $body$
declare
  v_team_name text;
begin
  if new.status = 'invited'
     and (tg_op = 'INSERT' or old.status is distinct from 'invited') then
    select tp.name into v_team_name
    from public.team_projects tp
    where tp.id = new.team_id;

    insert into public.user_notifications(
      user_id, actor_id, notification_type, title, body, target_path, payload
    )
    values (
      new.user_id,
      auth.uid(),
      'team_invite',
      'You have a team invitation',
      'You were invited to join ' || coalesce(v_team_name, 'a Code Nexus team') || '.',
      '/teams',
      jsonb_build_object('team_id', new.team_id)
    );
  end if;
  return new;
end;
$body$;

revoke all on function public.notify_team_invited_member() from public, anon, authenticated;
drop trigger if exists team_members_notify_invitee on public.team_members;
create trigger team_members_notify_invitee
after insert or update of status on public.team_members
for each row execute function public.notify_team_invited_member();

create or replace function public.respond_to_team_invite(
  p_team_id uuid,
  p_accept boolean
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $body$
declare
  v_user_id uuid := auth.uid();
  v_team public.team_projects%rowtype;
  v_invite public.team_members%rowtype;
  v_active_count integer;
  v_display_name text;
begin
  if v_user_id is null then
    raise exception 'Authentication is required';
  end if;

  -- Serialize accept operations for this team so the member limit cannot race.
  select * into v_team
  from public.team_projects
  where id = p_team_id
  for update;

  if not found then
    raise exception 'Team not found';
  end if;

  select * into v_invite
  from public.team_members
  where team_id = p_team_id
    and user_id = v_user_id
  for update;

  if not found or v_invite.status <> 'invited' then
    raise exception 'No pending invitation exists for this account';
  end if;

  if p_accept then
    if v_team.status in ('completed', 'archived') then
      raise exception 'This team is no longer accepting members';
    end if;

    select count(*) into v_active_count
    from public.team_members
    where team_id = p_team_id and status = 'active';

    if v_active_count >= v_team.max_members then
      raise exception 'This team is full';
    end if;

    update public.team_members
    set status = 'active', joined_at = now()
    where team_id = p_team_id and user_id = v_user_id;

    update public.user_notifications
    set read_at = coalesce(read_at, now())
    where user_id = v_user_id
      and notification_type = 'team_invite'
      and payload ->> 'team_id' = p_team_id::text;

    select display_name into v_display_name
    from public.student_profiles where user_id = v_user_id;

    insert into public.user_notifications(
      user_id, actor_id, notification_type, title, body, target_path, payload
    )
    select tm.user_id, v_user_id, 'system', 'Team invitation accepted',
      coalesce(v_display_name, 'A student') || ' accepted the invitation to ' || v_team.name || '.',
      '/workspace/' || p_team_id,
      jsonb_build_object('team_id', p_team_id, 'member_id', v_user_id)
    from public.team_members tm
    where tm.team_id = p_team_id
      and tm.member_role = 'leader'
      and tm.status = 'active';
  else
    update public.team_members
    set status = 'removed'
    where team_id = p_team_id and user_id = v_user_id;

    update public.user_notifications
    set read_at = coalesce(read_at, now())
    where user_id = v_user_id
      and notification_type = 'team_invite'
      and payload ->> 'team_id' = p_team_id::text;

    select display_name into v_display_name
    from public.student_profiles where user_id = v_user_id;

    insert into public.user_notifications(
      user_id, actor_id, notification_type, title, body, target_path, payload
    )
    select tm.user_id, v_user_id, 'system', 'Team invitation declined',
      coalesce(v_display_name, 'A student') || ' declined the invitation to ' || v_team.name || '.',
      '/workspace/' || p_team_id,
      jsonb_build_object('team_id', p_team_id, 'member_id', v_user_id)
    from public.team_members tm
    where tm.team_id = p_team_id
      and tm.member_role = 'leader'
      and tm.status = 'active';
  end if;

  return true;
end;
$body$;

revoke all on function public.respond_to_team_invite(uuid, boolean) from public, anon;
grant execute on function public.respond_to_team_invite(uuid, boolean) to authenticated;

commit;
