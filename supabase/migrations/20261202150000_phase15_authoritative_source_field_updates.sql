do $$
declare
  v_definition text;
  v_original text;
begin
  select pg_get_functiondef('public.persist_ingestion_record(uuid,jsonb)'::regprocedure)
    into v_definition;
  v_original := v_definition;

  if position('description = coalesce(v_hackathon.description, h.description),' in v_definition) = 0
    or position('description_source = coalesce(v_hackathon.description_source, h.description_source),' in v_definition) = 0 then
    raise exception 'Expected description assignments were not found in persist_ingestion_record';
  end if;

  v_definition := replace(
    v_definition,
    '      description = coalesce(v_hackathon.description, h.description),',
    '      description = case' || E'\n' ||
    '        when h.description_source = ''enriched_page''' || E'\n' ||
    '          and v_hackathon.description_source = ''metadata_summary''' || E'\n' ||
    '          then h.description' || E'\n' ||
    '        else coalesce(v_hackathon.description, h.description)' || E'\n' ||
    '      end,'
  );

  v_definition := replace(
    v_definition,
    '      description_source = coalesce(v_hackathon.description_source, h.description_source),',
    '      description_source = case' || E'\n' ||
    '        when h.description_source = ''enriched_page''' || E'\n' ||
    '          and v_hackathon.description_source = ''metadata_summary''' || E'\n' ||
    '          then h.description_source' || E'\n' ||
    '        else coalesce(v_hackathon.description_source, h.description_source)' || E'\n' ||
    '      end,'
  );

  v_definition := replace(v_definition,
    '      location = coalesce(v_hackathon.location, h.location),',
    '      location = case when v_payload ? ''location'' then v_hackathon.location else h.location end,');
  v_definition := replace(v_definition,
    '      country = coalesce(v_hackathon.country, h.country),',
    '      country = case when v_payload ? ''country'' then v_hackathon.country else h.country end,');
  v_definition := replace(v_definition,
    '      themes = coalesce(v_hackathon.themes, h.themes),',
    '      themes = case when v_payload ? ''themes'' then v_hackathon.themes else h.themes end,');
  v_definition := replace(v_definition,
    '      difficulty = coalesce(v_hackathon.difficulty, h.difficulty),',
    '      difficulty = case when v_payload ? ''difficulty'' then v_hackathon.difficulty else h.difficulty end,');
  v_definition := replace(v_definition,
    '      eligibility = coalesce(v_hackathon.eligibility, h.eligibility),',
    '      eligibility = case when v_payload ? ''eligibility'' then v_hackathon.eligibility else h.eligibility end,');
  v_definition := replace(v_definition,
    '      team_size_min = coalesce(v_hackathon.team_size_min, h.team_size_min),',
    '      team_size_min = case when v_payload ? ''team_size_min'' then v_hackathon.team_size_min else h.team_size_min end,');
  v_definition := replace(v_definition,
    '      team_size_max = coalesce(v_hackathon.team_size_max, h.team_size_max),',
    '      team_size_max = case when v_payload ? ''team_size_max'' then v_hackathon.team_size_max else h.team_size_max end,');

  if v_definition = v_original then
    raise exception 'persist_ingestion_record was not modified';
  end if;

  execute v_definition;
end $$;
