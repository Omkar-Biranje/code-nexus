do $$
declare
  v_definition text;
  v_original text;
  v_target text := '      description = coalesce(v_hackathon.description, h.description),';
  v_replacement text := '      description = coalesce(v_hackathon.description, h.description),' || E'\n'
    || '      description_source = coalesce(v_hackathon.description_source, h.description_source),';
begin
  select pg_get_functiondef('public.persist_ingestion_record(uuid,jsonb)'::regprocedure)
    into v_definition;

  v_original := v_definition;
  if position(v_target in v_definition) = 0 then
    if position('description_source = coalesce(v_hackathon.description_source, h.description_source)' in v_definition) > 0 then
      return;
    end if;
    raise exception 'Expected description update statement was not found in persist_ingestion_record';
  end if;

  v_definition := replace(v_definition, v_target, v_replacement);
  if v_definition = v_original then
    raise exception 'persist_ingestion_record update was not modified';
  end if;

  execute v_definition;
end $$;
