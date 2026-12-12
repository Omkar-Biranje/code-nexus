begin;

-- Run source discovery twice per hour automatically. Vault secrets are resolved
-- inside the scheduled command at execution time, so a fresh local CI database
-- can still verify that the schedule is installed without provisioned secrets.
do $body$
declare
  v_job_id bigint;
begin
  if to_regprocedure('cron.schedule(text,text,text)') is null then
    raise notice 'pg_cron schedule function is unavailable; source refresh schedule was not changed';
    return;
  end if;

  for v_job_id in
    select jobid from cron.job
    where jobname in (
      'code-nexus-refresh-events-hourly',
      'code-nexus-refresh-events-every-30m'
    )
  loop
    perform cron.unschedule(v_job_id);
  end loop;

  perform cron.schedule(
    'code-nexus-refresh-events-every-30m',
    '*/30 * * * *',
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
end
$body$;

commit;
