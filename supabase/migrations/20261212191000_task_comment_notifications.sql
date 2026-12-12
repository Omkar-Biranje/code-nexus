begin;

-- Permit the dedicated task-comment notification type while preserving the
-- complete existing notification taxonomy.
alter table public.user_notifications
  drop constraint if exists user_notifications_notification_type_check;

alter table public.user_notifications
  add constraint user_notifications_notification_type_check
  check (notification_type = any (array[
    'team_invite'::text,
    'join_request'::text,
    'join_accepted'::text,
    'join_rejected'::text,
    'task_assigned'::text,
    'task_updated'::text,
    'task_comment'::text,
    'task_due'::text,
    'hackathon_deadline'::text,
    'system'::text
  ]));

-- Notify task creators and assignees when another teammate comments on their task.
-- The comment author is excluded, duplicate recipients are collapsed, and the
-- notification is idempotent for each user/comment pair.
create or replace function public.notify_task_comment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $body$
declare
  v_task public.project_tasks%rowtype;
begin
  select * into v_task
  from public.project_tasks
  where id = new.task_id;

  if not found then
    return new;
  end if;

  insert into public.user_notifications(
    user_id,
    actor_id,
    notification_type,
    title,
    body,
    target_path,
    payload,
    dedupe_key
  )
  select
    recipients.user_id,
    new.author_id,
    'task_comment',
    'New comment on your task',
    left(v_task.title || ': ' || new.body, 600),
    '/workspace/' || v_task.team_id,
    jsonb_build_object(
      'team_id', v_task.team_id,
      'task_id', v_task.id,
      'comment_id', new.id
    ),
    'task_comment:' || new.id::text
  from (
    select distinct candidate.user_id
    from (values (v_task.created_by), (v_task.owner_user_id)) as candidate(user_id)
    where candidate.user_id is not null
      and candidate.user_id <> new.author_id
  ) as recipients
  on conflict (user_id, dedupe_key) where dedupe_key is not null
  do nothing;

  return new;
end;
$body$;

revoke all on function public.notify_task_comment() from public, anon, authenticated;

drop trigger if exists task_comments_notify_task_stakeholders on public.task_comments;
create trigger task_comments_notify_task_stakeholders
after insert on public.task_comments
for each row execute function public.notify_task_comment();

-- Include task-comment notifications in the existing opt-in WhatsApp queue.
-- Delivery still requires a verified phone, explicit consent, and configured Meta
-- provider credentials; no message is sent merely because a comment was created.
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
    'task_assigned','task_updated','task_comment','task_due','hackathon_deadline'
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

commit;
