begin;

-- A rejected or cancelled request must not permanently prevent a student
-- from applying again. Keep at most one pending request per team/account,
-- while allowing historical rows for prior decisions to remain intact.
alter table public.team_join_requests
  drop constraint if exists team_join_requests_team_id_applicant_id_key;

create unique index if not exists team_join_requests_one_pending_per_applicant_uidx
  on public.team_join_requests(team_id, applicant_id)
  where status = 'pending';

-- Route invite alerts directly to the tab that contains the invitation.
create or replace function public.notify_team_invited_member()
returns trigger
language plpgsql
security definer
set search_path = ''
as $body$
declare
  v_team_name text;
begin
  if new.status = 'invited'
     and (tg_op = 'INSERT' or old.status is distinct from 'invited') then
    select tp.name into v_team_name
    from public.team_projects tp
    where tp.id = new.team_id;

    insert into public.user_notifications(
      user_id, actor_id, notification_type, title, body, target_path, payload
    )
    values (
      new.user_id,
      auth.uid(),
      'team_invite',
      'You have a team invitation',
      'You were invited to join ' || coalesce(v_team_name, 'a Code Nexus team') || '.',
      '/teams?tab=invitations',
      jsonb_build_object('team_id', new.team_id)
    );
  end if;
  return new;
end;
$body$;

revoke all on function public.notify_team_invited_member() from public, anon, authenticated;

commit;
