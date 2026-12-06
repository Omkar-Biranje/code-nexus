alter table public.user_notifications
  add column if not exists dedupe_key text;

create unique index if not exists user_notifications_user_dedupe_key_uidx
  on public.user_notifications(user_id,dedupe_key)
  where dedupe_key is not null;

create or replace function public.create_hackathon_deadline_notifications()
returns integer language plpgsql security definer set search_path=''
as $body$
declare v_inserted integer := 0;
begin
  with reminders as (
    select sh.user_id,h.id as hackathon_id,h.title,h.registration_deadline,
      case when h.registration_deadline<=now()+interval '24 hours' then '24h'
           when h.registration_deadline<=now()+interval '72 hours' then '72h'
           else '7d' end as reminder_window
    from public.saved_hackathons sh
    join public.hackathons h on h.id=sh.hackathon_id
    where h.publication_status='published'
      and h.registration_deadline is not null
      and h.registration_deadline>now()
      and h.registration_deadline<=now()+interval '7 days'
  ), pending as (
    select *, 'deadline:'||hackathon_id::text||':'||reminder_window as dedupe
    from reminders
  ), inserted as (
    insert into public.user_notifications(user_id,notification_type,title,body,target_path,payload,dedupe_key)
    select user_id,'hackathon_deadline','Hackathon deadline approaching',
      title||' registration closes '||
      case reminder_window when '24h' then 'within 24 hours' when '72h' then 'within 3 days' else 'within 7 days' end||
      '. Check the official event page for details.',
      '/hackathons/'||hackathon_id::text,
      jsonb_build_object('hackathon_id',hackathon_id,'registration_deadline',registration_deadline,'reminder_window',reminder_window),
      dedupe
    from pending
    on conflict(user_id,dedupe_key) where dedupe_key is not null do nothing
    returning 1
  )
  select count(*) into v_inserted from inserted;
  return v_inserted;
end;
$body$;

revoke all on function public.create_hackathon_deadline_notifications() from public,anon,authenticated;
grant execute on function public.create_hackathon_deadline_notifications() to service_role;

do $body$
declare v_job_id bigint;
begin
  select jobid into v_job_id from cron.job where jobname='code-nexus-hackathon-deadline-reminders';
  if v_job_id is not null then perform cron.unschedule(v_job_id); end if;
  perform cron.schedule('code-nexus-hackathon-deadline-reminders','15 * * * *',
    'select public.create_hackathon_deadline_notifications();');
end
$body$;