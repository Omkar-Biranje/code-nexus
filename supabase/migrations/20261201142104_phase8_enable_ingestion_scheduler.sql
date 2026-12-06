-- CODE NEXUS Phase 8: enable the extensions required for scheduled Edge Function calls.
-- Jobs are created only after staging secrets and live ingestion are verified.

begin;

-- The current Hackalendar REST endpoint is single-page (limit <= 200).
-- Keep its source configuration aligned with the adapter; never request offset pages.
update public.ingestion_sources
set config = (config - 'maxPages') || jsonb_build_object(
  'pageSize', 200,
  'maxRecords', 200
)
where name = 'Hackalendar'
  and source_type = 'curated_api'
  and config ->> 'adapterType' = 'hackalendar_json'
  and is_enabled = false;

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

comment on extension pg_cron is
  'Schedules recurring CODE NEXUS ingestion and expiry jobs.';
comment on extension pg_net is
  'Sends asynchronous HTTP requests from scheduled jobs to CODE NEXUS Edge Functions.';

commit;
