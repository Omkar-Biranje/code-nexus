-- Phase 5B Supabase Cron templates.
-- Configure pg_cron, pg_net, Vault, Edge secrets, and the project URL before scheduling.
-- Store the same PHASE5B_CRON_SECRET value in Edge Function secrets and Vault secret
-- `phase5b_cron_secret`; never place the secret value in this SQL file.

-- Example: expire stale hackathons hourly
select cron.schedule(
  'code-nexus-expire-stale-hackathons',
  '0 * * * *',
  $$select public.expire_stale_hackathons();$$
);

-- Scheduled refresh uses an Edge Function secret read from Vault at execution time.
select cron.schedule(
  'code-nexus-refresh-enabled-sources',
  '0 2 * * *',
  $$
  select net.http_post(
    url := 'https://<project-ref>.supabase.co/functions/v1/refresh-events',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (
        select decrypted_secret
        from vault.decrypted_secrets
        where name = 'phase5b_cron_secret'
      )
    ),
    body := '{}'::jsonb
  );
  $$
);

-- The SQL expiration job runs as its scheduling database role and does not require
-- an Edge Function or a secret in SQL.