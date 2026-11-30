begin;

select plan(6);

select ok(
  exists (
    select 1
    from public.ingestion_sources
    where name = 'Brabble.ai'
  ),
  'Brabble API source is registered'
);

select is(
  (select source_type from public.ingestion_sources where name = 'Brabble.ai'),
  'curated_api',
  'Brabble is registered as a curated source, not an event organiser'
);

select is(
  (select is_enabled from public.ingestion_sources where name = 'Brabble.ai'),
  false,
  'Brabble source remains disabled by default'
);

select is(
  (select config ->> 'adapterType' from public.ingestion_sources where name = 'Brabble.ai'),
  'brabble_json',
  'Brabble source selects the dedicated adapter'
);

select is(
  (select config -> 'allowedHosts' from public.ingestion_sources where name = 'Brabble.ai'),
  '["brabble.ai"]'::jsonb,
  'Brabble source allowlists only its documented host'
);

select ok(
  (select notes from public.ingestion_sources where name = 'Brabble.ai') ilike '%attribution%'
    and (select notes from public.ingestion_sources where name = 'Brabble.ai') ilike '%SOURCE_API_KEY_%',
  'Brabble source notes require visible attribution and a server-side API key'
);

select * from finish();
rollback;
