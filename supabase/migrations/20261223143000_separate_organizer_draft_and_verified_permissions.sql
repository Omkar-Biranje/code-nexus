-- Separate pending draft preparation from verified participant operations.
-- Pending organisers can create/edit private drafts, but cannot read/manage registrations
-- or send participant announcements until the organisation is verified.

begin;

create or replace function private.is_organizer_draft_member(
  p_organizer_profile_id uuid,
  p_allowed_roles text[] default null
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $organizer_draft$
  select exists (
    select 1
    from public.organizer_members om
    join public.organizer_profiles op
      on op.id = om.organizer_profile_id
    where om.organizer_profile_id = p_organizer_profile_id
      and om.user_id = auth.uid()
      and om.member_status = 'active'
      and op.verification_status in ('pending', 'verified')
      and (p_allowed_roles is null or om.member_role = any (p_allowed_roles))
  );
$organizer_draft$;

revoke all on function private.is_organizer_draft_member(uuid, text[]) from public, anon;
grant execute on function private.is_organizer_draft_member(uuid, text[]) to authenticated;

create or replace function private.is_organizer_operational_member(
  p_organizer_profile_id uuid,
  p_allowed_roles text[] default null
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $organizer_operational$
  select exists (
    select 1
    from public.organizer_members om
    join public.organizer_profiles op
      on op.id = om.organizer_profile_id
    where om.organizer_profile_id = p_organizer_profile_id
      and om.user_id = auth.uid()
      and om.member_status = 'active'
      and op.verification_status = 'verified'
      and (p_allowed_roles is null or om.member_role = any (p_allowed_roles))
  );
$organizer_operational$;

revoke all on function private.is_organizer_operational_member(uuid, text[]) from public, anon;
grant execute on function private.is_organizer_operational_member(uuid, text[]) to authenticated;

-- Close direct-RPC authorization paths as well as the RLS policies.
-- Participant status changes and announcements require a verified organiser.
create or replace function private.update_hosted_event_registration_status(
  p_registration_id uuid,
  p_status text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $update_registration$
declare
  v_registration record;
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
    or private.is_organizer_operational_member(v_registration.organizer_profile_id, array['owner','admin'])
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
$update_registration$;

create or replace function private.publish_event_announcement(
  p_hackathon_id uuid,
  p_title text,
  p_body text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $publish_announcement$
declare
  v_user_id uuid := auth.uid();
  v_profile_id uuid;
  v_announcement_id uuid;
begin
  if v_user_id is null then
    raise exception 'Sign in to publish an announcement';
  end if;

  select h.organizer_profile_id into v_profile_id
  from public.hackathons h
  where h.id = p_hackathon_id
    and h.event_origin = 'hosted'
    and h.publication_status = 'published'
    and h.is_cancelled is distinct from true;

  if not found then
    raise exception 'A published, active Code Nexus event is required';
  end if;

  if not (
    public.is_admin(v_user_id)
    or private.is_organizer_operational_member(v_profile_id, array['owner','admin'])
  ) then
    raise exception 'Only the organiser owner or admin can publish announcements';
  end if;

  insert into public.event_announcements(hackathon_id, created_by, title, body)
  values (p_hackathon_id, v_user_id, btrim(p_title), btrim(p_body))
  returning id into v_announcement_id;

  insert into public.user_notifications(
    user_id, actor_id, notification_type, title, body, target_path, payload
  )
  select
    r.participant_user_id,
    v_user_id,
    'event_announcement',
    left(btrim(p_title), 160),
    left(btrim(p_body), 600),
    '/hackathons/' || h.id::text,
    jsonb_build_object('hackathon_id', h.id, 'announcement_id', v_announcement_id)
  from public.event_registrations r
  join public.hackathons h on h.id = r.hackathon_id
  where r.hackathon_id = p_hackathon_id
    and r.status in ('registered','accepted');

  return v_announcement_id;
end;
$publish_announcement$;

-- The hosted-event trigger can still inspect an owner draft, but it must not
-- grant the owner participant-management privileges before approval.
create or replace function public.auto_publish_verified_organizer_event()
returns trigger
language plpgsql
security definer
set search_path = 'public'
as $auto_publish_organizer$
declare
  v_profile_status text;
  v_display_name text;
begin
  if new.event_origin is distinct from 'hosted'
    or new.organizer_profile_id is null then
    return new;
  end if;

  if tg_op = 'UPDATE'
    and old.publication_status = 'published'
    and new.publication_status = 'draft' then
    select verification_status
      into v_profile_status
    from public.organizer_profiles
    where id = new.organizer_profile_id;

    if not public.is_admin(auth.uid()) and v_profile_status = 'verified' then
      raise exception 'Use archived status to withdraw a published event';
    end if;
    return new;
  end if;

  if new.publication_status <> 'draft' then
    return new;
  end if;

  if new.verification_status not in ('unverified', 'pending') then
    return new;
  end if;

  if new.created_by is distinct from auth.uid()
    and not public.is_admin(auth.uid()) then
    return new;
  end if;

  if not (
    public.is_admin(auth.uid())
    or private.is_organizer_draft_member(new.organizer_profile_id, array['owner', 'admin'])
  ) then
    return new;
  end if;

  select verification_status, display_name
    into v_profile_status, v_display_name
  from public.organizer_profiles
  where id = new.organizer_profile_id;

  if v_profile_status = 'verified'
    and public.hosted_event_ready_for_auto_publish(
      new.title,
      new.description,
      new.mode,
      new.location,
      new.official_event_url,
      new.registration_url,
      new.registration_host_type,
      new.registration_deadline,
      new.event_start_at,
      new.event_end_at
    ) then
    new.organizer_name := coalesce(nullif(btrim(new.organizer_name), ''), v_display_name);
    new.publication_status := 'published';
    new.verification_status := 'pending';
  end if;

  return new;
end;
$auto_publish_organizer$;

-- Pending organiser owners/admins may inspect link changes on their own private drafts.
-- Published-event link history remains restricted to verified organisers.
drop policy if exists event_link_history_admin_or_organizer_read on public.event_link_history;
create policy event_link_history_admin_or_organizer_read
on public.event_link_history
for select
to authenticated
using (
  (select private.is_admin())
  or exists (
    select 1
    from public.hackathons h
    where h.id = event_link_history.hackathon_id
      and h.event_origin = 'hosted'
      and (
        (
          h.publication_status = 'draft'
          and private.is_organizer_draft_member(h.organizer_profile_id)
        )
        or (
          h.publication_status in ('published', 'archived')
          and private.is_organizer_operational_member(h.organizer_profile_id)
        )
      )
  )
);

-- Drafts are permitted to pending and verified organisers. Participant operations,
-- event publication and published-event administration require a verified organiser.
drop policy if exists hackathons_organizer_create_verified_published on public.hackathons;
create policy hackathons_organizer_create_verified_published
on public.hackathons
for insert
to authenticated
with check (
  (select private.is_admin())
  or (
    event_origin = 'hosted'
    and organizer_profile_id is not null
    and created_by = (select auth.uid())
    and private.is_organizer_draft_member(organizer_profile_id, array['owner', 'admin'])
    and publication_status = 'draft'
    and verification_status in ('unverified', 'pending')
  )
  or (
    event_origin = 'hosted'
    and organizer_profile_id is not null
    and created_by = (select auth.uid())
    and publication_status = 'published'
    and verification_status = 'pending'
    and private.is_organizer_operational_member(organizer_profile_id, array['owner', 'admin'])
    and exists (
      select 1 from public.organizer_profiles op
      where op.id = hackathons.organizer_profile_id
        and op.verification_status = 'verified'
    )
    and public.hosted_event_ready_for_auto_publish(
      title, description, mode, location, official_event_url, registration_url,
      registration_host_type, registration_deadline, event_start_at, event_end_at
    )
  )
);

drop policy if exists hackathons_organizer_update_verified_published on public.hackathons;
create policy hackathons_organizer_update_verified_published
on public.hackathons
for update
to authenticated
using (
  (select private.is_admin())
  or (
    event_origin = 'hosted'
    and publication_status = 'draft'
    and private.is_organizer_draft_member(organizer_profile_id, array['owner', 'admin', 'editor'])
  )
  or (
    event_origin = 'hosted'
    and publication_status in ('published', 'archived')
    and private.is_organizer_operational_member(organizer_profile_id, array['owner', 'admin'])
  )
)
with check (
  (select private.is_admin())
  or (
    event_origin = 'hosted'
    and organizer_profile_id is not null
    and private.is_organizer_draft_member(organizer_profile_id, array['owner', 'admin', 'editor'])
    and publication_status = 'draft'
    and verification_status in ('unverified', 'pending', 'rejected')
  )
  or (
    event_origin = 'hosted'
    and organizer_profile_id is not null
    and publication_status in ('published', 'archived')
    and verification_status = 'pending'
    and private.is_organizer_operational_member(organizer_profile_id, array['owner', 'admin'])
    and exists (
      select 1 from public.organizer_profiles op
      where op.id = hackathons.organizer_profile_id
        and op.verification_status = 'verified'
    )
    and (
      publication_status = 'archived'
      or public.hosted_event_ready_for_auto_publish(
        title, description, mode, location, official_event_url, registration_url,
        registration_host_type, registration_deadline, event_start_at, event_end_at
      )
    )
  )
);

commit;
