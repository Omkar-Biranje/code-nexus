-- CODE NEXUS Phase 5C: dual event origin, link provenance and organiser ownership.
-- Additive migration. Existing legacy URL columns remain in place.
-- Hosted events are private drafts until a moderator explicitly verifies/publishes them.

begin;

create table if not exists public.organizer_profiles (
  id uuid primary key default gen_random_uuid(),
  display_name text not null check (char_length(btrim(display_name)) between 2 and 120),
  organizer_type text not null check (
    organizer_type in ('individual', 'company', 'university', 'community', 'nonprofit', 'other')
  ),
  website_url text check (website_url is null or website_url ~* '^https://'),
  description text check (description is null or char_length(description) <= 1200),
  verification_status text not null default 'pending' check (
    verification_status in ('pending', 'verified', 'rejected', 'suspended')
  ),
  verification_evidence_url text check (
    verification_evidence_url is null or verification_evidence_url ~* '^https://'
  ),
  verified_by uuid references auth.users(id) on delete set null,
  verified_at timestamptz,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint organizer_profiles_verified_fields_check check (
    (verification_status = 'verified' and verified_at is not null)
    or verification_status <> 'verified'
  )
);

create index if not exists organizer_profiles_verification_idx
  on public.organizer_profiles (verification_status, created_at desc);

create trigger organizer_profiles_set_updated_at
before update on public.organizer_profiles
for each row execute function public.set_updated_at();

create table if not exists public.organizer_members (
  organizer_profile_id uuid not null references public.organizer_profiles(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  member_role text not null check (member_role in ('owner', 'admin', 'editor')),
  member_status text not null default 'active' check (member_status in ('active', 'pending', 'suspended')),
  invited_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (organizer_profile_id, user_id)
);

create index if not exists organizer_members_user_idx
  on public.organizer_members (user_id, member_status);

create trigger organizer_members_set_updated_at
before update on public.organizer_members
for each row execute function public.set_updated_at();

-- A hosted event must have an accountable organiser and creator.
-- Legacy external events remain external and are not assigned a fictitious owner.
alter table public.hackathons
  add column if not exists event_origin text not null default 'external',
  add column if not exists organizer_profile_id uuid references public.organizer_profiles(id) on delete restrict,
  add column if not exists created_by uuid references auth.users(id) on delete set null,
  add column if not exists organizer_website_url text,
  add column if not exists official_event_url text,
  add column if not exists discovery_source_url text,
  add column if not exists registration_host_type text not null default 'unknown',
  add column if not exists registration_host_name text,
  add column if not exists registration_url_verified_at timestamptz;

alter table public.hackathons
  add constraint hackathons_event_origin_check
    check (event_origin in ('external', 'hosted')),
  add constraint hackathons_hosted_owner_required_check
    check (
      event_origin <> 'hosted'
      or (organizer_profile_id is not null and created_by is not null)
    ),
  add constraint hackathons_organizer_website_https_check
    check (organizer_website_url is null or organizer_website_url ~* '^https://'),
  add constraint hackathons_official_event_https_check
    check (official_event_url is null or official_event_url ~* '^https://'),
  add constraint hackathons_discovery_source_https_check
    check (discovery_source_url is null or discovery_source_url ~* '^https://'),
  add constraint hackathons_registration_host_type_check
    check (
      registration_host_type in (
        'organizer_domain',
        'official_event_platform',
        'third_party_listing',
        'code_nexus',
        'unknown'
      )
    );

create index if not exists hackathons_event_origin_idx
  on public.hackathons (event_origin, publication_status, registration_deadline);
create index if not exists hackathons_organizer_profile_idx
  on public.hackathons (organizer_profile_id)
  where organizer_profile_id is not null;

comment on column public.hackathons.event_origin is
  'external = discovered/organiser-linked event; hosted = created and operated on CODE NEXUS.';
comment on column public.hackathons.organizer_website_url is
  'Organisation home page. Not necessarily the event or registration page.';
comment on column public.hackathons.official_event_url is
  'Official event information page. May be hosted on an event platform chosen by the organiser.';
comment on column public.hackathons.registration_url is
  'Exact registration destination. For external events, only label as official when verified.';
comment on column public.hackathons.discovery_source_url is
  'Listing/feed page where the external event was discovered. Never use as an official registration URL by default.';
comment on column public.hackathons.registration_host_type is
  'Describes who hosts registration; unknown is the safe default until verified.';

-- Keep the meaning of legacy official_url/source_url deliberately unresolved.
-- Do not backfill them into the new explicit fields without source-specific review.

create table if not exists public.event_link_history (
  id uuid primary key default gen_random_uuid(),
  hackathon_id uuid not null references public.hackathons(id) on delete cascade,
  actor_user_id uuid references auth.users(id) on delete set null,
  field_name text not null check (
    field_name in (
      'organizer_website_url',
      'official_event_url',
      'registration_url',
      'discovery_source_url',
      'registration_host_type',
      'registration_host_name'
    )
  ),
  previous_value text,
  new_value text,
  change_note text,
  changed_at timestamptz not null default now()
);

create index if not exists event_link_history_event_idx
  on public.event_link_history (hackathon_id, changed_at desc);

alter table public.organizer_profiles enable row level security;
alter table public.organizer_members enable row level security;
alter table public.event_link_history enable row level security;

create or replace function public.is_organizer_member(
  p_organizer_profile_id uuid,
  p_allowed_roles text[] default null
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.organizer_members om
    where om.organizer_profile_id = p_organizer_profile_id
      and om.user_id = auth.uid()
      and om.member_status = 'active'
      and (p_allowed_roles is null or om.member_role = any (p_allowed_roles))
  );
$$;

revoke all on function public.is_organizer_member(uuid, text[]) from public;
grant execute on function public.is_organizer_member(uuid, text[]) to anon, authenticated;

create or replace function public.can_manage_hackathon(p_hackathon_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_admin(auth.uid())
    or exists (
      select 1
      from public.hackathons h
      where h.id = p_hackathon_id
        and h.event_origin = 'hosted'
        and public.is_organizer_member(h.organizer_profile_id)
    );
$$;

revoke all on function public.can_manage_hackathon(uuid) from public;
grant execute on function public.can_manage_hackathon(uuid) to authenticated;

-- One RPC creates the organiser profile and its first owner membership atomically.
-- Verification remains pending; this does not grant publishing authority.
create or replace function public.request_organizer_profile(
  p_display_name text,
  p_organizer_type text,
  p_website_url text default null,
  p_description text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_user_id uuid := auth.uid();
  v_profile_id uuid;
  v_name text := btrim(coalesce(p_display_name, ''));
  v_type text := lower(btrim(coalesce(p_organizer_type, '')));
  v_website text := nullif(btrim(coalesce(p_website_url, '')), '');
  v_description text := nullif(btrim(coalesce(p_description, '')), '');
begin
  if v_user_id is null then
    raise exception 'Authentication is required';
  end if;

  if char_length(v_name) < 2 or char_length(v_name) > 120 then
    raise exception 'Organiser name must be between 2 and 120 characters';
  end if;

  if v_type not in ('individual', 'company', 'university', 'community', 'nonprofit', 'other') then
    raise exception 'Invalid organiser type';
  end if;

  if v_website is not null and v_website !~* '^https://[a-z0-9.-]+(:[0-9]+)?(/|$)' then
    raise exception 'Organiser website must be a valid HTTPS URL';
  end if;

  insert into public.organizer_profiles (
    display_name,
    organizer_type,
    website_url,
    description,
    created_by
  )
  values (
    v_name,
    v_type,
    v_website,
    left(v_description, 1200),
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

revoke all on function public.request_organizer_profile(text, text, text, text) from public, anon;
grant execute on function public.request_organizer_profile(text, text, text, text) to authenticated;

-- Organiser users may edit profile details, but only a protected admin may verify,
-- reject, suspend or otherwise change the organiser's trust state.
create or replace function public.guard_organizer_profile_trust_fields()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if not public.is_admin(auth.uid()) and (
    new.created_by is distinct from old.created_by
    or new.verification_status is distinct from old.verification_status
    or new.verification_evidence_url is distinct from old.verification_evidence_url
    or new.verified_by is distinct from old.verified_by
    or new.verified_at is distinct from old.verified_at
  ) then
    raise exception 'Only platform moderators may change organiser verification fields';
  end if;
  return new;
end;
$$;

create trigger organizer_profiles_guard_trust_fields
before update on public.organizer_profiles
for each row execute function public.guard_organizer_profile_trust_fields();

-- Organiser members may not transfer an event to a different owner or convert an
-- external event into a hosted event. Those changes require a protected admin.
create or replace function public.guard_hackathon_origin_owner()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if not public.is_admin(auth.uid()) and (
    new.event_origin is distinct from old.event_origin
    or new.organizer_profile_id is distinct from old.organizer_profile_id
    or new.created_by is distinct from old.created_by
  ) then
    raise exception 'Only platform administrators may change event origin or ownership';
  end if;
  return new;
end;
$$;

create trigger hackathons_guard_origin_owner
before update on public.hackathons
for each row execute function public.guard_hackathon_origin_owner();

-- Append-only audit trail for changes to event destinations and provenance.
create or replace function public.record_hackathon_link_changes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.organizer_website_url is distinct from old.organizer_website_url then
    insert into public.event_link_history (hackathon_id, actor_user_id, field_name, previous_value, new_value)
    values (new.id, auth.uid(), 'organizer_website_url', old.organizer_website_url, new.organizer_website_url);
  end if;
  if new.official_event_url is distinct from old.official_event_url then
    insert into public.event_link_history (hackathon_id, actor_user_id, field_name, previous_value, new_value)
    values (new.id, auth.uid(), 'official_event_url', old.official_event_url, new.official_event_url);
  end if;
  if new.registration_url is distinct from old.registration_url then
    insert into public.event_link_history (hackathon_id, actor_user_id, field_name, previous_value, new_value)
    values (new.id, auth.uid(), 'registration_url', old.registration_url, new.registration_url);
  end if;
  if new.discovery_source_url is distinct from old.discovery_source_url then
    insert into public.event_link_history (hackathon_id, actor_user_id, field_name, previous_value, new_value)
    values (new.id, auth.uid(), 'discovery_source_url', old.discovery_source_url, new.discovery_source_url);
  end if;
  if new.registration_host_type is distinct from old.registration_host_type then
    insert into public.event_link_history (hackathon_id, actor_user_id, field_name, previous_value, new_value)
    values (new.id, auth.uid(), 'registration_host_type', old.registration_host_type, new.registration_host_type);
  end if;
  if new.registration_host_name is distinct from old.registration_host_name then
    insert into public.event_link_history (hackathon_id, actor_user_id, field_name, previous_value, new_value)
    values (new.id, auth.uid(), 'registration_host_name', old.registration_host_name, new.registration_host_name);
  end if;
  return new;
end;
$$;

create trigger hackathons_record_link_changes
after update on public.hackathons
for each row execute function public.record_hackathon_link_changes();

-- Public organiser profiles expose only verified profiles. Pending profiles are
-- visible to their creator/members and platform administrators.
create policy organizer_profiles_read_verified_or_member
  on public.organizer_profiles
  for select
  to anon, authenticated
  using (
    verification_status = 'verified'
    or created_by = auth.uid()
    or public.is_organizer_member(id)
    or public.is_admin(auth.uid())
  );

create policy organizer_profiles_update_owner_admin
  on public.organizer_profiles
  for update
  to authenticated
  using (
    public.is_admin(auth.uid())
    or public.is_organizer_member(id, array['owner', 'admin'])
  )
  with check (
    public.is_admin(auth.uid())
    or public.is_organizer_member(id, array['owner', 'admin'])
  );

create policy organizer_profiles_admin_delete
  on public.organizer_profiles
  for delete
  to authenticated
  using (public.is_admin(auth.uid()));

-- Members may read their own membership and the active member list of their
-- organiser profile. Only platform admins can alter memberships in this phase.
create policy organizer_members_read_self_or_org
  on public.organizer_members
  for select
  to authenticated
  using (
    user_id = auth.uid()
    or public.is_organizer_member(organizer_profile_id)
    or public.is_admin(auth.uid())
  );

create policy organizer_members_admin_manage
  on public.organizer_members
  for all
  to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

create policy event_link_history_admin_or_organizer_read
  on public.event_link_history
  for select
  to authenticated
  using (public.can_manage_hackathon(hackathon_id));

-- Organisers must be able to read their own hosted drafts and event management records.
-- This does not make pending/draft records public; the policy is membership-scoped.
create policy hackathons_organizer_read_owned_hosted
  on public.hackathons
  for select
  to authenticated
  using (
    event_origin = 'hosted'
    and organizer_profile_id is not null
    and public.is_organizer_member(organizer_profile_id)
  );

-- Organiser can create a hosted draft only for a profile where they are owner/admin.
-- No client-created row can self-publish or self-verify an event.
create policy hackathons_organizer_create_hosted_draft
  on public.hackathons
  for insert
  to authenticated
  with check (
    event_origin = 'hosted'
    and organizer_profile_id is not null
    and created_by = auth.uid()
    and public.is_organizer_member(organizer_profile_id, array['owner', 'admin'])
    and publication_status = 'draft'
    and verification_status in ('unverified', 'pending')
  );

create policy hackathons_organizer_update_hosted_draft
  on public.hackathons
  for update
  to authenticated
  using (
    event_origin = 'hosted'
    and public.is_organizer_member(organizer_profile_id, array['owner', 'admin', 'editor'])
  )
  with check (
    event_origin = 'hosted'
    and organizer_profile_id is not null
    and public.is_organizer_member(organizer_profile_id, array['owner', 'admin', 'editor'])
    and publication_status = 'draft'
    and verification_status in ('unverified', 'pending', 'rejected')
  );

commit;
