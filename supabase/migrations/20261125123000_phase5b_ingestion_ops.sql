-- CODE NEXUS Phase 5B: ingestion operations support
-- Additive, non-destructive migration. Does not weaken existing RLS.

begin;

do $$
begin
  if current_setting('server_version_num')::integer < 150000 then
    raise exception 'Phase 5B admin views require PostgreSQL 15 or newer for security_invoker';
  end if;
end;
$$;

-- Allow "review" status for discovered events (used by automated pipeline).
alter table public.ingestion_sources
  alter column is_enabled set default false;

-- Phase 5A stores hackathon update timestamps in last_updated_at, unlike the
-- shared updated_at trigger. Repair the Phase 5A trigger target for updates.
create or replace function public.set_hackathon_last_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.last_updated_at = now();
  return new;
end;
$$;

drop trigger if exists hackathons_set_updated_at on public.hackathons;
create trigger hackathons_set_last_updated_at
before update on public.hackathons
for each row execute function public.set_hackathon_last_updated_at();

alter table public.discovered_events
  drop constraint if exists discovered_events_discovery_status_check;

alter table public.discovered_events
  add constraint discovered_events_discovery_status_check
  check (discovery_status in ('discovered', 'matched', 'rejected', 'imported', 'error', 'review'));

alter table public.ingestion_runs
  add column if not exists lease_expires_at timestamptz;

do $$
begin
  if exists (
    select 1
    from public.ingestion_runs
    where status = 'running'
  ) then
    raise exception 'Reconcile active ingestion runs before enabling atomic source locks';
  end if;
end;
$$;

create unique index if not exists ingestion_runs_one_running_source_idx
  on public.ingestion_runs (source_id)
  where status = 'running';

create or replace function public.claim_ingestion_run(
  p_source_id uuid,
  p_lease_seconds integer default 300
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  claimed_id uuid;
  active_id uuid;
begin
  if p_lease_seconds is null or p_lease_seconds < 60 or p_lease_seconds > 1800 then
    raise exception 'Invalid ingestion lease duration';
  end if;

  update public.ingestion_runs
  set
    status = 'failed',
    finished_at = now(),
    lease_expires_at = null,
    error_message = coalesce(error_message, 'ingestion_lease_expired'),
    metadata = metadata || jsonb_build_object('leaseExpiredAt', now())
  where source_id = p_source_id
    and status = 'running'
    and lease_expires_at <= now();

  insert into public.ingestion_runs (
    source_id,
    status,
    started_at,
    lease_expires_at,
    metadata
  )
  values (
    p_source_id,
    'running',
    now(),
    now() + make_interval(secs => p_lease_seconds),
    '{}'::jsonb
  )
  on conflict (source_id) where status = 'running' do nothing
  returning id into claimed_id;

  if claimed_id is null then
    select id into active_id
    from public.ingestion_runs
    where source_id = p_source_id and status = 'running'
    order by started_at desc
    limit 1;
  end if;

  return jsonb_build_object(
    'runId', claimed_id,
    'acquired', claimed_id is not null,
    'activeRunId', active_id
  );
end;
$$;

create or replace function public.heartbeat_ingestion_run(
  p_run_id uuid,
  p_lease_seconds integer default 300
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_lease_seconds is null or p_lease_seconds < 60 or p_lease_seconds > 1800 then
    raise exception 'Invalid ingestion lease duration';
  end if;

  update public.ingestion_runs
  set lease_expires_at = now() + make_interval(secs => p_lease_seconds)
  where id = p_run_id
    and status = 'running'
    and lease_expires_at > now();
  return found;
end;
$$;

create or replace function public.persist_ingestion_record(
  p_run_id uuid,
  p_record jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_source_id uuid;
  v_source_record_id text;
  v_external_url text;
  v_title text;
  v_status text;
  v_confidence numeric(5,2);
  v_linked_hackathon_id uuid;
  v_hackathon_id uuid;
  v_discovered_event_id uuid;
  v_by_record_id uuid;
  v_by_external_url_id uuid;
  v_payload jsonb;
  v_normalized jsonb;
  v_raw jsonb;
  v_action text;
  v_hackathon public.hackathons%rowtype;
begin
  v_source_id := (p_record ->> 'sourceId')::uuid;
  v_raw := p_record -> 'raw';
  v_normalized := nullif(p_record -> 'normalized', 'null'::jsonb);
  v_status := p_record ->> 'status';
  v_confidence := (p_record ->> 'confidenceScore')::numeric;
  v_linked_hackathon_id := nullif(p_record ->> 'linkedHackathonId', '')::uuid;

  if v_status not in ('discovered', 'matched', 'rejected', 'imported', 'error', 'review') then
    raise exception 'Invalid discovery status';
  end if;

  perform 1
  from public.ingestion_runs
  where id = p_run_id
    and source_id = v_source_id
    and status = 'running'
    and lease_expires_at > now()
  for update;
  if not found then
    raise exception 'Ingestion run lease is no longer active';
  end if;

  v_action := p_record #>> '{hackathonAction,type}';
  if v_action = 'create' then
    v_payload := p_record #> '{hackathonAction,payload}';
    v_payload := v_payload || jsonb_build_object(
      'id', gen_random_uuid(),
      'created_at', now(),
      'last_updated_at', now()
    );
    v_hackathon := jsonb_populate_record(null::public.hackathons, v_payload);
    insert into public.hackathons
    select (v_hackathon).*
    returning id into v_hackathon_id;
  elsif v_action = 'update' then
    v_hackathon_id := (p_record #>> '{hackathonAction,hackathonId}')::uuid;
    v_payload := p_record #> '{hackathonAction,payload}';
    v_hackathon := jsonb_populate_record(null::public.hackathons, v_payload);
    update public.hackathons
    set
      title = v_hackathon.title,
      slug = v_hackathon.slug,
      description = v_hackathon.description,
      organizer_name = v_hackathon.organizer_name,
      official_url = v_hackathon.official_url,
      registration_url = v_hackathon.registration_url,
      source_name = v_hackathon.source_name,
      source_url = v_hackathon.source_url,
      source_record_id = v_hackathon.source_record_id,
      mode = v_hackathon.mode,
      location = v_hackathon.location,
      country = v_hackathon.country,
      themes = v_hackathon.themes,
      skills = v_hackathon.skills,
      technologies = v_hackathon.technologies,
      difficulty = v_hackathon.difficulty,
      eligibility = v_hackathon.eligibility,
      team_size_min = v_hackathon.team_size_min,
      team_size_max = v_hackathon.team_size_max,
      prize_description = v_hackathon.prize_description,
      prize_amount = v_hackathon.prize_amount,
      currency = v_hackathon.currency,
      entry_fee = v_hackathon.entry_fee,
      registration_start_at = v_hackathon.registration_start_at,
      registration_deadline = v_hackathon.registration_deadline,
      event_start_at = v_hackathon.event_start_at,
      event_end_at = v_hackathon.event_end_at,
      submission_deadline = v_hackathon.submission_deadline,
      confidence_score = v_hackathon.confidence_score,
      first_discovered_at = v_hackathon.first_discovered_at,
      last_checked_at = v_hackathon.last_checked_at,
      last_updated_at = now()
    where id = v_hackathon_id;
    if not found then
      raise exception 'Hackathon update target was not found';
    end if;
  elsif v_action is not null then
    raise exception 'Invalid hackathon action';
  end if;

  v_linked_hackathon_id := coalesce(v_hackathon_id, v_linked_hackathon_id);
  v_source_record_id := nullif(coalesce(v_normalized ->> 'sourceRecordId', v_raw ->> 'sourceRecordId'), '');
  v_external_url := nullif(v_raw ->> 'externalUrl', '');
  v_title := coalesce(v_normalized ->> 'title', v_raw ->> 'title');
  if v_source_record_id is null and v_external_url is null then
    raise exception 'Discovered event identity is required';
  end if;

  select id into v_by_record_id
  from public.discovered_events
  where source_id = v_source_id and source_record_id = v_source_record_id
  for update;

  select id into v_by_external_url_id
  from public.discovered_events
  where source_id = v_source_id and external_url = v_external_url
  for update;

  if v_by_record_id is not null
    and v_by_external_url_id is not null
    and v_by_record_id <> v_by_external_url_id then
    raise exception 'Discovered event identity conflict';
  end if;

  v_discovered_event_id := coalesce(v_by_record_id, v_by_external_url_id);
  if v_discovered_event_id is null then
    begin
      insert into public.discovered_events (
        source_id,
        source_record_id,
        external_url,
        title,
        raw_payload,
        normalized_payload,
        discovery_status,
        linked_hackathon_id,
        confidence_score,
        last_seen_at
      )
      values (
        v_source_id,
        v_source_record_id,
        v_external_url,
        v_title,
        coalesce(v_raw -> 'rawPayload', '{}'::jsonb),
        v_normalized,
        v_status,
        v_linked_hackathon_id,
        v_confidence,
        now()
      )
      returning id into v_discovered_event_id;
    exception when unique_violation then
      select id into v_by_record_id
      from public.discovered_events
      where source_id = v_source_id and source_record_id = v_source_record_id;
      select id into v_by_external_url_id
      from public.discovered_events
      where source_id = v_source_id and external_url = v_external_url;
      if v_by_record_id is not null
        and v_by_external_url_id is not null
        and v_by_record_id <> v_by_external_url_id then
        raise exception 'Discovered event identity conflict';
      end if;
      v_discovered_event_id := coalesce(v_by_record_id, v_by_external_url_id);
      if v_discovered_event_id is null then
        raise;
      end if;
    end;
  end if;

  update public.discovered_events
  set
    source_record_id = v_source_record_id,
    external_url = v_external_url,
    title = v_title,
    raw_payload = coalesce(v_raw -> 'rawPayload', '{}'::jsonb),
    normalized_payload = v_normalized,
    discovery_status = v_status,
    linked_hackathon_id = v_linked_hackathon_id,
    confidence_score = v_confidence,
    last_seen_at = now()
  where id = v_discovered_event_id;

  v_hackathon_id := coalesce(v_hackathon_id, v_linked_hackathon_id);
  if v_hackathon_id is not null and nullif(p_record ->> 'historyNotes', '') is not null then
    insert into public.event_source_history (
      hackathon_id,
      source_id,
      discovered_event_id,
      source_name,
      source_url,
      source_record_id,
      confidence_score,
      last_seen_at,
      notes
    )
    values (
      v_hackathon_id,
      v_source_id,
      v_discovered_event_id,
      v_normalized ->> 'sourceName',
      v_normalized ->> 'sourceUrl',
      v_source_record_id,
      v_confidence,
      now(),
      p_record ->> 'historyNotes'
    )
    on conflict (hackathon_id, discovered_event_id)
    do update set
      source_id = excluded.source_id,
      source_name = excluded.source_name,
      source_url = excluded.source_url,
      source_record_id = excluded.source_record_id,
      confidence_score = excluded.confidence_score,
      last_seen_at = excluded.last_seen_at,
      notes = excluded.notes;
  end if;

  if v_action = 'create' and nullif(p_record ->> 'verificationNotes', '') is not null then
    insert into public.event_verification_logs (
      hackathon_id,
      previous_verification_status,
      new_verification_status,
      previous_publication_status,
      new_publication_status,
      notes
    )
    values (
      v_hackathon_id,
      null,
      v_payload ->> 'verification_status',
      null,
      v_payload ->> 'publication_status',
      p_record ->> 'verificationNotes'
    );
  end if;

  return jsonb_build_object(
    'discoveredEventId', v_discovered_event_id,
    'hackathonId', v_hackathon_id
  );
end;
$$;

revoke all on function public.claim_ingestion_run(uuid, integer) from public, anon, authenticated;
revoke all on function public.heartbeat_ingestion_run(uuid, integer) from public, anon, authenticated;
revoke all on function public.persist_ingestion_record(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.claim_ingestion_run(uuid, integer) to service_role;
grant execute on function public.heartbeat_ingestion_run(uuid, integer) to service_role;
grant execute on function public.persist_ingestion_record(uuid, jsonb) to service_role;

-- Admin review queue: unverified hackathons or discovered events needing review.
create or replace view public.admin_review_queue
with (security_invoker = true)
as
select
  h.id as hackathon_id,
  h.title,
  h.organizer_name,
  h.official_url,
  h.registration_url,
  h.source_name,
  h.source_url,
  h.confidence_score,
  h.verification_status,
  h.publication_status,
  h.last_checked_at,
  h.created_at,
  h.last_updated_at as updated_at,
  null::uuid as discovered_event_id
from public.hackathons h
where h.publication_status in ('draft', 'published')
  and h.verification_status in ('pending', 'unverified')
union all
select
  d.linked_hackathon_id as hackathon_id,
  d.title,
  null::text as organizer_name,
  d.external_url as official_url,
  null::text as registration_url,
  s.name as source_name,
  s.base_url as source_url,
  d.confidence_score,
  null::text as verification_status,
  null::text as publication_status,
  d.last_seen_at as last_checked_at,
  d.created_at,
  d.updated_at,
  d.id as discovered_event_id
from public.discovered_events d
left join public.ingestion_sources s on s.id = d.source_id
where d.discovery_status = 'review'
order by updated_at desc;

create or replace view public.ingestion_source_health
with (security_invoker = true)
as
select
  s.id as source_id,
  s.name,
  s.source_type,
  s.base_url,
  s.is_enabled,
  s.updated_at as source_updated_at,
  r.id as last_run_id,
  r.status as last_run_status,
  r.started_at as last_run_started_at,
  r.finished_at as last_run_finished_at,
  r.records_discovered,
  r.records_created,
  r.records_updated,
  r.records_skipped,
  r.error_message as last_error_message
from public.ingestion_sources s
left join lateral (
  select ir.*
  from public.ingestion_runs ir
  where ir.source_id = s.id
  order by ir.created_at desc
  limit 1
) r on true;

-- Expire published hackathons whose end/registration/start date has passed.
-- This does not fabricate data; it only archives already-stale records.
create or replace function public.expire_stale_hackathons()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  affected integer := 0;
begin
  update public.hackathons
  set
    publication_status = 'archived',
    last_checked_at = now(),
    last_updated_at = now()
  where publication_status = 'published'
    and (
      (event_end_at is not null and event_end_at < now())
      or (event_end_at is null and registration_deadline is not null and registration_deadline < now())
      or (event_end_at is null and registration_deadline is null and event_start_at is not null and event_start_at < now())
    );

  get diagnostics affected = row_count;
  return affected;
end;
$$;

revoke all on function public.expire_stale_hackathons() from public;
grant execute on function public.expire_stale_hackathons() to service_role;

-- Invoker-secure views require caller privileges on their base tables. RLS continues
-- to limit authenticated callers to the rows allowed by the Phase 5A policies.
grant select on public.hackathons, public.ingestion_sources, public.ingestion_runs, public.discovered_events
  to authenticated, service_role;

-- Only authenticated admins (filtered by underlying RLS) and trusted server-side
-- service_role callers may access these internal views.
revoke all on public.admin_review_queue, public.ingestion_source_health
  from public, anon, authenticated, service_role;
grant select on public.admin_review_queue, public.ingestion_source_health
  to authenticated, service_role;

commit;