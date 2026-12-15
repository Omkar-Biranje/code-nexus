-- CODE NEXUS Phase 5A: real database and hackathon data foundation
-- Version-controlled schema for Supabase/PostgreSQL.
-- Unknown values must remain NULL. Do not fabricate data.

begin;

create extension if not exists pgcrypto;

-- Production had the Phase 5A objects created before migration history was enabled.
-- Rebuild only the original Phase 5A policies/triggers safely so this baseline can
-- be adopted into the tracked migration sequence without dropping any tables/data.
do $baseline$
declare r record;
begin
  for r in
    select tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename = any (array[
        'admin_users','hackathons','ingestion_sources','ingestion_runs',
        'discovered_events','event_source_history','event_verification_logs','saved_hackathons'
      ])
  loop
    execute format('drop policy if exists %I on public.%I', r.policyname, r.tablename);
  end loop;
end
$baseline$;

do $baseline_triggers$
begin
  if to_regclass('public.hackathons') is not null then
    execute 'drop trigger if exists hackathons_set_updated_at on public.hackathons';
  end if;
  if to_regclass('public.ingestion_sources') is not null then
    execute 'drop trigger if exists ingestion_sources_set_updated_at on public.ingestion_sources';
  end if;
  if to_regclass('public.discovered_events') is not null then
    execute 'drop trigger if exists discovered_events_set_updated_at on public.discovered_events';
  end if;
end
$baseline_triggers$;

-- Updated-at trigger helper
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Admin membership table. Membership must be granted explicitly by trusted operators
-- (for example via Supabase SQL editor/service role). No signup path grants access.
create table if not exists public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  granted_by uuid references auth.users(id) on delete set null,
  note text,
  created_at timestamptz not null default now()
);

create or replace function public.is_admin(uid uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.admin_users au
    where au.user_id = uid
  );
$$;

revoke all on function public.is_admin(uuid) from public;
grant execute on function public.is_admin(uuid) to anon, authenticated;

-- Core hackathon records (publicly readable only when published and non-expired per RLS)
create table if not exists public.hackathons (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) > 0),
  slug text unique,
  description text,
  organizer_name text,
  official_url text,
  registration_url text,
  source_name text,
  source_url text,
  source_record_id text,
  mode text check (mode in ('online', 'in_person', 'hybrid', 'unknown')),
  location text,
  country text,
  themes text[],
  skills text[],
  technologies text[],
  difficulty text,
  eligibility text,
  eligible_branches text[],
  eligible_years text[],
  team_size_min integer check (team_size_min is null or team_size_min >= 1),
  team_size_max integer check (team_size_max is null or team_size_max >= 1),
  prize_description text,
  prize_amount numeric(12,2) check (prize_amount is null or prize_amount >= 0),
  currency text,
  entry_fee numeric(12,2) check (entry_fee is null or entry_fee >= 0),
  registration_start_at timestamptz,
  registration_deadline timestamptz,
  event_start_at timestamptz,
  event_end_at timestamptz,
  submission_deadline timestamptz,
  verification_status text not null default 'unverified' check (verification_status in ('unverified', 'pending', 'verified', 'rejected')),
  publication_status text not null default 'draft' check (publication_status in ('draft', 'published', 'archived')),
  confidence_score numeric(5,2) check (confidence_score is null or (confidence_score >= 0 and confidence_score <= 100)),
  first_discovered_at timestamptz,
  last_checked_at timestamptz,
  last_updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint hackathons_team_size_range check (
    team_size_min is null or team_size_max is null or team_size_min <= team_size_max
  ),
  constraint hackathons_registration_dates_order check (
    registration_start_at is null or registration_deadline is null or registration_start_at <= registration_deadline
  ),
  constraint hackathons_event_dates_order check (
    event_start_at is null or event_end_at is null or event_start_at <= event_end_at
  ),
  constraint hackathons_registration_before_event_end check (
    registration_deadline is null or event_end_at is null or registration_deadline <= event_end_at
  ),
  constraint hackathons_submission_after_event_start check (
    submission_deadline is null or event_start_at is null or submission_deadline >= event_start_at
  ),
  constraint hackathons_submission_before_event_end check (
    submission_deadline is null or event_end_at is null or submission_deadline <= event_end_at
  ),
  constraint hackathons_official_url_format check (
    official_url is null or official_url ~* '^https?://'
  ),
  constraint hackathons_registration_url_format check (
    registration_url is null or registration_url ~* '^https?://'
  )
);

-- Exact duplicate guard for official URLs when present. Normalized/cross-source duplicates
-- are tracked via event_source_history/discovered_events and application validation.
create unique index if not exists hackathons_official_url_unique_idx
  on public.hackathons (official_url)
  where official_url is not null;

create index if not exists hackathons_publication_status_idx on public.hackathons (publication_status);
create index if not exists hackathons_verification_status_idx on public.hackathons (verification_status);
create index if not exists hackathons_registration_deadline_idx on public.hackathons (registration_deadline);
create index if not exists hackathons_event_start_at_idx on public.hackathons (event_start_at);
create index if not exists hackathons_event_end_at_idx on public.hackathons (event_end_at);
create index if not exists hackathons_last_checked_at_idx on public.hackathons (last_checked_at desc);
create index if not exists hackathons_mode_idx on public.hackathons (mode);
create index if not exists hackathons_country_idx on public.hackathons (country);
create index if not exists hackathons_difficulty_idx on public.hackathons (difficulty);
create index if not exists hackathons_title_idx on public.hackathons using gin (to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(description, '') || ' ' || coalesce(organizer_name, '')));
create index if not exists hackathons_themes_idx on public.hackathons using gin (themes);
create index if not exists hackathons_skills_idx on public.hackathons using gin (skills);
create index if not exists hackathons_technologies_idx on public.hackathons using gin (technologies);

create trigger hackathons_set_updated_at
before update on public.hackathons
for each row execute function public.set_updated_at();

create table if not exists public.ingestion_sources (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  source_type text not null,
  base_url text check (base_url is null or base_url ~* '^https?://'),
  is_enabled boolean not null default true,
  config jsonb not null default '{}'::jsonb,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (name)
);

create trigger ingestion_sources_set_updated_at
before update on public.ingestion_sources
for each row execute function public.set_updated_at();

create table if not exists public.ingestion_runs (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.ingestion_sources(id) on delete cascade,
  status text not null check (status in ('queued', 'running', 'succeeded', 'failed', 'cancelled')),
  started_at timestamptz,
  finished_at timestamptz,
  records_discovered integer not null default 0 check (records_discovered >= 0),
  records_created integer not null default 0 check (records_created >= 0),
  records_updated integer not null default 0 check (records_updated >= 0),
  records_skipped integer not null default 0 check (records_skipped >= 0),
  error_message text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists ingestion_runs_source_id_idx on public.ingestion_runs (source_id, created_at desc);
create index if not exists ingestion_runs_status_idx on public.ingestion_runs (status, created_at desc);

create table if not exists public.discovered_events (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.ingestion_sources(id) on delete cascade,
  source_record_id text,
  external_url text check (external_url is null or external_url ~* '^https?://'),
  title text,
  raw_payload jsonb not null default '{}'::jsonb,
  normalized_payload jsonb,
  discovery_status text not null default 'discovered' check (discovery_status in ('discovered', 'matched', 'rejected', 'imported', 'error')),
  linked_hackathon_id uuid references public.hackathons(id) on delete set null,
  confidence_score numeric(5,2) check (confidence_score is null or (confidence_score >= 0 and confidence_score <= 100)),
  discovered_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint discovered_events_source_identity check (
    source_record_id is not null or external_url is not null
  )
);

create unique index if not exists discovered_events_source_record_unique_idx
  on public.discovered_events (source_id, source_record_id)
  where source_record_id is not null;
create unique index if not exists discovered_events_source_url_unique_idx
  on public.discovered_events (source_id, external_url)
  where external_url is not null;
create index if not exists discovered_events_linked_hackathon_idx on public.discovered_events (linked_hackathon_id);

create trigger discovered_events_set_updated_at
before update on public.discovered_events
for each row execute function public.set_updated_at();

create table if not exists public.event_source_history (
  id uuid primary key default gen_random_uuid(),
  hackathon_id uuid not null references public.hackathons(id) on delete cascade,
  source_id uuid references public.ingestion_sources(id) on delete set null,
  discovered_event_id uuid references public.discovered_events(id) on delete set null,
  source_name text,
  source_url text check (source_url is null or source_url ~* '^https?://'),
  source_record_id text,
  confidence_score numeric(5,2) check (confidence_score is null or (confidence_score >= 0 and confidence_score <= 100)),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  notes text,
  created_at timestamptz not null default now(),
  unique (hackathon_id, source_id, source_record_id),
  unique (hackathon_id, discovered_event_id)
);

create index if not exists event_source_history_hackathon_idx on public.event_source_history (hackathon_id, last_seen_at desc);

create table if not exists public.event_verification_logs (
  id uuid primary key default gen_random_uuid(),
  hackathon_id uuid not null references public.hackathons(id) on delete cascade,
  actor_user_id uuid references auth.users(id) on delete set null,
  previous_verification_status text,
  new_verification_status text,
  previous_publication_status text,
  new_publication_status text,
  evidence_url text check (evidence_url is null or evidence_url ~* '^https?://'),
  notes text,
  checked_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists event_verification_logs_hackathon_idx on public.event_verification_logs (hackathon_id, checked_at desc);

create table if not exists public.saved_hackathons (
  user_id uuid not null references auth.users(id) on delete cascade,
  hackathon_id uuid not null references public.hackathons(id) on delete cascade,
  notes text,
  saved_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  primary key (user_id, hackathon_id)
);

create index if not exists saved_hackathons_hackathon_idx on public.saved_hackathons (hackathon_id);

-- Row Level Security
alter table public.admin_users enable row level security;
alter table public.hackathons enable row level security;
alter table public.ingestion_sources enable row level security;
alter table public.ingestion_runs enable row level security;
alter table public.discovered_events enable row level security;
alter table public.event_source_history enable row level security;
alter table public.event_verification_logs enable row level security;
alter table public.saved_hackathons enable row level security;

-- Admin membership: only admins can read/manage membership. No self-service grants.
create policy admin_users_select_admin_only
  on public.admin_users
  for select
  to authenticated
  using (public.is_admin(auth.uid()));

create policy admin_users_insert_admin_only
  on public.admin_users
  for insert
  to authenticated
  with check (public.is_admin(auth.uid()));

create policy admin_users_update_admin_only
  on public.admin_users
  for update
  to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

create policy admin_users_delete_admin_only
  on public.admin_users
  for delete
  to authenticated
  using (public.is_admin(auth.uid()));

-- Hackathons: public/anon can read published, non-expired event records.
-- "Non-expired" is interpreted as event not ended when end date is known; otherwise
-- registration not closed when only deadline/start is known; otherwise date-unknown records
-- remain readable while published (unknown dates stay NULL, never fabricated).
create policy hackathons_public_read_published_nonexpired
  on public.hackathons
  for select
  to anon, authenticated
  using (
    publication_status = 'published'
    and (
      (event_end_at is not null and event_end_at >= now())
      or (event_end_at is null and registration_deadline is not null and registration_deadline >= now())
      or (event_end_at is null and registration_deadline is null and event_start_at is not null and event_start_at >= now())
      or (event_end_at is null and registration_deadline is null and event_start_at is null)
    )
  );

create policy hackathons_admin_select_all
  on public.hackathons
  for select
  to authenticated
  using (public.is_admin(auth.uid()));

create policy hackathons_admin_insert
  on public.hackathons
  for insert
  to authenticated
  with check (public.is_admin(auth.uid()));

create policy hackathons_admin_update
  on public.hackathons
  for update
  to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

create policy hackathons_admin_delete
  on public.hackathons
  for delete
  to authenticated
  using (public.is_admin(auth.uid()));

-- Ingestion and verification internals: admins only.
create policy ingestion_sources_admin_all
  on public.ingestion_sources
  for all
  to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

create policy ingestion_runs_admin_all
  on public.ingestion_runs
  for all
  to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

create policy discovered_events_admin_all
  on public.discovered_events
  for all
  to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

create policy event_source_history_admin_all
  on public.event_source_history
  for all
  to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

create policy event_verification_logs_admin_select
  on public.event_verification_logs
  for select
  to authenticated
  using (public.is_admin(auth.uid()));

create policy event_verification_logs_admin_insert
  on public.event_verification_logs
  for insert
  to authenticated
  with check (public.is_admin(auth.uid()));

create policy event_verification_logs_admin_update
  on public.event_verification_logs
  for update
  to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

create policy event_verification_logs_admin_delete
  on public.event_verification_logs
  for delete
  to authenticated
  using (public.is_admin(auth.uid()));

-- Saved hackathons: authenticated students manage only their own records.
-- Access is limited to hackathons the user can read (published/non-expired via RLS).
create policy saved_hackathons_select_own
  on public.saved_hackathons
  for select
  to authenticated
  using (auth.uid() = user_id);

create policy saved_hackathons_insert_own
  on public.saved_hackathons
  for insert
  to authenticated
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.hackathons h
      where h.id = hackathon_id
    )
  );

create policy saved_hackathons_update_own
  on public.saved_hackathons
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy saved_hackathons_delete_own
  on public.saved_hackathons
  for delete
  to authenticated
  using (auth.uid() = user_id);

commit;
