begin;

select plan(2);

select ok(
  exists (select 1 from pg_extension where extname = 'pg_cron'),
  'pg_cron is enabled for scheduled ingestion'
);

select ok(
  exists (select 1 from pg_extension where extname = 'pg_net'),
  'pg_net is enabled for Edge Function invocation'
);

select * from finish();
rollback;
