-- Deduplicated deadline and event-start reminders for Code Nexus-hosted registrations.
begin;

create table if not exists public.event_registration_reminders (
  id uuid primary key default gen_random_uuid(),
  registration_id uuid not null references public.event_registrations(id) on delete cascade,
  reminder_type text not null check (reminder_type in ('registration_deadline_24h','event_start_24h')),
  created_at timestamptz not null default now(),
  unique (registration_id, reminder_type)
);
alter table public.event_registration_reminders enable row level security;
revoke all on table public.event_registration_reminders from public, anon, authenticated;

alter table public.user_notifications drop constraint if exists user_notifications_notification_type_check;
alter table public.user_notifications add constraint user_notifications_notification_type_check
check (notification_type = any (array[
  'team_invite','join_request','join_accepted','join_rejected','task_assigned','task_updated',
  'task_comment','task_due','hackathon_deadline','system','event_registration_confirmed',
  'event_registration_waitlisted','event_registration_status','event_announcement','event_update',
  'event_reminder'
]::text[]));

create or replace function public.enqueue_whatsapp_notification()
returns trigger language plpgsql security definer set search_path = ''
as $function$
declare v_preferences public.notification_preferences%rowtype;
begin
  if new.notification_type not in (
    'team_invite','join_request','join_accepted','join_rejected','task_assigned','task_updated',
    'task_comment','task_due','hackathon_deadline','event_registration_confirmed',
    'event_registration_waitlisted','event_registration_status','event_announcement',
    'event_update','event_reminder'
  ) then return new; end if;

  select * into v_preferences from public.notification_preferences where user_id=new.user_id;
  if not found or v_preferences.whatsapp_enabled is not true
    or v_preferences.whatsapp_phone is null or v_preferences.whatsapp_verified_at is null
    or v_preferences.whatsapp_opted_in_at is null or v_preferences.whatsapp_opted_out_at is not null then
    return new;
  end if;

  insert into public.whatsapp_notification_outbox(notification_id,user_id,phone_e164,title,body)
  values(new.id,new.user_id,v_preferences.whatsapp_phone,left(new.title,160),left(coalesce(new.body,''),600))
  on conflict(notification_id) do nothing;
  return new;
end;
$function$;

create or replace function public.enqueue_hosted_event_reminders()
returns integer language plpgsql security definer set search_path = ''
as $function$
declare v_count integer:=0;
begin
  with due_reminders as (
    select r.id registration_id,r.participant_user_id,h.id hackathon_id,h.title event_title,
      'registration_deadline_24h'::text reminder_type,h.registration_deadline reminder_at
    from public.event_registrations r join public.hackathons h on h.id=r.hackathon_id
    where h.event_origin='hosted' and h.publication_status='published'
      and h.is_cancelled is distinct from true and r.status in ('registered','accepted')
      and h.registration_deadline>=now() and h.registration_deadline<=now()+interval '24 hours'
    union all
    select r.id,r.participant_user_id,h.id,h.title,
      'event_start_24h'::text,h.event_start_at
    from public.event_registrations r join public.hackathons h on h.id=r.hackathon_id
    where h.event_origin='hosted' and h.publication_status='published'
      and h.is_cancelled is distinct from true and r.status in ('registered','accepted')
      and h.event_start_at>=now() and h.event_start_at<=now()+interval '24 hours'
  ),
  inserted as (
    insert into public.event_registration_reminders(registration_id,reminder_type)
    select registration_id,reminder_type from due_reminders
    on conflict(registration_id,reminder_type) do nothing
    returning registration_id,reminder_type
  ),
  notifications as (
    insert into public.user_notifications(user_id,notification_type,title,body,target_path,payload)
    select d.participant_user_id,'event_reminder',
      case d.reminder_type when 'registration_deadline_24h' then 'Registration closes in 24 hours'
        else 'Hackathon starts in 24 hours' end,
      case d.reminder_type
        when 'registration_deadline_24h' then d.event_title || ' closes for registration at ' ||
          to_char(d.reminder_at at time zone 'UTC','YYYY-MM-DD HH24:MI') || ' UTC. Open Code Nexus to review the event.'
        else d.event_title || ' starts at ' ||
          to_char(d.reminder_at at time zone 'UTC','YYYY-MM-DD HH24:MI') || ' UTC. Open Code Nexus to review the event details.'
      end,
      '/hackathons/'||d.hackathon_id::text,
      jsonb_build_object('hackathon_id',d.hackathon_id,'registration_id',d.registration_id,
        'reminder_type',d.reminder_type,'reminder_at',d.reminder_at)
    from inserted i join due_reminders d
      on d.registration_id=i.registration_id and d.reminder_type=i.reminder_type
    returning id
  )
  select count(*)::integer into v_count from notifications;
  return v_count;
end;
$function$;

revoke all on function public.enqueue_hosted_event_reminders() from public,anon,authenticated;
grant execute on function public.enqueue_hosted_event_reminders() to service_role;

do $block$
declare v_job_id bigint;
begin
  select jobid into v_job_id from cron.job where jobname='code-nexus-hosted-event-reminders';
  if v_job_id is not null then perform cron.unschedule(v_job_id); end if;
  perform cron.schedule('code-nexus-hosted-event-reminders','*/30 * * * *',
    'select public.enqueue_hosted_event_reminders();');
end;
$block$;

commit;
