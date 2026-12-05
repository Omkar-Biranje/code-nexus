-- Secure, consent-gated WhatsApp delivery pipeline.
-- Meta provider credentials are Edge Function secrets; never store tokens in SQL.
begin;

create table if not exists public.whatsapp_link_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  phone_e164 text not null check (phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  code_hash text not null unique,
  attempts smallint not null default 0 check (attempts between 0 and 5),
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists whatsapp_link_codes_phone_expiry_idx
  on public.whatsapp_link_codes(phone_e164, expires_at desc)
  where consumed_at is null;

create table if not exists public.whatsapp_notification_outbox (
  id uuid primary key default gen_random_uuid(),
  notification_id uuid not null unique references public.user_notifications(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  phone_e164 text not null check (phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  title text not null check (char_length(title) between 1 and 160),
  body text not null default '' check (char_length(body) <= 600),
  template_name text not null default 'code_nexus_notification',
  template_language text not null default 'en_US',
  status text not null default 'queued'
    check (status in ('queued','processing','sent','delivered','read','failed','cancelled')),
  attempt_count smallint not null default 0 check (attempt_count between 0 and 5),
  next_attempt_at timestamptz not null default now(),
  locked_at timestamptz,
  provider_message_id text unique,
  last_error text,
  sent_at timestamptz,
  delivered_at timestamptz,
  read_at timestamptz,
  failed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists whatsapp_outbox_queue_idx
  on public.whatsapp_notification_outbox(next_attempt_at,created_at)
  where status='queued';

create table if not exists public.whatsapp_webhook_receipts (
  event_key text primary key,
  received_at timestamptz not null default now()
);


create unique index if not exists notification_preferences_whatsapp_phone_uidx
  on public.notification_preferences(whatsapp_phone)
  where whatsapp_enabled is true and whatsapp_phone is not null;

alter table public.whatsapp_link_codes enable row level security;
alter table public.whatsapp_notification_outbox enable row level security;
alter table public.whatsapp_webhook_receipts enable row level security;
revoke all on table public.whatsapp_link_codes from public,anon,authenticated;
revoke all on table public.whatsapp_notification_outbox from public,anon,authenticated;
revoke all on table public.whatsapp_webhook_receipts from public,anon,authenticated;
grant all on table public.whatsapp_link_codes to service_role;
grant all on table public.whatsapp_notification_outbox to service_role;
grant all on table public.whatsapp_webhook_receipts to service_role;

create or replace function public.guard_whatsapp_preference_changes()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $body$
begin
  if coalesce(auth.role(),'') = 'service_role'
     or public.is_admin(auth.uid()) then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.whatsapp_enabled is true
       or new.whatsapp_phone is not null
       or new.whatsapp_verified_at is not null
       or new.whatsapp_opted_in_at is not null
       or new.whatsapp_opted_out_at is not null then
      raise exception 'WhatsApp consent and verification must be managed through the secure linking flow';
    end if;
    return new;
  end if;

  if new.whatsapp_enabled is distinct from old.whatsapp_enabled
     or new.whatsapp_phone is distinct from old.whatsapp_phone
     or new.whatsapp_verified_at is distinct from old.whatsapp_verified_at
     or new.whatsapp_opted_in_at is distinct from old.whatsapp_opted_in_at
     or new.whatsapp_opted_out_at is distinct from old.whatsapp_opted_out_at then
    raise exception 'WhatsApp phone, consent and verification fields are server-managed';
  end if;

  return new;
end;
$body$;

revoke all on function public.guard_whatsapp_preference_changes() from public,anon,authenticated;

drop trigger if exists notification_preferences_guard_whatsapp on public.notification_preferences;
create trigger notification_preferences_guard_whatsapp
before insert or update on public.notification_preferences
for each row execute function public.guard_whatsapp_preference_changes();

create or replace function public.enqueue_whatsapp_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $body$
declare
  v_preferences public.notification_preferences%rowtype;
begin
  if new.notification_type not in (
    'team_invite','join_request','join_accepted','join_rejected',
    'task_assigned','task_updated','task_due','hackathon_deadline'
  ) then
    return new;
  end if;

  select * into v_preferences
  from public.notification_preferences
  where user_id = new.user_id;

  if not found
     or v_preferences.whatsapp_enabled is not true
     or v_preferences.whatsapp_phone is null
     or v_preferences.whatsapp_verified_at is null
     or v_preferences.whatsapp_opted_in_at is null
     or v_preferences.whatsapp_opted_out_at is not null then
    return new;
  end if;

  insert into public.whatsapp_notification_outbox(
    notification_id,user_id,phone_e164,title,body
  )
  values (
    new.id,new.user_id,v_preferences.whatsapp_phone,
    left(new.title,160),left(coalesce(new.body,''),600)
  )
  on conflict(notification_id) do nothing;

  return new;
end;
$body$;

revoke all on function public.enqueue_whatsapp_notification() from public,anon,authenticated;

drop trigger if exists user_notifications_enqueue_whatsapp on public.user_notifications;
create trigger user_notifications_enqueue_whatsapp
after insert on public.user_notifications
for each row execute function public.enqueue_whatsapp_notification();

create or replace function public.claim_whatsapp_notification_outbox(p_batch_size integer default 25)
returns setof public.whatsapp_notification_outbox
language plpgsql
security definer
set search_path = ''
as $body$
begin
  update public.whatsapp_notification_outbox
  set status='failed',
      failed_at=coalesce(failed_at,now()),
      locked_at=null,
      last_error=coalesce(last_error,'worker_lock_expired_after_final_attempt'),
      updated_at=now()
  where status='processing'
    and locked_at < now()-interval '5 minutes'
    and attempt_count >= 5;

  return query
  with candidates as (
    select id
    from public.whatsapp_notification_outbox
    where (
        (status='queued' and next_attempt_at <= now())
        or (status='processing' and locked_at < now()-interval '5 minutes')
      )
      and attempt_count < 5
    order by next_attempt_at,created_at
    for update skip locked
    limit least(greatest(coalesce(p_batch_size,25),1),100)
  )
  update public.whatsapp_notification_outbox as outbox
  set status='processing',
      attempt_count=outbox.attempt_count+1,
      locked_at=now(),
      updated_at=now()
  from candidates
  where outbox.id=candidates.id
  returning outbox.*;
end;
$body$;

revoke all on function public.claim_whatsapp_notification_outbox(integer) from public,anon,authenticated;
grant execute on function public.claim_whatsapp_notification_outbox(integer) to service_role;
 

-- Reuse the existing Vault-backed cron configuration. The worker is safe to
-- schedule before Meta onboarding: it returns a paused response until provider
-- access token and phone-number ID are configured as Edge Function secrets.
do $body$
declare
  v_project_url text;
  v_cron_secret text;
  v_job_id bigint;
begin
  if to_regclass('vault.decrypted_secrets') is null
     or to_regprocedure('cron.schedule(text,text,text)') is null then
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
    return;
  end if;

  select jobid into v_job_id
  from cron.job
  where jobname='code-nexus-whatsapp-outbox-dispatch';
  if v_job_id is not null then perform cron.unschedule(v_job_id); end if;

  perform cron.schedule(
    'code-nexus-whatsapp-outbox-dispatch',
    '* * * * *',
    format(
      'select net.http_post(url := %L, headers := jsonb_build_object(''Content-Type'',''application/json'',''x-cron-secret'',%L), body := jsonb_build_object(''source'',''pg_cron''));',
      rtrim(v_project_url,'/')||'/functions/v1/whatsapp-dispatch',
      v_cron_secret
    )
  );
end
$body$;

commit;
