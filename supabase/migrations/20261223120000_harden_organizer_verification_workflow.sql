-- Code Nexus organiser verification workflow hardening.
-- Requires public proof, prevents duplicate applications, supports rejected re-submission,
-- and records every moderator decision in an admin-only append-only audit table.

begin;

alter table public.organizer_profiles
  add column if not exists verification_review_note text,
  add column if not exists reviewed_by uuid references auth.users(id) on delete set null,
  add column if not exists reviewed_at timestamptz;

alter table public.organizer_profiles
  add constraint organizer_profiles_review_note_length_check
  check (verification_review_note is null or char_length(verification_review_note) <= 1200);

create unique index if not exists organizer_profiles_one_active_owner_application_uidx
  on public.organizer_profiles (created_by)
  where verification_status in ('pending', 'verified', 'suspended');

create table if not exists public.organizer_verification_reviews (
  id uuid primary key default gen_random_uuid(),
  organizer_profile_id uuid not null references public.organizer_profiles(id) on delete restrict,
  reviewer_user_id uuid not null,
  previous_status text not null check (previous_status in ('pending', 'verified', 'rejected', 'suspended')),
  decision text not null check (decision in ('verified', 'rejected', 'suspended')),
  review_note text,
  evidence_url_snapshot text check (evidence_url_snapshot is null or evidence_url_snapshot ~* '^https://'),
  reviewed_at timestamptz not null default now(),
  constraint organizer_verification_reviews_note_length_check
    check (review_note is null or char_length(review_note) <= 1200)
);

create index if not exists organizer_verification_reviews_profile_idx
  on public.organizer_verification_reviews (organizer_profile_id, reviewed_at desc);

alter table public.organizer_verification_reviews enable row level security;
revoke all on public.organizer_verification_reviews from public, anon, authenticated;
grant select on public.organizer_verification_reviews to authenticated;

drop policy if exists organizer_verification_reviews_admin_read
  on public.organizer_verification_reviews;
create policy organizer_verification_reviews_admin_read
  on public.organizer_verification_reviews
  for select
  to authenticated
  using ((select public.is_admin((select auth.uid()))));

-- Only the profile owner may change evidence while the application is pending or
-- rejected. Verification/review fields remain moderator-controlled, except that a
-- rejected owner may resubmit with new HTTPS evidence.
create or replace function public.guard_organizer_profile_trust_fields()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_is_admin boolean := public.is_admin(auth.uid());
  v_is_owner boolean := false;
  v_resubmitting_rejected boolean;
begin
  if v_is_admin then
    return new;
  end if;

  v_is_owner := private.is_organizer_member(old.id, array['owner']);

  v_resubmitting_rejected :=
    old.verification_status = 'rejected'
    and new.verification_status = 'pending'
    and old.created_by = auth.uid()
    and new.created_by = old.created_by
    and v_is_owner
    and new.verification_evidence_url is not null
    and new.verification_evidence_url ~* '^https://[a-z0-9.-]+(:[0-9]+)?(/|$)'
    and new.verified_by is null
    and new.verified_at is null
    and new.reviewed_by is null
    and new.reviewed_at is null
    and new.verification_review_note is null;

  if new.created_by is distinct from old.created_by
    or (new.verification_status is distinct from old.verification_status and not v_resubmitting_rejected)
    or new.verified_by is distinct from old.verified_by
    or new.verified_at is distinct from old.verified_at
    or new.reviewed_by is distinct from old.reviewed_by
    or new.reviewed_at is distinct from old.reviewed_at
    or new.verification_review_note is distinct from old.verification_review_note
  then
    raise exception 'Organizer trust-field guard rejected update (old_status %, new_status %, owner_id_matches %, is_owner %, evidence_is_https %, verified_by_null %, verified_at_null %, reviewed_by_null %, reviewed_at_null %, review_note_null %)',
      old.verification_status,
      new.verification_status,
      old.created_by = auth.uid(),
      v_is_owner,
      (new.verification_evidence_url is not null and new.verification_evidence_url ~* '^https://[a-z0-9.-]+(:[0-9]+)?(/|$)'),
      new.verified_by is null,
      new.verified_at is null,
      new.reviewed_by is null,
      new.reviewed_at is null,
      new.verification_review_note is null;
  end if;

  if new.verification_evidence_url is distinct from old.verification_evidence_url
    and not (
      v_is_owner
      and old.verification_status in ('pending', 'rejected')
      and new.verification_status in ('pending', 'rejected')
    )
  then
    raise exception 'Only the organiser owner may update evidence while an application is pending or rejected';
  end if;

  return new;
end;
$$;

-- Five-argument application RPC. Existing pending applications are updated in place;
-- rejected applications can be resubmitted; verified/suspended applications cannot
-- create duplicate profiles. Advisory locking protects concurrent submissions.
create or replace function private.submit_organizer_application(
  p_display_name text,
  p_organizer_type text,
  p_website_url text,
  p_description text,
  p_verification_evidence_url text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_profile_id uuid;
  v_existing_status text;
  v_name text := pg_catalog.btrim(coalesce(p_display_name, ''));
  v_type text := pg_catalog.lower(pg_catalog.btrim(coalesce(p_organizer_type, '')));
  v_website text := nullif(pg_catalog.btrim(coalesce(p_website_url, '')), '');
  v_description text := nullif(pg_catalog.btrim(coalesce(p_description, '')), '');
  v_evidence text := nullif(pg_catalog.btrim(coalesce(p_verification_evidence_url, '')), '');
begin
  if v_user_id is null then
    raise exception 'Authentication is required';
  end if;

  if pg_catalog.char_length(v_name) < 2 or pg_catalog.char_length(v_name) > 120 then
    raise exception 'Organiser name must be between 2 and 120 characters';
  end if;

  if v_type not in ('individual', 'company', 'university', 'community', 'nonprofit', 'other') then
    raise exception 'Invalid organiser type';
  end if;

  if v_website is not null and v_website !~* '^https://[a-z0-9.-]+(:[0-9]+)?(/|$)' then
    raise exception 'Organiser website must be a valid HTTPS URL';
  end if;

  if v_evidence is null or v_evidence !~* '^https://[a-z0-9.-]+(:[0-9]+)?(/|$)' then
    raise exception 'Provide a public HTTPS evidence link that helps verify the organiser identity';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('organizer-application:' || v_user_id::text, 0)
  );

  select op.id, op.verification_status
    into v_profile_id, v_existing_status
  from public.organizer_profiles op
  join public.organizer_members om
    on om.organizer_profile_id = op.id
   and om.user_id = v_user_id
   and om.member_role = 'owner'
   and om.member_status = 'active'
  where op.created_by = v_user_id
  order by case op.verification_status
    when 'verified' then 1
    when 'suspended' then 2
    when 'pending' then 3
    when 'rejected' then 4
    else 5
  end, op.created_at desc
  limit 1
  for update of op;

  if v_profile_id is not null then
    if v_existing_status = 'verified' then
      raise exception 'This organiser is already verified. Open the organiser portal to manage events.';
    elsif v_existing_status = 'suspended' then
      raise exception 'This organiser account is suspended. Contact Code Nexus support for a review.';
    elsif v_existing_status not in ('pending', 'rejected') then
      raise exception 'This organiser application cannot be resubmitted.';
    end if;

    update public.organizer_profiles
    set display_name = v_name,
        organizer_type = v_type,
        website_url = v_website,
        description = pg_catalog.left(v_description, 1200),
        verification_evidence_url = v_evidence,
        verification_status = 'pending',
        verified_by = null,
        verified_at = null,
        reviewed_by = null,
        reviewed_at = null,
        verification_review_note = null
    where id = v_profile_id;

    return v_profile_id;
  end if;

  insert into public.organizer_profiles (
    display_name,
    organizer_type,
    website_url,
    description,
    verification_evidence_url,
    created_by
  )
  values (
    v_name,
    v_type,
    v_website,
    pg_catalog.left(v_description, 1200),
    v_evidence,
    v_user_id
  )
  returning id into v_profile_id;

  insert into public.organizer_members (
    organizer_profile_id,
    user_id,
    member_role,
    member_status,
    invited_by
  )
  values (v_profile_id, v_user_id, 'owner', 'active', v_user_id);

  return v_profile_id;
end;
$$;

revoke all on function private.submit_organizer_application(text, text, text, text, text) from public, anon;
grant execute on function private.submit_organizer_application(text, text, text, text, text) to authenticated;

-- Keep the legacy overload callable for older clients, but require the new evidence
-- field; it deliberately fails closed when a client has not supplied one.
create or replace function private.request_organizer_profile(
  p_display_name text,
  p_organizer_type text,
  p_website_url text default null,
  p_description text default null
)
returns uuid
language sql
security definer
set search_path = ''
as $$
  select private.submit_organizer_application(
    p_display_name, p_organizer_type, p_website_url, p_description, null::text
  );
$$;

revoke all on function private.request_organizer_profile(text, text, text, text) from public, anon;
grant execute on function private.request_organizer_profile(text, text, text, text) to authenticated;

create or replace function public.submit_organizer_application(
  p_display_name text,
  p_organizer_type text,
  p_website_url text,
  p_description text,
  p_verification_evidence_url text
)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select private.submit_organizer_application(
    p_display_name, p_organizer_type, p_website_url, p_description, p_verification_evidence_url
  );
$$;

revoke all on function public.submit_organizer_application(text, text, text, text, text) from public, anon;
grant execute on function public.submit_organizer_application(text, text, text, text, text) to authenticated;

create or replace function public.request_organizer_profile(
  p_display_name text,
  p_organizer_type text,
  p_website_url text default null,
  p_description text default null
)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select private.request_organizer_profile(
    p_display_name, p_organizer_type, p_website_url, p_description
  );
$$;

revoke all on function public.request_organizer_profile(text, text, text, text) from public, anon;
grant execute on function public.request_organizer_profile(text, text, text, text) to authenticated;

-- Membership is not sufficient for event operations: suspended/rejected organisers
-- retain read access to their profile and review notes, but lose event-management rights.
create or replace function private.is_organizer_operational_member(
  p_organizer_profile_id uuid,
  p_allowed_roles text[] default null
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $organizer_ops$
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
$organizer_ops$;

revoke all on function private.is_organizer_operational_member(uuid, text[]) from public, anon;
grant execute on function private.is_organizer_operational_member(uuid, text[]) to authenticated;

create or replace function private.can_manage_hackathon(p_hackathon_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $organizer_manage$
  select private.is_admin()
    or exists (
      select 1
      from public.hackathons h
      where h.id = p_hackathon_id
        and h.event_origin = 'hosted'
        and private.is_organizer_operational_member(h.organizer_profile_id)
    );
$organizer_manage$;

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
    and private.is_organizer_operational_member(organizer_profile_id, array['owner', 'admin'])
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
    and private.is_organizer_operational_member(organizer_profile_id, array['owner', 'admin', 'editor'])
  )
  or (
    event_origin = 'hosted'
    and organizer_profile_id is not null
    and publication_status = 'published'
    and private.is_organizer_operational_member(organizer_profile_id, array['owner', 'admin'])
  )
)
with check (
  (select private.is_admin())
  or (
    event_origin = 'hosted'
    and organizer_profile_id is not null
    and private.is_organizer_operational_member(organizer_profile_id, array['owner', 'admin', 'editor'])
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

-- A single admin-only RPC handles verification, rejection and suspension, and
-- writes an immutable audit snapshot in the same transaction.
create or replace function private.review_organizer_profile(
  p_organizer_profile_id uuid,
  p_decision text,
  p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reviewer uuid := auth.uid();
  v_profile public.organizer_profiles%rowtype;
  v_decision text := pg_catalog.lower(pg_catalog.btrim(coalesce(p_decision, '')));
  v_note text := nullif(pg_catalog.btrim(coalesce(p_note, '')), '');
begin
  if v_reviewer is null or not private.is_admin(v_reviewer) then
    raise exception 'Only platform administrators can review organiser applications'
      using errcode = '42501';
  end if;

  if v_decision not in ('verified', 'rejected', 'suspended') then
    raise exception 'Invalid organiser review decision';
  end if;

  if v_decision in ('rejected', 'suspended') and v_note is null then
    raise exception 'Add a reason before rejecting or suspending an organiser';
  end if;

  if v_note is not null and pg_catalog.char_length(v_note) > 1200 then
    raise exception 'Review notes must be 1,200 characters or fewer';
  end if;

  select * into v_profile
  from public.organizer_profiles
  where id = p_organizer_profile_id
  for update;

  if not found then
    raise exception 'Organiser application was not found';
  end if;

  if v_decision = 'verified' and (
    v_profile.verification_evidence_url is null
    or v_profile.verification_evidence_url !~* '^https://[a-z0-9.-]+(:[0-9]+)?(/|$)'
  ) then
    raise exception 'Cannot verify an organiser without a valid HTTPS evidence link';
  end if;

  update public.organizer_profiles
  set verification_status = v_decision,
      verified_by = case when v_decision = 'verified' then v_reviewer else null end,
      verified_at = case when v_decision = 'verified' then pg_catalog.now() else null end,
      reviewed_by = v_reviewer,
      reviewed_at = pg_catalog.now(),
      verification_review_note = v_note
  where id = p_organizer_profile_id;

  insert into public.organizer_verification_reviews (
    organizer_profile_id,
    reviewer_user_id,
    previous_status,
    decision,
    review_note,
    evidence_url_snapshot
  )
  values (
    p_organizer_profile_id,
    v_reviewer,
    v_profile.verification_status,
    v_decision,
    v_note,
    v_profile.verification_evidence_url
  );

  return p_organizer_profile_id;
end;
$$;

revoke all on function private.review_organizer_profile(uuid, text, text) from public, anon, authenticated;
grant execute on function private.review_organizer_profile(uuid, text, text) to authenticated;

create or replace function public.review_organizer_profile(
  p_organizer_profile_id uuid,
  p_decision text,
  p_note text default null
)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select private.review_organizer_profile(p_organizer_profile_id, p_decision, p_note);
$$;

revoke all on function public.review_organizer_profile(uuid, text, text) from public, anon;
grant execute on function public.review_organizer_profile(uuid, text, text) to authenticated;

commit;
