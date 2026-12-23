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
