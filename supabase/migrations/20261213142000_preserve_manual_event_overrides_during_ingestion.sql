CREATE OR REPLACE FUNCTION public.hackathon_field_has_manual_override(p_hackathon_id uuid, p_field_name text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
  SELECT COALESCE((
    SELECT lower(COALESCE(e.field_sources #>> ARRAY[p_field_name, 'method'], '')) LIKE 'manual_%'
    FROM public.hackathon_enrichment AS e
    WHERE e.hackathon_id = p_hackathon_id
  ), false);
$function$;
REVOKE ALL ON FUNCTION public.hackathon_field_has_manual_override(uuid, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.persist_ingestion_record(p_run_id uuid, p_record jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = ''
AS $function$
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
      title = case when public.hackathon_field_has_manual_override(v_hackathon_id, 'title') then h.title else v_hackathon.title end,
      slug = case when public.hackathon_field_has_manual_override(v_hackathon_id, 'slug') then h.slug else coalesce(v_hackathon.slug, h.slug) end,
      description = case
        when h.description_source = 'enriched_page'
          and v_hackathon.description_source = 'metadata_summary'
          then h.description
        else coalesce(v_hackathon.description, h.description)
      end,
      description_source = case
        when h.description_source = 'enriched_page'
          and v_hackathon.description_source = 'metadata_summary'
          then h.description_source
        else coalesce(v_hackathon.description_source, h.description_source)
      end,
      organizer_name = case when public.hackathon_field_has_manual_override(v_hackathon_id, 'organizer_name') then h.organizer_name else coalesce(v_hackathon.organizer_name, h.organizer_name) end,
      official_url = case when public.hackathon_field_has_manual_override(v_hackathon_id, 'official_url') then h.official_url else coalesce(v_hackathon.official_url, h.official_url) end,
      registration_url = case when public.hackathon_field_has_manual_override(v_hackathon_id, 'registration_url') then h.registration_url else coalesce(v_hackathon.registration_url, h.registration_url) end,
      source_name = coalesce(v_hackathon.source_name, h.source_name),
      source_url = coalesce(v_hackathon.source_url, h.source_url),
      source_record_id = coalesce(v_hackathon.source_record_id, h.source_record_id),
      organizer_website_url = case when public.hackathon_field_has_manual_override(v_hackathon_id, 'organizer_website_url') then h.organizer_website_url else coalesce(v_hackathon.organizer_website_url, h.organizer_website_url) end,
      official_event_url = case when public.hackathon_field_has_manual_override(v_hackathon_id, 'official_event_url') then h.official_event_url else coalesce(v_hackathon.official_event_url, h.official_event_url) end,
      discovery_source_url = case when public.hackathon_field_has_manual_override(v_hackathon_id, 'discovery_source_url') then h.discovery_source_url else coalesce(v_hackathon.discovery_source_url, h.discovery_source_url) end,
      registration_host_type = case
        when public.hackathon_field_has_manual_override(v_hackathon_id, 'registration_host_type') then h.registration_host_type
        when v_hackathon.registration_host_type is not null
          and v_hackathon.registration_host_type <> 'unknown'
          then v_hackathon.registration_host_type
        when v_hackathon.registration_url is not null
          and v_hackathon.registration_url is distinct from h.registration_url
          then 'unknown'
        else h.registration_host_type
      end,
      registration_host_name = case when public.hackathon_field_has_manual_override(v_hackathon_id, 'registration_host_name') then h.registration_host_name else coalesce(v_hackathon.registration_host_name, h.registration_host_name) end,
      registration_url_verified_at = case
        when public.hackathon_field_has_manual_override(v_hackathon_id, 'registration_url') then h.registration_url_verified_at
        when v_hackathon.registration_url is not null
          and v_hackathon.registration_url is distinct from h.registration_url
          then null
        else h.registration_url_verified_at
      end,
      is_cancelled = case when public.hackathon_field_has_manual_override(v_hackathon_id, 'is_cancelled') then h.is_cancelled else coalesce(v_hackathon.is_cancelled, h.is_cancelled) end,
      mode = case when public.hackathon_field_has_manual_override(v_hackathon_id, 'mode') then h.mode else coalesce(v_hackathon.mode, h.mode) end,
      location = case when public.hackathon_field_has_manual_override(v_hackathon_id, 'location') then h.location when v_payload ? 'location' then v_hackathon.location else h.location end,
      country = case when public.hackathon_field_has_manual_override(v_hackathon_id, 'country') then h.country when v_payload ? 'country' then v_hackathon.country else h.country end,
      themes = case when public.hackathon_field_has_manual_override(v_hackathon_id, 'themes') then h.themes when v_payload ? 'themes' then v_hackathon.themes else h.themes end,
      skills = case when public.hackathon_field_has_manual_override(v_hackathon_id, 'skills') then h.skills else coalesce(v_hackathon.skills, h.skills) end,
      technologies = case when public.hackathon_field_has_manual_override(v_hackathon_id, 'technologies') then h.technologies else coalesce(v_hackathon.technologies, h.technologies) end,
      difficulty = case when public.hackathon_field_has_manual_override(v_hackathon_id, 'difficulty') then h.difficulty when v_payload ? 'difficulty' then v_hackathon.difficulty else h.difficulty end,
      eligibility = case when public.hackathon_field_has_manual_override(v_hackathon_id, 'eligibility') then h.eligibility when v_payload ? 'eligibility' then v_hackathon.eligibility else h.eligibility end,
      team_size_min = case when public.hackathon_field_has_manual_override(v_hackathon_id, 'team_size_min') then h.team_size_min when v_payload ? 'team_size_min' then v_hackathon.team_size_min else h.team_size_min end,
      team_size_max = case when public.hackathon_field_has_manual_override(v_hackathon_id, 'team_size_max') then h.team_size_max when v_payload ? 'team_size_max' then v_hackathon.team_size_max else h.team_size_max end,
      prize_description = case when public.hackathon_field_has_manual_override(v_hackathon_id, 'prize_description') then h.prize_description else coalesce(v_hackathon.prize_description, h.prize_description) end,
      prize_amount = case when public.hackathon_field_has_manual_override(v_hackathon_id, 'prize_amount') then h.prize_amount else coalesce(v_hackathon.prize_amount, h.prize_amount) end,
      currency = case when public.hackathon_field_has_manual_override(v_hackathon_id, 'currency') then h.currency else coalesce(v_hackathon.currency, h.currency) end,
      entry_fee = case when public.hackathon_field_has_manual_override(v_hackathon_id, 'entry_fee') then h.entry_fee else coalesce(v_hackathon.entry_fee, h.entry_fee) end,
      registration_start_at = case when public.hackathon_field_has_manual_override(v_hackathon_id, 'registration_start_at') then h.registration_start_at else coalesce(v_hackathon.registration_start_at, h.registration_start_at) end,
      registration_deadline = case when public.hackathon_field_has_manual_override(v_hackathon_id, 'registration_deadline') then h.registration_deadline else coalesce(v_hackathon.registration_deadline, h.registration_deadline) end,
      event_start_at = case when public.hackathon_field_has_manual_override(v_hackathon_id, 'event_start_at') then h.event_start_at else coalesce(v_hackathon.event_start_at, h.event_start_at) end,
      event_end_at = case when public.hackathon_field_has_manual_override(v_hackathon_id, 'event_end_at') then h.event_end_at else coalesce(v_hackathon.event_end_at, h.event_end_at) end,
      submission_deadline = case when public.hackathon_field_has_manual_override(v_hackathon_id, 'submission_deadline') then h.submission_deadline else coalesce(v_hackathon.submission_deadline, h.submission_deadline) end,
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
$function$
;
