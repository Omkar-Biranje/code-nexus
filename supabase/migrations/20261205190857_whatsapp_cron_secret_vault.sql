begin;

-- Do not embed a cron credential in cron.job.command. The staging
-- dispatcher is identified by its stable job name rather than a numeric ID
-- (job IDs differ between databases and are not migration-safe).
do $block$
declare
  v_job_id bigint;
begin
  select jobid into v_job_id
  from cron.job
  where jobname = 'code-nexus-whatsapp-outbox-dispatch'
  order by jobid desc
  limit 1;

  if v_job_id is not null then
    perform cron.alter_job(
      job_id := v_job_id,
      command := $job$
        select net.http_post(
          url := (
            select decrypted_secret
            from vault.decrypted_secrets
            where name = 'CODE_NEXUS_PROJECT_URL'
          ) || '/functions/v1/whatsapp-dispatch',
          headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'x-cron-secret', (
              select decrypted_secret
              from vault.decrypted_secrets
              where name = 'CODE_NEXUS_CRON_SECRET'
            )
          ),
          body := jsonb_build_object('source', 'pg_cron')
        );
      $job$
    );
  end if;
end;
$block$;

commit;
