begin;

-- Source sync is fully scheduled; run it every 30 minutes rather than hourly.
-- Keep the existing daily expiry schedule intact and replace only the Code Nexus
-- source-refresh job. Vault values are read at execution time, never embedded.
do $body$
declare
  v_project_url text;
  v_cron_secret text;
  v_job_id bigint;
begin
  if to_regclass('vault.decrypted_secrets') is null
     or to_regprocedure('cron.schedule(text,text,text)') is null then
    raise notice 'Vault or pg_cron schedule function is unavailable; leaving existing refresh schedule unchanged';
    return;
  end if;

  select decrypted_secret into v_project_url
  from vault.decrypted_secrets
  where name='CODE_NEXUS_PROJECT_URL'
  limit 1;

  select decrypted_secret into v_cron_secret
  from vault.decrypted_secrets
  where name='CODE_NEXUS_CRON_SECRET'
  limit 1;

  if coalesce(v_project_url,'')='' or coalesce(v_cron_secret,'')='' then
    raise notice 'Code Nexus cron Vault secrets are missing; leaving existing refresh schedule unchanged';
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
    format(
      'select net.http_post(url := %L, headers := jsonb_build_object(''Content-Type'',''application/json'',''x-cron-secret'',%L), body := ''{}''::jsonb, timeout_milliseconds := 120000);',
      rtrim(v_project_url,'/') || '/functions/v1/refresh-events',
      v_cron_secret
    )
  );
end
$body$;

commit;
