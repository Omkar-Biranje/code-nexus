-- CODE NEXUS Phase 8: enable the extensions required for scheduled Edge Function calls.
-- Jobs are created only after staging secrets and live ingestion are verified.

begin;

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

comment on extension pg_cron is
  'Schedules recurring CODE NEXUS ingestion and expiry jobs.';
comment on extension pg_net is
  'Sends asynchronous HTTP requests from scheduled jobs to CODE NEXUS Edge Functions.';

commit;
