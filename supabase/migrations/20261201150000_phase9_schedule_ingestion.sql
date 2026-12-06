-- CODE NEXUS Phase 9: recurring staging refresh and expiry schedules.
-- Requires Phase 8 pg_cron/pg_net extensions and these Vault secrets:
--   CODE_NEXUS_PROJECT_URL
--   CODE_NEXUS_CRON_SECRET
-- The sources themselves remain disabled until each has passed a live staging run.

begin;

do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    raise exception 'pg_cron must be enabled before scheduling CODE NEXUS jobs';
  end if;
  if not exists (select 1 from pg_extension where extname = 'pg_net') then
    raise exception 'pg_net must be enabled before scheduling CODE NEXUS jobs';
  end if;
end;
$$;

-- Replace only the two jobs owned by CODE NEXUS; leave unrelated cron jobs untouched.
do $$
declare
  v_job_id bigint;
begin
  for v_job_id in
    select jobid
    from cron.job
    where jobname in (
      'code-nexus-refresh-events-hourly',
      'code-nexus-expire-events-daily'
    )
  loop
    perform cron.unschedule(v_job_id);
  end loop;
end;
$$;

select cron.schedule(
  'code-nexus-refresh-events-hourly',
  '0 * * * *',
  $job$
    select net.http_post(
      url := (
        select decrypted_secret
        from vault.decrypted_secrets
        where name = 'CODE_NEXUS_PROJECT_URL'
      ) || '/functions/v1/refresh-events',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-cron-secret', (
          select decrypted_secret
          from vault.decrypted_secrets
          where name = 'CODE_NEXUS_CRON_SECRET'
        )
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 120000
    ) as request_id;
  $job$
);

select cron.schedule(
  'code-nexus-expire-events-daily',
  '30 2 * * *',
  $job$
    select net.http_post(
      url := (
        select decrypted_secret
        from vault.decrypted_secrets
        where name = 'CODE_NEXUS_PROJECT_URL'
      ) || '/functions/v1/expire-events',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-cron-secret', (
          select decrypted_secret
          from vault.decrypted_secrets
          where name = 'CODE_NEXUS_CRON_SECRET'
        )
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 120000
    ) as request_id;
  $job$
);

commit;
