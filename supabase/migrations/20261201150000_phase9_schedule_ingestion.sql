-- CODE NEXUS Phase 9: recurring ingestion and expiry schedules.
-- Jobs are installed only when both runtime secrets are present in Vault.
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

do $schedule$
declare
  v_job_id bigint;
begin
  for v_job_id in
    select jobid from cron.job
    where jobname in ('code-nexus-refresh-events-hourly','code-nexus-expire-events-daily')
  loop
    perform cron.unschedule(v_job_id);
  end loop;

  if exists (select 1 from vault.decrypted_secrets where name = 'CODE_NEXUS_PROJECT_URL')
     and exists (select 1 from vault.decrypted_secrets where name = 'CODE_NEXUS_CRON_SECRET') then
    perform cron.schedule(
      'code-nexus-refresh-events-hourly','0 * * * *',
      $job$
        select net.http_post(
          url := (select decrypted_secret from vault.decrypted_secrets where name = 'CODE_NEXUS_PROJECT_URL') || '/functions/v1/refresh-events',
          headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',
            (select decrypted_secret from vault.decrypted_secrets where name = 'CODE_NEXUS_CRON_SECRET')),
          body := '{}'::jsonb, timeout_milliseconds := 120000
        ) as request_id;
      $job$
    );
    perform cron.schedule(
      'code-nexus-expire-events-daily','30 2 * * *',
      $job$
        select net.http_post(
          url := (select decrypted_secret from vault.decrypted_secrets where name = 'CODE_NEXUS_PROJECT_URL') || '/functions/v1/expire-events',
          headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',
            (select decrypted_secret from vault.decrypted_secrets where name = 'CODE_NEXUS_CRON_SECRET')),
          body := '{}'::jsonb, timeout_milliseconds := 120000
        ) as request_id;
      $job$
    );
  else
    raise notice 'CODE NEXUS ingestion schedules paused: configure CODE_NEXUS_PROJECT_URL and CODE_NEXUS_CRON_SECRET in Vault first';
  end if;
end;
$schedule$;

commit;
