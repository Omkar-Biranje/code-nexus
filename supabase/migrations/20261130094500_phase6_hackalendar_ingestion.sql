-- CODE NEXUS Phase 6: curated Hackalendar ingestion and provenance-safe persistence.
-- The source is registered disabled; no live ingestion is activated by this migration.

begin;

alter table public.hackathons
  add column if not exists is_cancelled boolean not null default false;

comment on column public.hackathons.is_cancelled is
  'Cancellation state supplied by an external source; NULL source facts do not overwrite a known state.';

-- Whole-row JSON ingestion bypasses ordinary column defaults. Keep safe defaults
-- for the event-origin and cancellation columns when composite rows are inserted.
create or replace function public.apply_hackathon_origin_defaults()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.event_origin is null then
    new.event_origin := 'external';
  end if;

  if new.registration_host_type is null then
    new.registration_host_type := 'unknown';
  end if;

  if new.is_cancelled is null then
    new.is_cancelled := false;
  end if;

  return new;
end;
$$;

drop policy if exists hackathons_public_read_published_nonexpired on public.hackathons;
create policy hackathons_public_read_published_nonexpired
  on public.hackathons
  for select
  to anon, authenticated
  using (
    publication_status = 'published'
    and is_cancelled = false
    and (
      (event_end_at is not null and event_end_at >= now())
      or (event_end_at is null and registration_deadline is not null and registration_deadline >= now())
      or (event_end_at is null and registration_deadline is null and event_start_at is not null and event_start_at >= now())
      or (event_end_at is null and registration_deadline is null and event_start_at is null)
    )
  );

-- Public, human-curated catalogue. It remains disabled until an operator
-- deliberately enables it after proxy and staging checks.
insert into public.ingestion_sources (
  name,
  source_type,
  base_url,
  is_enabled,
  config,
  notes
)
values (
  'Hackalendar',
  'curated_api',
  'https://hackalendar.com/api/events',
  false,
  jsonb_build_object(
    'adapterType', 'hackalendar_json',
    'apiUrl', 'https://hackalendar.com/api/events',
    'documentationUrl', 'https://hackalendar.com/api',
    'allowedHosts', jsonb_build_array('hackalendar.com'),
    'accessVerified', true,
    'termsReviewed', true,
    'trustedCurated', true,
    'pageSize', 100,
    'maxPages', 5,
    'maxRecords', 500
  ),
  'Public human-curated event catalogue. The API event url is the Hackalendar discovery listing, not the organiser event page. Preserve registrationUrl as returned. Attribution appreciated. Source remains disabled until the secure egress proxy is configured and verified.'
)
on conflict (name) do nothing;

-- Preserve the Phase 5B atomic write contract while mapping Phase 5C provenance
-- and cancellation fields. Empty feed values never erase previously populated links.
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
    update public.hackathons as h
    set
      title = v_hackathon.title,
      slug = coalesce(v_hackathon.slug, h.slug),
      description = coalesce(v_hackathon.description, h.description),
      organizer_name = coalesce(v_hackathon.organizer_name, h.organizer_name),
      official_url = coalesce(v_hackathon.official_url, h.official_url),
      registration_url = coalesce(v_hackathon.registration_url, h.registration_url),
      source_name = coalesce(v_hackathon.source_name, h.source_name),
      source_url = coalesce(v_hackathon.source_url, h.source_url),
      source_record_id = coalesce(v_hackathon.source_record_id, h.source_record_id),
      organizer_website_url = coalesce(v_hackathon.organizer_website_url, h.organizer_website_url),
      official_event_url = coalesce(v_hackathon.official_event_url, h.official_event_url),
      discovery_source_url = coalesce(v_hackathon.discovery_source_url, h.discovery_source_url),
      registration_host_type = case
        when v_hackathon.registration_host_type is not null
          and v_hackathon.registration_host_type <> 'unknown'
          then v_hackathon.registration_host_type
        when v_hackathon.registration_url is not null
          and v_hackathon.registration_url is distinct from h.registration_url
          then 'unknown'
        else h.registration_host_type
      end,
      registration_host_name = coalesce(v_hackathon.registration_host_name, h.registration_host_name),
      registration_url_verified_at = case
        when v_hackathon.registration_url is not null
          and v_hackathon.registration_url is distinct from h.registration_url
          then null
        else h.registration_url_verified_at
      end,
      is_cancelled = coalesce(v_hackathon.is_cancelled, h.is_cancelled),
      mode = coalesce(v_hackathon.mode, h.mode),
      location = coalesce(v_hackathon.location, h.location),
      country = coalesce(v_hackathon.country, h.country),
      themes = coalesce(v_hackathon.themes, h.themes),
      skills = coalesce(v_hackathon.skills, h.skills),
      technologies = coalesce(v_hackathon.technologies, h.technologies),
      difficulty = coalesce(v_hackathon.difficulty, h.difficulty),
      eligibility = coalesce(v_hackathon.eligibility, h.eligibility),
      team_size_min = coalesce(v_hackathon.team_size_min, h.team_size_min),
      team_size_max = coalesce(v_hackathon.team_size_max, h.team_size_max),
      prize_description = coalesce(v_hackathon.prize_description, h.prize_description),
      prize_amount = coalesce(v_hackathon.prize_amount, h.prize_amount),
      currency = coalesce(v_hackathon.currency, h.currency),
      entry_fee = coalesce(v_hackathon.entry_fee, h.entry_fee),
      registration_start_at = coalesce(v_hackathon.registration_start_at, h.registration_start_at),
      registration_deadline = coalesce(v_hackathon.registration_deadline, h.registration_deadline),
      event_start_at = coalesce(v_hackathon.event_start_at, h.event_start_at),
      event_end_at = coalesce(v_hackathon.event_end_at, h.event_end_at),
      submission_deadline = coalesce(v_hackathon.submission_deadline, h.submission_deadline),
      confidence_score = v_hackathon.confidence_score,
      first_discovered_at = coalesce(h.first_discovered_at, v_hackathon.first_discovered_at),
      last_checked_at = coalesce(v_hackathon.last_checked_at, h.last_checked_at),
      last_updated_at = now()
    where h.id = v_hackathon_id;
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

revoke all on function public.persist_ingestion_record(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.persist_ingestion_record(uuid, jsonb) to service_role;

commit;
