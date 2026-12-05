-- CODE NEXUS Phase 5D: automatic publication for verified organizers.
-- Hosted events only. External ingestion and its trust policy are unchanged.
-- A verified organizer may auto-publish a complete event, while event-level
-- verification remains pending until a moderator reviews the event itself.

begin;

create or replace function public.hosted_event_ready_for_auto_publish(
  p_title text,
  p_description text,
  p_mode text,
  p_location text,
  p_official_event_url text,
  p_registration_url text,
  p_registration_host_type text,
  p_registration_deadline timestamptz,
  p_event_start_at timestamptz,
  p_event_end_at timestamptz
)
returns boolean
language sql
stable
set search_path = public
as $$
  select
    char_length(btrim(coalesce(p_title, ''))) >= 6
    and char_length(btrim(coalesce(p_description, ''))) >= 40
    and p_mode in ('online', 'in_person', 'hybrid')
    and p_official_event_url ~* '^https://[^[:space:]]+$'
    and p_registration_url ~* '^https://[^[:space:]]+$'
    and p_registration_host_type in (
      'organizer_domain',
      'official_event_platform',
      'code_nexus'
    )
    and p_registration_deadline is not null
    and p_registration_deadline > now()
    and p_event_start_at is not null
    and p_event_start_at > now()
    and p_event_end_at is not null
    and p_event_end_at >= p_event_start_at
    and (p_mode = 'online' or nullif(btrim(coalesce(p_location, '')), '') is not null);
$$;

revoke all on function public.hosted_event_ready_for_auto_publish(
  text, text, text, text, text, text, text, timestamptz, timestamptz, timestamptz
) from public, anon;
grant execute on function public.hosted_event_ready_for_auto_publish(
  text, text, text, text, text, text, text, timestamptz, timestamptz, timestamptz
) to authenticated;

-- Promote a complete draft when its verified organizer owner/admin saves it.
-- Do not mark the event itself verified: the platform review remains pending.
create or replace function public.auto_publish_verified_organizer_event()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_profile_status text;
  v_display_name text;
begin
  if new.event_origin is distinct from 'hosted'
    or new.organizer_profile_id is null then
    return new;
  end if;

  -- A live event must be archived to be withdrawn by its organizer. Admins
  -- and the organizer-verification trigger may still move it back to draft.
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

  -- Only draft -> published automation is handled here. Existing live events
  -- are not silently re-published after an organizer deliberately archives them.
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
    or public.is_organizer_member(new.organizer_profile_id, array['owner', 'admin'])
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
$$;

revoke all on function public.auto_publish_verified_organizer_event() from public, anon, authenticated;

drop trigger if exists hackathons_auto_publish_verified_organizer on public.hackathons;
create trigger hackathons_auto_publish_verified_organizer
before insert or update on public.hackathons
for each row execute function public.auto_publish_verified_organizer_event();

-- When an admin verifies an organizer, all of that organizer's already-complete
-- drafts are published automatically. Revoking/suspending organizer verification
-- automatically hides their hosted events again.
create or replace function public.sync_hosted_events_with_organizer_verification()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.verification_status = 'verified'
    and old.verification_status is distinct from 'verified' then
    update public.hackathons h
    set
      organizer_name = coalesce(nullif(btrim(h.organizer_name), ''), new.display_name),
      publication_status = 'published',
      verification_status = 'pending'
    where h.event_origin = 'hosted'
      and h.organizer_profile_id = new.id
      and h.publication_status = 'draft'
      and h.verification_status in ('unverified', 'pending')
      and public.hosted_event_ready_for_auto_publish(
        h.title,
        h.description,
        h.mode,
        h.location,
        h.official_event_url,
        h.registration_url,
        h.registration_host_type,
        h.registration_deadline,
        h.event_start_at,
        h.event_end_at
      );
  elsif old.verification_status = 'verified'
    and new.verification_status is distinct from 'verified' then
    update public.hackathons h
    set publication_status = 'draft'
    where h.event_origin = 'hosted'
      and h.organizer_profile_id = new.id
      and h.publication_status = 'published';
  end if;

  return new;
end;
$$;

revoke all on function public.sync_hosted_events_with_organizer_verification() from public, anon, authenticated;

drop trigger if exists organizer_profiles_sync_hosted_event_publication on public.organizer_profiles;
create trigger organizer_profiles_sync_hosted_event_publication
after update of verification_status on public.organizer_profiles
for each row execute function public.sync_hosted_events_with_organizer_verification();

-- Auditable automatic publication/unpublication. The event remains pending
-- verification even when it is publicly visible due to the verified organizer.
create or replace function public.audit_hosted_event_auto_publication()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.event_origin is distinct from 'hosted' then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.publication_status = 'published' then
      insert into public.event_verification_logs (
        hackathon_id,
        actor_user_id,
        previous_verification_status,
        new_verification_status,
        previous_publication_status,
        new_publication_status,
        notes
      ) values (
        new.id,
        auth.uid(),
        null,
        new.verification_status,
        null,
        new.publication_status,
        'Automatically published: organizer is verified and required event details passed the publication checks. Event-level verification remains pending.'
      );
    end if;
    return new;
  end if;

  if old.publication_status is distinct from new.publication_status then
    if new.publication_status = 'published' then
      insert into public.event_verification_logs (
        hackathon_id, actor_user_id,
        previous_verification_status, new_verification_status,
        previous_publication_status, new_publication_status, notes
      ) values (
        new.id, auth.uid(),
        old.verification_status, new.verification_status,
        old.publication_status, new.publication_status,
        'Automatically published: organizer is verified and required event details passed the publication checks. Event-level verification remains pending.'
      );
    elsif old.publication_status = 'published' and new.publication_status = 'draft' then
      insert into public.event_verification_logs (
        hackathon_id, actor_user_id,
        previous_verification_status, new_verification_status,
        previous_publication_status, new_publication_status, notes
      ) values (
        new.id, auth.uid(),
        old.verification_status, new.verification_status,
        old.publication_status, new.publication_status,
        'Automatically unpublished because organizer verification is no longer active, or an administrator moved the event back to draft.'
      );
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.audit_hosted_event_auto_publication() from public, anon, authenticated;

drop trigger if exists hackathons_audit_auto_publication on public.hackathons;
create trigger hackathons_audit_auto_publication
after insert or update of publication_status on public.hackathons
for each row execute function public.audit_hosted_event_auto_publication();

-- The existing draft policies remain in force. Verified owners/admins may update
-- a published event while it remains publication-ready, or archive it after its
-- dates pass. Archived events cannot be edited by organizers through this policy.
create policy hackathons_organizer_create_verified_published
  on public.hackathons
  for insert
  to authenticated
  with check (
    event_origin = 'hosted'
    and organizer_profile_id is not null
    and created_by = auth.uid()
    and publication_status = 'published'
    and verification_status = 'pending'
    and public.is_organizer_member(organizer_profile_id, array['owner', 'admin'])
    and exists (
      select 1
      from public.organizer_profiles op
      where op.id = organizer_profile_id
        and op.verification_status = 'verified'
    )
    and public.hosted_event_ready_for_auto_publish(
      title, description, mode, location, official_event_url, registration_url,
      registration_host_type, registration_deadline, event_start_at, event_end_at
    )
  );

create policy hackathons_organizer_update_verified_published
  on public.hackathons
  for update
  to authenticated
  using (
    event_origin = 'hosted'
    and organizer_profile_id is not null
    and publication_status = 'published'
    and public.is_organizer_member(organizer_profile_id, array['owner', 'admin'])
  )
  with check (
    event_origin = 'hosted'
    and organizer_profile_id is not null
    and publication_status in ('published', 'archived')
    and verification_status = 'pending'
    and public.is_organizer_member(organizer_profile_id, array['owner', 'admin'])
    and exists (
      select 1
      from public.organizer_profiles op
      where op.id = organizer_profile_id
        and op.verification_status = 'verified'
    )
    and (
      publication_status = 'archived'
      or (
        publication_status = 'published'
        and public.hosted_event_ready_for_auto_publish(
          title, description, mode, location, official_event_url, registration_url,
          registration_host_type, registration_deadline, event_start_at, event_end_at
        )
      )
    )
  );

comment on function public.hosted_event_ready_for_auto_publish(
  text, text, text, text, text, text, text, timestamptz, timestamptz, timestamptz
) is
  'Returns true only when a hosted event has the minimum complete, current, HTTPS-linked details required for verified-organizer auto-publication.';

commit;