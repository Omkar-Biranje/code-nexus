-- Harden callable SECURITY DEFINER RPCs with an empty search_path.
-- All application objects are explicitly schema-qualified in both function bodies.
-- Existing function privileges are preserved by CREATE OR REPLACE.

create or replace function public.can_manage_hackathon(p_hackathon_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select public.is_admin(auth.uid())
    or exists (
      select 1
      from public.hackathons h
      where h.id = p_hackathon_id
        and h.event_origin = 'hosted'
        and public.is_organizer_member(h.organizer_profile_id)
    );
$function$;

create or replace function public.request_organizer_profile(
  p_display_name text,
  p_organizer_type text,
  p_website_url text default null,
  p_description text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_profile_id uuid;
  v_name text := pg_catalog.btrim(pg_catalog.coalesce(p_display_name, ''));
  v_type text := pg_catalog.lower(pg_catalog.btrim(pg_catalog.coalesce(p_organizer_type, '')));
  v_website text := pg_catalog.nullif(pg_catalog.btrim(pg_catalog.coalesce(p_website_url, '')), '');
  v_description text := pg_catalog.nullif(pg_catalog.btrim(pg_catalog.coalesce(p_description, '')), '');
begin
  if v_user_id is null then
    raise exception 'Authentication is required';
  end if;

  if pg_catalog.char_length(v_name) < 2 or pg_catalog.char_length(v_name) > 120 then
    raise exception 'Organiser name must be between 2 and 120 characters';
  end if;

  if v_type not in ('individual', 'company', 'university', 'community', 'nonprofit', 'other') then
    raise exception 'Invalid organiser type';
  end if;

  if v_website is not null and v_website !~* '^https://[a-z0-9.-]+(:[0-9]+)?(/|$)' then
    raise exception 'Organiser website must be a valid HTTPS URL';
  end if;

  insert into public.organizer_profiles (
    display_name,
    organizer_type,
    website_url,
    description,
    created_by
  )
  values (
    v_name,
    v_type,
    v_website,
    pg_catalog.left(v_description, 1200),
    v_user_id
  )
  returning id into v_profile_id;

  insert into public.organizer_members (
    organizer_profile_id,
    user_id,
    member_role,
    member_status,
    invited_by
  )
  values (v_profile_id, v_user_id, 'owner', 'active', v_user_id);

  return v_profile_id;
end;
$function$;
