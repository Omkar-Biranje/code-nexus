-- Hosted-event registration, organiser announcements, and consent-gated notification fan-out.
begin;

create table if not exists public.event_registrations (
  id uuid primary key default gen_random_uuid(),
  hackathon_id uuid not null references public.hackathons(id) on delete cascade,
  participant_user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'registered'
    check (status in ('registered','waitlisted','accepted','rejected','cancelled','withdrawn')),
  team_name text check (team_name is null or char_length(btrim(team_name)) between 2 and 80),
  participant_note text check (participant_note is null or char_length(participant_note) <= 500),
  share_profile_consent boolean not null default false,
  registered_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists event_registrations_one_active_per_user_idx
  on public.event_registrations(hackathon_id, participant_user_id)
  where status in ('registered','waitlisted','accepted');
create index if not exists event_registrations_event_status_idx
  on public.event_registrations(hackathon_id, status, registered_at);
create index if not exists event_registrations_participant_idx
  on public.event_registrations(participant_user_id, registered_at desc);

create table if not exists public.event_announcements (
  id uuid primary key default gen_random_uuid(),
  hackathon_id uuid not null references public.hackathons(id) on delete cascade,
  created_by uuid not null references auth.users(id) on delete restrict,
  title text not null check (char_length(btrim(title)) between 3 and 160),
  body text not null check (char_length(btrim(body)) between 3 and 600),
  published_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists event_announcements_event_idx
  on public.event_announcements(hackathon_id, published_at desc);

alter table public.event_registrations enable row level security;
alter table public.event_announcements enable row level security;
revoke all on table public.event_registrations from public, anon, authenticated;
revoke all on table public.event_announcements from public, anon, authenticated;
grant select on table public.event_registrations to authenticated;
grant select on table public.event_announcements to authenticated;

create policy event_registrations_read_participant_or_organizer
  on public.event_registrations for select to authenticated
  using (participant_user_id = (select auth.uid()) or public.can_manage_hackathon(hackathon_id));

create or replace function public.can_read_event_announcement(p_hackathon_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $function$
  select public.can_manage_hackathon(p_hackathon_id)
    or exists (
      select 1 from public.event_registrations r
      where r.hackathon_id = p_hackathon_id
        and r.participant_user_id = auth.uid()
        and r.status in ('registered','waitlisted','accepted')
    );
$function$;
revoke all on function public.can_read_event_announcement(uuid) from public, anon;
grant execute on function public.can_read_event_announcement(uuid) to authenticated;

create policy event_announcements_read_participants_or_organizers
  on public.event_announcements for select to authenticated
  using (public.can_read_event_announcement(hackathon_id));

create policy student_profiles_read_registered_event_participants
  on public.student_profiles for select to authenticated
  using (
    exists (
      select 1 from public.event_registrations r
      where r.participant_user_id = student_profiles.user_id
        and r.share_profile_consent is true
        and r.status in ('registered','waitlisted','accepted')
        and public.can_manage_hackathon(r.hackathon_id)
    )
  );

create or replace function public.notify_event_registration_change()
returns trigger language plpgsql security definer set search_path = ''
as $function$
declare v_type text; v_title text; v_body text;
begin
  if tg_op = 'INSERT' then
    if new.status = 'waitlisted' then
      v_type := 'event_registration_waitlisted';
      v_title := 'You are on the waitlist';
      v_body := 'Your registration was added to the event waitlist. We will notify you if a place becomes available.';
    else
      v_type := 'event_registration_confirmed';
      v_title := 'Registration confirmed';
      v_body := 'Your registration for this Code Nexus hackathon is confirmed.';
    end if;
  elsif new.status is distinct from old.status then
    v_type := 'event_registration_status';
    v_title := case new.status
      when 'accepted' then 'Your registration was accepted'
      when 'rejected' then 'Registration update'
      when 'cancelled' then 'Your registration was cancelled'
      when 'registered' then 'A place is available — you are registered'
      when 'waitlisted' then 'You are on the waitlist'
      else 'Registration status updated' end;
    v_body := case new.status
      when 'accepted' then 'The organiser has accepted your registration.'
      when 'rejected' then 'The organiser has declined your registration. Open Code Nexus for details.'
      when 'cancelled' then 'The organiser has cancelled your registration.'
      when 'registered' then 'A place opened and you have been moved from the waitlist to registered.'
      when 'waitlisted' then 'Your registration is now on the event waitlist.'
      else 'Your event registration status has changed.' end;
  else return new;
  end if;

  insert into public.user_notifications(user_id,notification_type,title,body,target_path,payload)
  values (new.participant_user_id,v_type,v_title,v_body,'/my-registrations',
    jsonb_build_object('hackathon_id',new.hackathon_id,'registration_id',new.id,'status',new.status));
  return new;
end;
$function$;
revoke all on function public.notify_event_registration_change() from public, anon, authenticated;
create trigger event_registrations_notify_change
after insert or update of status on public.event_registrations
for each row execute function public.notify_event_registration_change();

create or replace function public.promote_event_waitlist(p_hackathon_id uuid)
returns integer language plpgsql security definer set search_path = ''
as $function$
declare v_capacity integer; v_active integer; v_next_id uuid; v_promoted integer := 0;
begin
  select h.registration_capacity into v_capacity from public.hackathons h
  where h.id=p_hackathon_id and h.event_origin='hosted' for update;
  if not found or v_capacity is null then return 0; end if;
  loop
    select count(*)::integer into v_active from public.event_registrations r
    where r.hackathon_id=p_hackathon_id and r.status in ('registered','accepted');
    exit when v_active >= v_capacity;
    select r.id into v_next_id from public.event_registrations r
    where r.hackathon_id=p_hackathon_id and r.status='waitlisted'
    order by r.registered_at,r.id for update skip locked limit 1;
    exit when v_next_id is null;
    update public.event_registrations set status='registered',updated_at=now() where id=v_next_id;
    v_promoted:=v_promoted+1; v_next_id:=null;
  end loop;
  return v_promoted;
end;
$function$;
revoke all on function public.promote_event_waitlist(uuid) from public, anon, authenticated;

create or replace function public.register_for_hosted_event(
  p_hackathon_id uuid, p_team_name text default null,
  p_participant_note text default null, p_share_profile_consent boolean default false
)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare
  v_user_id uuid:=auth.uid(); v_event record; v_active_count integer;
  v_status text:='registered'; v_registration_id uuid;
  v_team_name text:=nullif(btrim(coalesce(p_team_name,'')),'');
  v_note text:=nullif(btrim(coalesce(p_participant_note,'')),'');
begin
  if v_user_id is null then raise exception 'Sign in to register for this hackathon'; end if;
  if p_share_profile_consent is not true then
    raise exception 'Please confirm that the organiser may view your name, college and branch for this registration';
  end if;
  if v_team_name is not null and char_length(v_team_name) not between 2 and 80 then
    raise exception 'Team name must be between 2 and 80 characters';
  end if;
  if v_note is not null and char_length(v_note)>500 then raise exception 'Registration note is too long'; end if;

  select h.event_origin,h.publication_status,h.registration_start_at,h.registration_deadline,
    h.registration_capacity,h.registration_waitlist_enabled,h.is_cancelled
  into v_event from public.hackathons h where h.id=p_hackathon_id for update;
  if not found or v_event.event_origin<>'hosted' then
    raise exception 'This hackathon does not support Code Nexus registration';
  end if;
  if v_event.publication_status<>'published' or v_event.is_cancelled is true then
    raise exception 'Registration is not available for this event';
  end if;
  if v_event.registration_start_at is not null and v_event.registration_start_at>now() then
    raise exception 'Registration has not opened yet';
  end if;
  if v_event.registration_deadline is not null and v_event.registration_deadline<now() then
    raise exception 'The registration deadline has passed';
  end if;
  perform 1 from public.student_profiles sp where sp.user_id=v_user_id;
  if not found then raise exception 'Complete your student profile before registering'; end if;

  select count(*)::integer into v_active_count from public.event_registrations r
  where r.hackathon_id=p_hackathon_id and r.status in ('registered','accepted');
  if v_event.registration_capacity is not null and v_active_count>=v_event.registration_capacity then
    if v_event.registration_waitlist_enabled is true then v_status:='waitlisted';
    else raise exception 'Registrations are full'; end if;
  end if;
  insert into public.event_registrations(
    hackathon_id,participant_user_id,status,team_name,participant_note,share_profile_consent
  ) values (p_hackathon_id,v_user_id,v_status,v_team_name,v_note,true)
  returning id into v_registration_id;
  return jsonb_build_object('registration_id',v_registration_id,'status',v_status);
exception when unique_violation then
  raise exception 'You already have an active registration for this hackathon';
end;
$function$;
revoke all on function public.register_for_hosted_event(uuid,text,text,boolean) from public, anon;
grant execute on function public.register_for_hosted_event(uuid,text,text,boolean) to authenticated;

create or replace function public.withdraw_hosted_event_registration(p_registration_id uuid)
returns boolean language plpgsql security definer set search_path = ''
as $function$
declare v_user_id uuid:=auth.uid(); v_hackathon_id uuid;
begin
  if v_user_id is null then raise exception 'Sign in to withdraw your registration'; end if;
  select r.hackathon_id into v_hackathon_id from public.event_registrations r
  where r.id=p_registration_id and r.participant_user_id=v_user_id
    and r.status in ('registered','waitlisted','accepted') for update;
  if not found then raise exception 'Active registration was not found'; end if;
  update public.event_registrations set status='withdrawn',updated_at=now()
    where id=p_registration_id and participant_user_id=v_user_id;
  perform public.promote_event_waitlist(v_hackathon_id);
  return true;
end;
$function$;
revoke all on function public.withdraw_hosted_event_registration(uuid) from public, anon;
grant execute on function public.withdraw_hosted_event_registration(uuid) to authenticated;

create or replace function public.update_hosted_event_registration_status(p_registration_id uuid,p_status text)
returns boolean language plpgsql security definer set search_path = ''
as $function$
declare v_registration record; v_active integer;
begin
  if auth.uid() is null then raise exception 'Sign in is required'; end if;
  if p_status not in ('accepted','rejected','cancelled') then raise exception 'Unsupported registration status'; end if;
  select r.*,h.organizer_profile_id,h.registration_capacity into v_registration
  from public.event_registrations r join public.hackathons h on h.id=r.hackathon_id
  where r.id=p_registration_id for update of r,h;
  if not found then raise exception 'Registration not found'; end if;
  if not (public.is_admin(auth.uid()) or
    public.is_organizer_member(v_registration.organizer_profile_id,array['owner','admin'])) then
    raise exception 'You do not have permission to manage this registration';
  end if;
  if v_registration.status not in ('registered','waitlisted','accepted') then
    raise exception 'This registration is no longer active';
  end if;
  if p_status='accepted' and v_registration.status='waitlisted' then
    select count(*)::integer into v_active from public.event_registrations r
    where r.hackathon_id=v_registration.hackathon_id
      and r.status in ('registered','accepted') and r.id<>p_registration_id;
    if v_registration.registration_capacity is not null
      and v_active>=v_registration.registration_capacity then
      raise exception 'The event is at capacity; waitlisted places are promoted automatically';
    end if;
  end if;
  update public.event_registrations set status=p_status,updated_at=now() where id=p_registration_id;
  if p_status in ('rejected','cancelled') then
    perform public.promote_event_waitlist(v_registration.hackathon_id);
  end if;
  return true;
end;
$function$;
revoke all on function public.update_hosted_event_registration_status(uuid,text) from public, anon;
grant execute on function public.update_hosted_event_registration_status(uuid,text) to authenticated;

create or replace function public.publish_event_announcement(p_hackathon_id uuid,p_title text,p_body text)
returns uuid language plpgsql security definer set search_path = ''
as $function$
declare v_user_id uuid:=auth.uid(); v_profile_id uuid; v_announcement_id uuid;
begin
  if v_user_id is null then raise exception 'Sign in to publish an announcement'; end if;
  select h.organizer_profile_id into v_profile_id from public.hackathons h
  where h.id=p_hackathon_id and h.event_origin='hosted'
    and h.publication_status='published' and h.is_cancelled is distinct from true;
  if not found then raise exception 'A published, active Code Nexus event is required'; end if;
  if not (public.is_admin(v_user_id) or public.is_organizer_member(v_profile_id,array['owner','admin'])) then
    raise exception 'Only the organiser owner or admin can publish announcements';
  end if;
  insert into public.event_announcements(hackathon_id,created_by,title,body)
  values(p_hackathon_id,v_user_id,btrim(p_title),btrim(p_body)) returning id into v_announcement_id;
  insert into public.user_notifications(user_id,actor_id,notification_type,title,body,target_path,payload)
  select r.participant_user_id,v_user_id,'event_announcement',left(btrim(p_title),160),
    left(btrim(p_body),600),'/hackathons/'||h.id::text,
    jsonb_build_object('hackathon_id',h.id,'announcement_id',v_announcement_id)
  from public.event_registrations r join public.hackathons h on h.id=r.hackathon_id
  where r.hackathon_id=p_hackathon_id and r.status in ('registered','accepted');
  return v_announcement_id;
end;
$function$;
revoke all on function public.publish_event_announcement(uuid,text,text) from public, anon;
grant execute on function public.publish_event_announcement(uuid,text,text) to authenticated;

create or replace function public.notify_hosted_event_change()
returns trigger language plpgsql security definer set search_path = ''
as $function$
declare v_title text; v_body text;
begin
  if new.event_origin<>'hosted' or new.publication_status<>'published' then return new; end if;
  if new.is_cancelled is distinct from old.is_cancelled and new.is_cancelled is true then
    v_title:='Hackathon cancelled';
    v_body:='The organiser has cancelled this Code Nexus hackathon. Open Code Nexus for the latest information.';
  elsif new.event_start_at is distinct from old.event_start_at or new.event_end_at is distinct from old.event_end_at then
    v_title:='Hackathon schedule updated';
    v_body:='The organiser has changed the event schedule. Please review the latest dates in Code Nexus.';
  elsif new.location is distinct from old.location or new.mode is distinct from old.mode then
    v_title:='Hackathon details updated';
    v_body:='The organiser has changed event details. Please review the latest information in Code Nexus.';
  elsif new.registration_deadline is distinct from old.registration_deadline then
    v_title:='Registration deadline updated';
    v_body:='The organiser has changed the registration deadline. Please review the latest information in Code Nexus.';
  else return new;
  end if;
  insert into public.user_notifications(user_id,actor_id,notification_type,title,body,target_path,payload)
  select distinct r.participant_user_id,new.created_by,'event_update',v_title,v_body,
    '/hackathons/'||new.id::text,jsonb_build_object('hackathon_id',new.id)
  from public.event_registrations r
  where r.hackathon_id=new.id and r.status in ('registered','accepted');
  return new;
end;
$function$;
revoke all on function public.notify_hosted_event_change() from public,anon,authenticated;
create trigger hackathons_notify_registered_participants
after update of is_cancelled,event_start_at,event_end_at,location,mode,registration_deadline
on public.hackathons for each row execute function public.notify_hosted_event_change();

alter table public.user_notifications drop constraint if exists user_notifications_notification_type_check;
alter table public.user_notifications add constraint user_notifications_notification_type_check
check (notification_type = any (array[
  'team_invite','join_request','join_accepted','join_rejected','task_assigned','task_updated',
  'task_comment','task_due','hackathon_deadline','system','event_registration_confirmed',
  'event_registration_waitlisted','event_registration_status','event_announcement','event_update'
]::text[]));

create or replace function public.enqueue_whatsapp_notification()
returns trigger language plpgsql security definer set search_path = ''
as $function$
declare v_preferences public.notification_preferences%rowtype;
begin
  if new.notification_type not in (
    'team_invite','join_request','join_accepted','join_rejected','task_assigned','task_updated',
    'task_comment','task_due','hackathon_deadline','event_registration_confirmed',
    'event_registration_waitlisted','event_registration_status','event_announcement','event_update'
  ) then return new; end if;
  select * into v_preferences from public.notification_preferences where user_id=new.user_id;
  if not found or v_preferences.whatsapp_enabled is not true or v_preferences.whatsapp_phone is null
    or v_preferences.whatsapp_verified_at is null or v_preferences.whatsapp_opted_in_at is null
    or v_preferences.whatsapp_opted_out_at is not null then return new; end if;
  insert into public.whatsapp_notification_outbox(notification_id,user_id,phone_e164,title,body)
  values(new.id,new.user_id,v_preferences.whatsapp_phone,left(new.title,160),left(coalesce(new.body,''),600))
  on conflict(notification_id) do nothing;
  return new;
end;
$function$;

commit;
