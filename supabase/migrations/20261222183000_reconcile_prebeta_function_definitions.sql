-- Reconcile semantic function drift between the production and staging backends.
-- Tables, columns, constraints, triggers and RLS policies were already verified
-- identical on 22 December 2026. This migration aligns the remaining function
-- bodies without changing data or access policies.

begin;

create or replace function private.transfer_team_leadership(p_team_id uuid, p_new_leader uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null then
    raise exception 'Authentication is required';
  end if;

  perform 1
  from public.team_projects
  where id = p_team_id
  for update;
  if not found then
    raise exception 'Team not found';
  end if;

  if not public.is_team_leader(p_team_id) then
    raise exception 'Only the team leader may transfer leadership';
  end if;
  if p_new_leader = auth.uid() then
    raise exception 'Choose another active team member';
  end if;
  if not exists (
    select 1
    from public.team_members
    where team_id = p_team_id
      and user_id = p_new_leader
      and status = 'active'
  ) then
    raise exception 'New leader must already be an active team member';
  end if;

  update public.team_members
  set member_role = 'leader'
  where team_id = p_team_id and user_id = p_new_leader;
  update public.team_members
  set member_role = 'member'
  where team_id = p_team_id and user_id = auth.uid();
  update public.team_projects
  set created_by = p_new_leader
  where id = p_team_id;

  return true;
end;
$function$;

create or replace function private.update_hosted_event_registration_status(p_registration_id uuid, p_status text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_registration record;
  v_organizer_profile_id uuid;
  v_capacity integer;
  v_active integer;
begin
  if auth.uid() is null then
    raise exception 'Sign in is required';
  end if;
  if p_status not in ('accepted','rejected','cancelled') then
    raise exception 'Unsupported registration status';
  end if;

  select r.*, h.organizer_profile_id, h.registration_capacity
    into v_registration
  from public.event_registrations r
  join public.hackathons h on h.id = r.hackathon_id
  where r.id = p_registration_id
  for update of r, h;

  if not found then
    raise exception 'Registration not found';
  end if;

  if not (
    public.is_admin(auth.uid())
    or public.is_organizer_member(v_registration.organizer_profile_id, array['owner','admin'])
  ) then
    raise exception 'You do not have permission to manage this registration';
  end if;

  if v_registration.status not in ('registered','waitlisted','accepted') then
    raise exception 'This registration is no longer active';
  end if;

  if p_status = 'accepted' and v_registration.status = 'waitlisted' then
    select count(*)::integer into v_active
    from public.event_registrations r
    where r.hackathon_id = v_registration.hackathon_id
      and r.status in ('registered','accepted')
      and r.id <> p_registration_id;
    if v_registration.registration_capacity is not null
       and v_active >= v_registration.registration_capacity then
      raise exception 'The event is at capacity; waitlisted places are promoted automatically';
    end if;
  end if;

  update public.event_registrations
  set status = p_status, updated_at = now()
  where id = p_registration_id;

  if p_status in ('rejected','cancelled') then
    perform public.promote_event_waitlist(v_registration.hackathon_id);
  end if;

  return true;
end;
$function$;

create or replace function public.enqueue_hosted_event_reminders()
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_count integer := 0;
begin
  with due_reminders as (
    select
      r.id as registration_id,
      r.participant_user_id,
      h.id as hackathon_id,
      h.slug,
      h.title as event_title,
      'registration_deadline_24h'::text as reminder_type,
      h.registration_deadline as reminder_at
    from public.event_registrations r
    join public.hackathons h on h.id = r.hackathon_id
    where h.event_origin = 'hosted'
      and h.publication_status = 'published'
      and h.is_cancelled is distinct from true
      and r.status in ('registered','accepted')
      and h.registration_deadline >= now()
      and h.registration_deadline <= now() + interval '24 hours'

    union all

    select
      r.id,
      r.participant_user_id,
      h.id,
      h.slug,
      h.title,
      'event_start_24h'::text,
      h.event_start_at
    from public.event_registrations r
    join public.hackathons h on h.id = r.hackathon_id
    where h.event_origin = 'hosted'
      and h.publication_status = 'published'
      and h.is_cancelled is distinct from true
      and r.status in ('registered','accepted')
      and h.event_start_at >= now()
      and h.event_start_at <= now() + interval '24 hours'
  ),
  inserted as (
    insert into public.event_registration_reminders(registration_id,reminder_type)
    select registration_id,reminder_type
    from due_reminders
    on conflict (registration_id,reminder_type) do nothing
    returning registration_id,reminder_type
  ),
  notifications as (
    insert into public.user_notifications(
      user_id,notification_type,title,body,target_path,payload
    )
    select
      d.participant_user_id,
      'event_reminder',
      case d.reminder_type
        when 'registration_deadline_24h' then 'Registration closes in 24 hours'
        else 'Hackathon starts in 24 hours'
      end,
      case d.reminder_type
        when 'registration_deadline_24h' then
          d.event_title || ' closes for registration at ' ||
          to_char(d.reminder_at at time zone 'UTC','YYYY-MM-DD HH24:MI') ||
          ' UTC. Open Code Nexus to review the event.'
        else
          d.event_title || ' starts at ' ||
          to_char(d.reminder_at at time zone 'UTC','YYYY-MM-DD HH24:MI') ||
          ' UTC. Open Code Nexus to review the event details.'
      end,
      '/hackathons/' || d.hackathon_id::text,
      jsonb_build_object(
        'hackathon_id',d.hackathon_id,
        'registration_id',d.registration_id,
        'reminder_type',d.reminder_type,
        'reminder_at',d.reminder_at
      )
    from inserted i
    join due_reminders d
      on d.registration_id = i.registration_id
     and d.reminder_type = i.reminder_type
    returning id
  )
  select count(*)::integer into v_count from notifications;

  return v_count;
end;
$function$;

create or replace function public.notify_task_assignment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid;
begin
  v_actor := auth.uid();

  if new.owner_user_id is not null
     and new.owner_user_id is distinct from v_actor
     and (tg_op = 'INSERT' or new.owner_user_id is distinct from old.owner_user_id) then
    insert into public.user_notifications(
      user_id, actor_id, notification_type, title, body, target_path, payload
    )
    values(
      new.owner_user_id, v_actor, 'task_assigned', 'A task was assigned to you',
      new.title, '/workspace/' || new.team_id,
      jsonb_build_object('team_id', new.team_id, 'task_id', new.id)
    );
  end if;

  return new;
end;
$function$;

create or replace function public.notify_task_status_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid;
begin
  v_actor := auth.uid();

  if new.status is distinct from old.status then
    insert into public.user_notifications(
      user_id, actor_id, notification_type, title, body, target_path, payload
    )
    select
      tm.user_id, v_actor, 'task_updated', 'Project task updated',
      new.title || ' is now ' || replace(new.status, '_', ' '),
      '/workspace/' || new.team_id,
      jsonb_build_object('team_id', new.team_id, 'task_id', new.id)
    from public.team_members tm
    where tm.team_id = new.team_id
      and tm.status = 'active'
      and (v_actor is null or tm.user_id <> v_actor);
  end if;

  return new;
end;
$function$;

commit;
