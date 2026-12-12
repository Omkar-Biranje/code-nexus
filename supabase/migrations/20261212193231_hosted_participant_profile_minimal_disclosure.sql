-- Return only the participant details the organiser was explicitly allowed to view.
drop policy if exists student_profiles_read_registered_event_participants on public.student_profiles;

create or replace function public.get_event_participant_profiles(p_hackathon_id uuid)
returns table (
  participant_user_id uuid,
  display_name text,
  college text,
  branch text
)
language plpgsql
stable
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null or not public.can_manage_hackathon(p_hackathon_id) then
    raise exception 'You do not have permission to view this event participant list';
  end if;

  return query
  select r.participant_user_id, sp.display_name, sp.college, sp.branch
  from public.event_registrations r
  join public.student_profiles sp on sp.user_id = r.participant_user_id
  where r.hackathon_id = p_hackathon_id
    and r.share_profile_consent is true
    and r.status in ('registered','waitlisted','accepted')
  order by r.registered_at;
end;
$function$;

revoke all on function public.get_event_participant_profiles(uuid) from public, anon;
grant execute on function public.get_event_participant_profiles(uuid) to authenticated;
