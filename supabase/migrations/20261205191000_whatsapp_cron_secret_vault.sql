begin;

-- Do not embed a cron credential in cron.job.command. The scheduled
-- dispatcher already uses this Vault secret for the same shared cron auth.
select cron.alter_job(
  job_id := 5,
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

commit;
