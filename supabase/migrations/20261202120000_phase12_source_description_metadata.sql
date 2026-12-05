alter table public.hackathons
  add column if not exists description_source text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'hackathons_description_source_check'
      and conrelid = 'public.hackathons'::regclass
  ) then
    alter table public.hackathons
      add constraint hackathons_description_source_check
      check (description_source is null or description_source in ('source_listing', 'metadata_summary', 'enriched_page'));
  end if;
end $$;

update public.hackathons
set description_source = 'source_listing'
where event_origin = 'external'
  and source_name = 'Hackalendar'
  and nullif(trim(description), '') is not null
  and description_source is null;

with latest_discovered as (
  select distinct on (d.source_id, d.source_record_id)
    d.source_record_id, d.raw_payload
  from public.discovered_events d
  join public.ingestion_sources s on s.id = d.source_id
  where s.name = 'Brabble.ai' and d.source_record_id is not null
  order by d.source_id, d.source_record_id, d.last_seen_at desc
),
summaries as (
  select h.id,
    concat_ws(E'\n',
      'Metadata overview: Brabble.ai does not provide a full organiser-written event brief in this listing. The points below are limited to information supplied by the source.',
      case when nullif(trim(d.raw_payload ->> 'organiser'), '') is not null
        and lower(trim(d.raw_payload ->> 'organiser')) not in ('n/a','na','none','unknown','tbd','see listing','not available')
        then 'Organizer: ' || trim(d.raw_payload ->> 'organiser') end,
      case when nullif(trim(d.raw_payload ->> 'platform'), '') is not null
        and lower(trim(d.raw_payload ->> 'platform')) not in ('n/a','na','none','unknown','tbd','see listing','not available')
        then 'Listed on: ' || trim(d.raw_payload ->> 'platform') end,
      case upper(coalesce(d.raw_payload ->> 'mode',''))
        when 'ONLINE' then 'Format: Online'
        when 'OFFLINE' then 'Format: In person'
        when 'HYBRID' then 'Format: Hybrid'
      end,
      case when nullif(trim(d.raw_payload ->> 'city'), '') is not null
        and lower(trim(d.raw_payload ->> 'city')) not in ('remote','online','virtual','worldwide','global','n/a','na','see listing')
        and trim(d.raw_payload ->> 'city') !~* '^[a-z][a-z0-9-]*20[0-9]{2}$'
        then 'Location or venue: ' || trim(d.raw_payload ->> 'city') end,
      case when nullif(trim(d.raw_payload ->> 'team'), '') is not null
        and lower(trim(d.raw_payload ->> 'team')) not in ('n/a','na','none','unknown','tbd','see listing','not available')
        then 'Team requirement shown by the source: ' || trim(d.raw_payload ->> 'team') end,
      case when nullif(trim(d.raw_payload #>> '{prize,label}'), '') is not null
        and lower(trim(d.raw_payload #>> '{prize,label}')) not in ('n/a','na','none','unknown','tbd','see listing','not available')
        then 'Prize shown by the source: ' || trim(d.raw_payload #>> '{prize,label}') end,
      case when nullif(trim(d.raw_payload ->> 'fee'), '') is not null
        and lower(trim(d.raw_payload ->> 'fee')) not in ('n/a','na','none','unknown','tbd','see listing','not available')
        then 'Entry fee shown by the source: ' || trim(d.raw_payload ->> 'fee') end,
      case when jsonb_typeof(d.raw_payload -> 'eligibility') = 'array'
        then case when jsonb_array_length(d.raw_payload -> 'eligibility') > 0
          then 'Source tags: ' || (
            select string_agg(value, ', ')
            from jsonb_array_elements_text(d.raw_payload -> 'eligibility') as tags(value)
          ) end
      end
    ) as summary
  from public.hackathons h
  join latest_discovered d on d.source_record_id = h.source_record_id
  where h.event_origin = 'external' and h.source_name = 'Brabble.ai'
)
update public.hackathons h
set description = summaries.summary,
    description_source = 'metadata_summary',
    last_updated_at = now()
from summaries
where h.id = summaries.id
  and summaries.summary is not null
  and nullif(trim(h.description), '') is null;

comment on column public.hackathons.description_source is
  'Provenance for the description: source_listing, metadata_summary, or enriched_page. Metadata summaries are explicitly labelled and can be replaced by event-page extraction.';
