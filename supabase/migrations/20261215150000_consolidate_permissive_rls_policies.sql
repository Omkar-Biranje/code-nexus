-- Collapse overlapping permissive RLS policies without changing their access predicates.
-- Permissive policies are OR-combined by PostgreSQL; these merged predicates preserve that logic.

begin;

drop policy if exists hackathons_admin_insert on public.hackathons;
drop policy if exists hackathons_organizer_create_hosted_draft on public.hackathons;
drop policy if exists hackathons_organizer_create_verified_published on public.hackathons;

create policy hackathons_organizer_create_verified_published
on public.hackathons for insert to authenticated
with check (
  (select public.is_admin())
  or (
    event_origin = 'hosted' and organizer_profile_id is not null
    and created_by = (select auth.uid())
    and public.is_organizer_member(organizer_profile_id, array['owner', 'admin'])
    and publication_status = 'draft'
    and verification_status in ('unverified', 'pending')
  )
  or (
    event_origin = 'hosted' and organizer_profile_id is not null
    and created_by = (select auth.uid())
    and publication_status = 'published' and verification_status = 'pending'
    and public.is_organizer_member(organizer_profile_id, array['owner', 'admin'])
    and exists (
      select 1 from public.organizer_profiles op
      where op.id = hackathons.organizer_profile_id and op.verification_status = 'verified'
    )
    and public.hosted_event_ready_for_auto_publish(
      title, description, mode, location, official_event_url, registration_url,
      registration_host_type, registration_deadline, event_start_at, event_end_at
    )
  )
);

drop policy if exists hackathons_admin_select_all on public.hackathons;
drop policy if exists hackathons_organizer_read_owned_hosted on public.hackathons;
drop policy if exists hackathons_public_read_published_nonexpired on public.hackathons;

create policy hackathons_public_read_anon
on public.hackathons for select to anon
using (
  publication_status = 'published'
  and is_cancelled is distinct from true
  and (
    (event_end_at is not null and event_end_at >= now() and (registration_deadline is null or registration_deadline >= now()))
    or (event_end_at is null and registration_deadline is not null and registration_deadline >= now())
    or (event_end_at is null and registration_deadline is null and event_start_at is not null and event_start_at >= now())
    or (event_end_at is null and registration_deadline is null and event_start_at is null)
  )
  and (
    (
      event_origin = 'external' and verification_status = 'verified'
      and registration_url is not null and registration_url_verified_at is not null
      and official_event_url is not null
    )
    or (
      event_origin = 'hosted' and organizer_profile_id is not null
      and exists (
        select 1 from public.organizer_profiles op
        where op.id = hackathons.organizer_profile_id and op.verification_status = 'verified'
      )
      and public.hosted_event_ready_for_auto_publish(
        title, description, mode, location, official_event_url, registration_url,
        registration_host_type, registration_deadline, event_start_at, event_end_at
      )
    )
  )
);

create policy hackathons_authenticated_select
on public.hackathons for select to authenticated
using (
  (select public.is_admin())
  or (
    event_origin = 'hosted' and organizer_profile_id is not null
    and public.is_organizer_member(organizer_profile_id)
  )
  or (
    publication_status = 'published'
    and is_cancelled is distinct from true
    and (
      (event_end_at is not null and event_end_at >= now() and (registration_deadline is null or registration_deadline >= now()))
      or (event_end_at is null and registration_deadline is not null and registration_deadline >= now())
      or (event_end_at is null and registration_deadline is null and event_start_at is not null and event_start_at >= now())
      or (event_end_at is null and registration_deadline is null and event_start_at is null)
    )
    and (
      (
        event_origin = 'external' and verification_status = 'verified'
        and registration_url is not null and registration_url_verified_at is not null
        and official_event_url is not null
      )
      or (
        event_origin = 'hosted' and organizer_profile_id is not null
        and exists (
          select 1 from public.organizer_profiles op
          where op.id = hackathons.organizer_profile_id and op.verification_status = 'verified'
        )
        and public.hosted_event_ready_for_auto_publish(
          title, description, mode, location, official_event_url, registration_url,
          registration_host_type, registration_deadline, event_start_at, event_end_at
        )
      )
    )
  )
);

drop policy if exists hackathons_admin_update on public.hackathons;
drop policy if exists hackathons_organizer_update_hosted_draft on public.hackathons;
drop policy if exists hackathons_organizer_update_verified_published on public.hackathons;

create policy hackathons_organizer_update_verified_published
on public.hackathons for update to authenticated
using (
  (select public.is_admin())
  or (
    event_origin = 'hosted'
    and public.is_organizer_member(organizer_profile_id, array['owner', 'admin', 'editor'])
  )
  or (
    event_origin = 'hosted' and organizer_profile_id is not null
    and publication_status = 'published'
    and public.is_organizer_member(organizer_profile_id, array['owner', 'admin'])
  )
)
with check (
  (select public.is_admin())
  or (
    event_origin = 'hosted' and organizer_profile_id is not null
    and public.is_organizer_member(organizer_profile_id, array['owner', 'admin', 'editor'])
    and publication_status = 'draft'
    and verification_status in ('unverified', 'pending', 'rejected')
  )
  or (
    event_origin = 'hosted' and organizer_profile_id is not null
    and publication_status in ('published', 'archived')
    and verification_status = 'pending'
    and public.is_organizer_member(organizer_profile_id, array['owner', 'admin'])
    and exists (
      select 1 from public.organizer_profiles op
      where op.id = hackathons.organizer_profile_id and op.verification_status = 'verified'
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
  )
);

drop policy if exists organizer_members_admin_manage on public.organizer_members;
drop policy if exists organizer_members_read_self_or_org on public.organizer_members;

create policy organizer_members_select_self_org_admin
on public.organizer_members for select to authenticated
using (
  user_id = (select auth.uid())
  or public.is_organizer_member(organizer_profile_id)
  or (select public.is_admin())
);

create policy organizer_members_admin_insert
on public.organizer_members for insert to authenticated
with check ((select public.is_admin()));

create policy organizer_members_admin_update
on public.organizer_members for update to authenticated
using ((select public.is_admin()))
with check ((select public.is_admin()));

create policy organizer_members_admin_delete
on public.organizer_members for delete to authenticated
using ((select public.is_admin()));

drop policy if exists student_skills_manage_self on public.student_skills;
drop policy if exists student_skills_read_self_or_discoverable on public.student_skills;

create policy student_skills_select_self_or_discoverable
on public.student_skills for select to authenticated
using (
  user_id = (select auth.uid())
  or exists (
    select 1 from public.student_profiles sp
    where sp.user_id = student_skills.user_id and sp.discoverable = true
  )
);

create policy student_skills_insert_self
on public.student_skills for insert to authenticated
with check (user_id = (select auth.uid()));

create policy student_skills_update_self
on public.student_skills for update to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

create policy student_skills_delete_self
on public.student_skills for delete to authenticated
using (user_id = (select auth.uid()));

drop policy if exists team_required_skills_manage_leader on public.team_required_skills;
drop policy if exists team_required_skills_read_team_or_discoverable on public.team_required_skills;

create policy team_required_skills_select_team_or_discoverable
on public.team_required_skills for select to authenticated
using (
  public.is_team_leader(team_id)
  or public.is_active_team_member(team_id)
  or exists (
    select 1 from public.team_projects tp
    where tp.id = team_required_skills.team_id and tp.visibility = 'discoverable'
  )
);

create policy team_required_skills_insert_leader
on public.team_required_skills for insert to authenticated
with check (public.is_team_leader(team_id));

create policy team_required_skills_update_leader
on public.team_required_skills for update to authenticated
using (public.is_team_leader(team_id))
with check (public.is_team_leader(team_id));

create policy team_required_skills_delete_leader
on public.team_required_skills for delete to authenticated
using (public.is_team_leader(team_id));

commit;
