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

select ok(
  case
    when exists (select 1 from vault.decrypted_secrets where name = 'CODE_NEXUS_PROJECT_URL')
     and exists (select 1 from vault.decrypted_secrets where name = 'CODE_NEXUS_CRON_SECRET')
    then (
      select count(*) = 2
      from cron.job
      where jobname in (
        'code-nexus-refresh-events-every-30m',
        'code-nexus-expire-events-daily'
      )
    )
    else not exists (
      select 1 from cron.job
      where jobname in (
        'code-nexus-refresh-events-every-30m',
        'code-nexus-expire-events-daily'
      )
    )
  end,
  'refresh and expiry schedules exist only when both Vault secrets are configured'
);

select ok(
  case
    when exists (select 1 from vault.decrypted_secrets where name = 'CODE_NEXUS_PROJECT_URL')
     and exists (select 1 from vault.decrypted_secrets where name = 'CODE_NEXUS_CRON_SECRET')
    then coalesce(
      (select schedule = '*/30 * * * *'
       from cron.job where jobname = 'code-nexus-refresh-events-every-30m'),
      false
    )
    else not exists (
      select 1 from cron.job where jobname = 'code-nexus-refresh-events-every-30m'
    )
  end,
  'source discovery uses a 30-minute schedule when enabled and remains paused otherwise'
);

select * from finish();
rollback;
