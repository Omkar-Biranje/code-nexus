begin;

select plan(3);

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
      'code-nexus-refresh-events-hourly',
      'code-nexus-expire-events-daily'
    )
  ),
  2,
  'hourly refresh and daily expiry schedules are registered'
);

select * from finish();
rollback;
