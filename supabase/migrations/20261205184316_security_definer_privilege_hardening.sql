begin;

-- Bind the supplied admin ID to the authenticated caller. This prevents the
-- SECURITY DEFINER helper from becoming an oracle for arbitrary user IDs.
create or replace function public.is_admin(uid uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select coalesce(
    uid is not null
    and uid = auth.uid()
    and exists (
      select 1
      from public.admin_users au
      where au.user_id = auth.uid()
    ),
    false
  );
$function$;

-- These helpers are used by authenticated RLS policies, but anonymous users
-- do not need to call them. Keep all object references schema-qualified.
alter function public.is_organizer_member(uuid, text[]) set search_path = '';
alter function public.record_hackathon_link_changes() set search_path = '';

-- Anonymous visitors may browse verified organiser profiles only. The
-- previous shared anon/authenticated policy called SECURITY DEFINER helpers
-- that are meaningful only for signed-in users.
drop policy if exists organizer_profiles_read_verified_or_member
  on public.organizer_profiles;

create policy organizer_profiles_public_read_verified
  on public.organizer_profiles
  for select
  to anon
  using (verification_status = 'verified');

create policy organizer_profiles_read_verified_or_member
  on public.organizer_profiles
  for select
  to authenticated
  using (
    verification_status = 'verified'
    or created_by = auth.uid()
    or public.is_organizer_member(id)
    or public.is_admin(auth.uid())
  );

-- Remove client execution of internal helper/trigger functions that are not
-- part of the public RPC surface. Authenticated RLS checks retain their
-- required helper grants.
revoke execute on function public.is_admin(uuid) from public, anon;
revoke execute on function public.is_organizer_member(uuid, text[]) from public, anon;
revoke execute on function public.record_hackathon_link_changes()
  from public, anon, authenticated;

commit;
