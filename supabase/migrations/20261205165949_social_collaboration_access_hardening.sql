revoke all on table public.student_profiles, public.student_skills, public.team_projects,
 public.team_members, public.team_required_skills, public.team_join_requests,
 public.project_tasks, public.task_comments, public.user_notifications,
 public.notification_preferences from anon, authenticated;

grant select, insert, update on public.student_profiles to authenticated;
grant select, insert, update, delete on public.student_skills to authenticated;
grant select, insert, update, delete on public.team_projects to authenticated;
grant select, insert, update, delete on public.team_members to authenticated;
grant select, insert, update, delete on public.team_required_skills to authenticated;
grant select, insert, update on public.team_join_requests to authenticated;
grant select, insert, update, delete on public.project_tasks to authenticated;
grant select, insert, delete on public.task_comments to authenticated;
grant select, update on public.user_notifications to authenticated;
grant select, insert, update on public.notification_preferences to authenticated;

drop policy if exists notification_preferences_manage_own on public.notification_preferences;
drop policy if exists notification_preferences_insert_own on public.notification_preferences;
drop policy if exists notification_preferences_update_non_provider_fields on public.notification_preferences;
drop policy if exists notification_preferences_update_own on public.notification_preferences;
drop policy if exists notification_preferences_read_own on public.notification_preferences;

create policy notification_preferences_read_own on public.notification_preferences
for select to authenticated using (user_id = (select auth.uid()));
create policy notification_preferences_insert_own on public.notification_preferences
for insert to authenticated with check (user_id = (select auth.uid()));
create policy notification_preferences_update_own on public.notification_preferences
for update to authenticated using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

create or replace function public.guard_whatsapp_consent_fields()
returns trigger language plpgsql security invoker set search_path = public
as $body$
begin
  if auth.role() <> 'service_role' and not public.is_admin(auth.uid()) and (
    new.whatsapp_enabled is distinct from old.whatsapp_enabled
    or new.whatsapp_phone is distinct from old.whatsapp_phone
    or new.whatsapp_verified_at is distinct from old.whatsapp_verified_at
    or new.whatsapp_opted_in_at is distinct from old.whatsapp_opted_in_at
    or new.whatsapp_opted_out_at is distinct from old.whatsapp_opted_out_at
  ) then
    raise exception 'WhatsApp phone verification and consent are managed by the verified messaging service';
  end if;
  return new;
end;
$body$;
revoke all on function public.guard_whatsapp_consent_fields() from public, anon, authenticated;

create or replace function public.guard_user_notification_updates()
returns trigger language plpgsql security invoker set search_path = public
as $body$
begin
  if auth.role() <> 'service_role' and not public.is_admin(auth.uid()) and (
    new.user_id is distinct from old.user_id
    or new.actor_id is distinct from old.actor_id
    or new.notification_type is distinct from old.notification_type
    or new.title is distinct from old.title
    or new.body is distinct from old.body
    or new.target_path is distinct from old.target_path
    or new.payload is distinct from old.payload
    or new.created_at is distinct from old.created_at
  ) then
    raise exception 'Users may only mark their own notifications read or unread';
  end if;
  return new;
end;
$body$;
revoke all on function public.guard_user_notification_updates() from public, anon, authenticated;

drop trigger if exists user_notifications_guard_updates on public.user_notifications;
create trigger user_notifications_guard_updates
before update on public.user_notifications
for each row execute function public.guard_user_notification_updates();

drop policy if exists project_tasks_delete_leader_or_creator on public.project_tasks;
create policy project_tasks_delete_leader_or_creator on public.project_tasks
for delete to authenticated
using (
  public.is_team_leader(team_id)
  or (created_by = (select auth.uid()) and public.is_active_team_member(team_id))
);