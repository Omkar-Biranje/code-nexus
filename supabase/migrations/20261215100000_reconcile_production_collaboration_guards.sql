-- Reconcile collaboration guards that were installed manually in staging
-- but were not represented by a versioned migration. This closes a production
-- drift gap and makes fresh-database CI exercise the same guard rails.
begin;

-- A join request is valid only for a discoverable, recruiting team. An invited
-- member cannot create a duplicate request because is_team_visible_member also
-- recognises pending invitations.
drop policy if exists team_join_requests_create_self on public.team_join_requests;
create policy team_join_requests_create_self
  on public.team_join_requests
  for insert
  to authenticated
  with check (
    applicant_id = (select auth.uid())
    and status = 'pending'
    and not public.is_team_visible_member(team_id)
    and exists (
      select 1
      from public.team_projects tp
      where tp.id = team_join_requests.team_id
        and tp.visibility = 'discoverable'
        and tp.status = 'recruiting'
    )
  );

-- Task identity and creator must never be rewritten by a task editor.
create or replace function public.guard_project_task_identity()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  if auth.role() = 'service_role' or public.is_admin(auth.uid()) then
    return new;
  end if;

  if new.id is distinct from old.id
     or new.team_id is distinct from old.team_id
     or new.created_by is distinct from old.created_by
     or new.created_at is distinct from old.created_at then
    raise exception 'Task identity and creator are immutable';
  end if;

  return new;
end;
$function$;

revoke all on function public.guard_project_task_identity() from public, anon, authenticated;
drop trigger if exists project_tasks_guard_identity on public.project_tasks;
create trigger project_tasks_guard_identity
before update on public.project_tasks
for each row execute function public.guard_project_task_identity();

-- Serialise invitation writes against the team row so concurrent invites
-- cannot reserve more seats than the team capacity.
create or replace function public.guard_team_invitation_capacity()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_max_members integer;
  v_team_status text;
  v_reserved_seats integer;
  v_creates_invitation boolean;
begin
  if auth.role() = 'service_role' or public.is_admin(auth.uid()) then
    return new;
  end if;

  if tg_op = 'INSERT' then
    v_creates_invitation := new.status = 'invited';
  else
    v_creates_invitation := new.status = 'invited' and old.status is distinct from 'invited';
  end if;

  if not v_creates_invitation then
    return new;
  end if;

  select tp.max_members, tp.status
  into v_max_members, v_team_status
  from public.team_projects tp
  where tp.id = new.team_id
  for update;

  if not found then
    raise exception 'Team not found';
  end if;

  if v_team_status in ('completed', 'archived') then
    raise exception 'Team is no longer accepting members';
  end if;

  select count(*)
  into v_reserved_seats
  from public.team_members tm
  where tm.team_id = new.team_id
    and tm.status in ('active', 'invited')
    and tm.user_id is distinct from new.user_id;

  if v_reserved_seats >= v_max_members then
    raise exception 'Invitation would exceed team capacity';
  end if;

  return new;
end;
$function$;

revoke all on function public.guard_team_invitation_capacity() from public, anon, authenticated;
drop trigger if exists team_members_guard_invitation_capacity on public.team_members;
create trigger team_members_guard_invitation_capacity
before insert or update on public.team_members
for each row execute function public.guard_team_invitation_capacity();

-- Auth triggers and client profile creation can race; serialise by user ID
-- and discard a duplicate row rather than surfacing a signup failure.
create or replace function public.skip_existing_student_profile_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(new.user_id::text, 0)
  );

  if exists (
    select 1
    from public.student_profiles as profile
    where profile.user_id = new.user_id
  ) then
    return null;
  end if;

  return new;
end;
$function$;

revoke all on function public.skip_existing_student_profile_insert() from public, anon, authenticated;
drop trigger if exists student_profiles_skip_duplicate_insert on public.student_profiles;
create trigger student_profiles_skip_duplicate_insert
before insert on public.student_profiles
for each row execute function public.skip_existing_student_profile_insert();

-- Only the validated join-request approval RPC may insert an active member.
-- The transaction-local capability binds that insertion to a pending request,
-- team and applicant; direct client writes cannot fabricate membership.
create or replace function public.guard_team_membership_writes()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $body$
declare
  v_approval_request text;
begin
  if auth.role() = 'service_role' or public.is_admin(auth.uid()) then
    return coalesce(new, old);
  end if;

  if tg_op = 'INSERT' then
    if new.member_role = 'leader'
       and new.user_id = auth.uid()
       and exists (
         select 1
         from public.team_projects tp
         where tp.id = new.team_id
           and tp.created_by = auth.uid()
       ) then
      return new;
    end if;

    v_approval_request := nullif(current_setting('code_nexus.join_request_approval', true), '');
    if current_user = 'postgres'
       and new.member_role = 'member'
       and new.status = 'active'
       and public.is_team_leader(new.team_id)
       and v_approval_request is not null
       and exists (
         select 1
         from public.team_join_requests jr
         where jr.id::text = v_approval_request
           and jr.team_id = new.team_id
           and jr.applicant_id = new.user_id
           and jr.status = 'pending'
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
  v_actor_id uuid := auth.uid();
  v_reserved_count integer;
begin
  if v_actor_id is null then
    raise exception 'Authentication required';
  end if;

  select *
  into v_request
  from public.team_join_requests
  where id = p_request_id;
  if not found then
    raise exception 'Join request not found';
  end if;

  if not public.is_team_leader(v_request.team_id) then
    raise exception 'Only the team leader can review requests';
  end if;

  select *
  into v_team
  from public.team_projects
  where id = v_request.team_id
  for update;
  if not found then
    raise exception 'Team not found';
  end if;
  if not public.is_team_leader(v_team.id) then
    raise exception 'Only the team leader can review requests';
  end if;

  select *
  into v_request
  from public.team_join_requests
  where id = p_request_id
  for update;
  if not found then
    raise exception 'Join request not found';
  end if;
  if v_request.status <> 'pending' then
    raise exception 'This request is already processed';
  end if;

  if p_accept then
    if v_team.status <> 'recruiting' or v_team.visibility <> 'discoverable' then
      raise exception 'This team is no longer accepting join requests';
    end if;
    if exists (
      select 1
      from public.team_members
      where team_id = v_team.id
        and user_id = v_request.applicant_id
        and status = 'active'
    ) then
      raise exception 'Applicant is already an active team member';
    end if;

    select count(*)
    into v_reserved_count
    from public.team_members
    where team_id = v_team.id
      and status in ('active', 'invited')
      and user_id is distinct from v_request.applicant_id;
    if v_reserved_count >= v_team.max_members then
      raise exception 'This team is already full';
    end if;

    perform set_config('code_nexus.join_request_approval', p_request_id::text, true);
    insert into public.team_members(team_id, user_id, member_role, status, joined_at)
    values (v_team.id, v_request.applicant_id, 'member', 'active', now())
    on conflict (team_id, user_id)
    do update set member_role = 'member', status = 'active', joined_at = now();
    perform set_config('code_nexus.join_request_approval', '', true);

    update public.team_join_requests
    set status = 'accepted', reviewed_by = v_actor_id, reviewed_at = now()
    where id = p_request_id;

    insert into public.user_notifications(
      user_id, actor_id, notification_type, title, body, target_path, payload
    )
    values (
      v_request.applicant_id, v_actor_id, 'join_accepted',
      'Your join request was accepted',
      'You are now a member of ' || v_team.name,
      '/workspace/' || v_team.id,
      jsonb_build_object('team_id', v_team.id)
    );
  else
    update public.team_join_requests
    set status = 'rejected', reviewed_by = v_actor_id, reviewed_at = now()
    where id = p_request_id;

    insert into public.user_notifications(
      user_id, actor_id, notification_type, title, body, target_path, payload
    )
    values (
      v_request.applicant_id, v_actor_id, 'join_rejected',
      'Your join request was not accepted',
      'The team ' || v_team.name || ' did not accept this request.',
      '/teams',
      jsonb_build_object('team_id', v_team.id)
    );
  end if;

  insert into public.user_notifications(
    user_id, actor_id, notification_type, title, body, target_path, payload
  )
  values (
    v_actor_id, v_request.applicant_id, 'system',
    case when p_accept then 'Team member added' else 'Join request declined' end,
    'You reviewed the request from ' ||
      (select coalesce(display_name, 'a student')
       from public.student_profiles
       where user_id = v_request.applicant_id),
    '/workspace/' || v_team.id,
    jsonb_build_object('team_id', v_team.id, 'request_id', p_request_id)
  );

  return true;
end;
$body$;

revoke all on function public.respond_to_team_join_request(uuid, boolean) from public, anon;
grant execute on function public.respond_to_team_join_request(uuid, boolean) to authenticated;

commit;
