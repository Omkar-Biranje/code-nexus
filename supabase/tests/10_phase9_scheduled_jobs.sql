begin;

select plan(4);

select ok(
  exists (select 1 from pg_extension where extname = 'pg_cron'),
  'pg_cron is enabled for CODE NEXUS schedules'
);

select ok(
  exists (select 1 from pg_extension where extname = 'pg_net'),
  'pg_net is enabled for Edge Function calls'
);

select is(
  (
    select count(*)::integer
    from cron.job
    where jobname in (
      'code-nexus-refresh-events-every-30m',
      'code-nexus-expire-events-daily'
    )
  ),
  2,
  '30-minute refresh and daily expiry schedules are registered'
);

select is(
  (select schedule from cron.job where jobname = 'code-nexus-refresh-events-every-30m'),
  '*/30 * * * *',
  'source discovery automatically runs every thirty minutes'
);

select * from finish();
rollback;
