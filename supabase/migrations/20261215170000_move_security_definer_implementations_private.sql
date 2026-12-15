-- Keep the existing PostgREST RPC names but hide their privileged implementations
-- in a schema that is not exposed through the Supabase Data API.
-- Public wrappers run as the caller; private implementations retain their existing
-- SECURITY DEFINER bodies, explicit empty search_path, and authorization checks.

begin;

create schema if not exists private authorization postgres;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated, service_role;

-- Move the original SECURITY DEFINER implementations. Function OIDs and grants
-- are preserved, so stored policy and trigger dependencies continue to resolve.
alter function public.can_manage_hackathon(uuid) set schema private;
alter function public.can_read_event_announcement(uuid) set schema private;
alter function public.create_team_with_requirements(text,text,text,uuid,smallint,jsonb) set schema private;
alter function public.get_event_participant_profiles(uuid) set schema private;
alter function public.is_active_team_member(uuid) set schema private;
alter function public.is_admin(uuid) set schema private;
alter function public.is_organizer_member(uuid,text[]) set schema private;
alter function public.is_team_leader(uuid) set schema private;
alter function public.is_team_visible_member(uuid) set schema private;
alter function public.publish_event_announcement(uuid,text,text) set schema private;
alter function public.register_for_hosted_event(uuid,text,text,boolean) set schema private;
alter function public.request_organizer_profile(text,text,text,text) set schema private;
alter function public.respond_to_team_invite(uuid,boolean) set schema private;
alter function public.respond_to_team_join_request(uuid,boolean) set schema private;
alter function public.transfer_team_leadership(uuid,uuid) set schema private;
alter function public.update_hosted_event_registration_status(uuid,text) set schema private;
alter function public.update_team_member_role(uuid,uuid,text) set schema private;
alter function public.withdraw_hosted_event_registration(uuid) set schema private;

-- Public, SECURITY INVOKER compatibility wrappers. These preserve each RPC's
-- function name, parameter names, return type and optional arguments.

create or replace function public.can_manage_hackathon(p_hackathon_id uuid)
returns boolean
language sql stable security invoker
set search_path = ''
as $$ select private.can_manage_hackathon(p_hackathon_id); $$;

create or replace function public.can_read_event_announcement(p_hackathon_id uuid)
returns boolean
language sql stable security invoker
set search_path = ''
as $$ select private.can_read_event_announcement(p_hackathon_id); $$;

create or replace function public.create_team_with_requirements(
  p_name text, p_description text, p_goal text, p_hackathon_id uuid,
  p_max_members smallint, p_required_skills jsonb
)
returns uuid
language sql volatile security invoker
set search_path = ''
as $$
  select private.create_team_with_requirements(
    p_name, p_description, p_goal, p_hackathon_id, p_max_members, p_required_skills
  );
$$;

create or replace function public.get_event_participant_profiles(p_hackathon_id uuid)
returns table(participant_user_id uuid, display_name text, college text, branch text)
language sql stable security invoker
set search_path = ''
as $$ select * from private.get_event_participant_profiles(p_hackathon_id); $$;

create or replace function public.is_active_team_member(p_team_id uuid)
returns boolean
language sql stable security invoker
set search_path = ''
as $$ select private.is_active_team_member(p_team_id); $$;

create or replace function public.is_admin(uid uuid default auth.uid())
returns boolean
language sql stable security invoker
set search_path = ''
as $$ select private.is_admin(uid); $$;

create or replace function public.is_organizer_member(
  p_organizer_profile_id uuid,
  p_allowed_roles text[] default null::text[]
)
returns boolean
language sql stable security invoker
set search_path = ''
as $$ select private.is_organizer_member(p_organizer_profile_id, p_allowed_roles); $$;

create or replace function public.is_team_leader(p_team_id uuid)
returns boolean
language sql stable security invoker
set search_path = ''
as $$ select private.is_team_leader(p_team_id); $$;

create or replace function public.is_team_visible_member(p_team_id uuid)
returns boolean
language sql stable security invoker
set search_path = ''
as $$ select private.is_team_visible_member(p_team_id); $$;

create or replace function public.publish_event_announcement(
  p_hackathon_id uuid, p_title text, p_body text
)
returns uuid
language sql volatile security invoker
set search_path = ''
as $$ select private.publish_event_announcement(p_hackathon_id, p_title, p_body); $$;

create or replace function public.register_for_hosted_event(
  p_hackathon_id uuid,
  p_team_name text default null::text,
  p_participant_note text default null::text,
  p_share_profile_consent boolean default false
)
returns jsonb
language sql volatile security invoker
set search_path = ''
as $$
  select private.register_for_hosted_event(
    p_hackathon_id, p_team_name, p_participant_note, p_share_profile_consent
  );
$$;

create or replace function public.request_organizer_profile(
  p_display_name text,
  p_organizer_type text,
  p_website_url text default null::text,
  p_description text default null::text
)
returns uuid
language sql volatile security invoker
set search_path = ''
as $$
  select private.request_organizer_profile(
    p_display_name, p_organizer_type, p_website_url, p_description
  );
$$;

create or replace function public.respond_to_team_invite(p_team_id uuid, p_accept boolean)
returns boolean
language sql volatile security invoker
set search_path = ''
as $$ select private.respond_to_team_invite(p_team_id, p_accept); $$;

create or replace function public.respond_to_team_join_request(p_request_id uuid, p_accept boolean)
returns boolean
language sql volatile security invoker
set search_path = ''
as $$ select private.respond_to_team_join_request(p_request_id, p_accept); $$;

create or replace function public.transfer_team_leadership(p_team_id uuid, p_new_leader uuid)
returns boolean
language sql volatile security invoker
set search_path = ''
as $$ select private.transfer_team_leadership(p_team_id, p_new_leader); $$;

create or replace function public.update_hosted_event_registration_status(p_registration_id uuid, p_status text)
returns boolean
language sql volatile security invoker
set search_path = ''
as $$ select private.update_hosted_event_registration_status(p_registration_id, p_status); $$;

create or replace function public.update_team_member_role(p_team_id uuid, p_user_id uuid, p_role text)
returns boolean
language sql volatile security invoker
set search_path = ''
as $$ select private.update_team_member_role(p_team_id, p_user_id, p_role); $$;

create or replace function public.withdraw_hosted_event_registration(p_registration_id uuid)
returns boolean
language sql volatile security invoker
set search_path = ''
as $$ select private.withdraw_hosted_event_registration(p_registration_id); $$;

-- Only signed-in users and service_role may invoke implementations. The schema
-- is intentionally not part of the PostgREST exposed schema list.
revoke execute on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated, service_role;

-- Do not inherit PostgreSQL's default PUBLIC EXECUTE for the public wrappers.
revoke execute on function public.can_manage_hackathon(uuid) from public, anon;
revoke execute on function public.can_read_event_announcement(uuid) from public, anon;
revoke execute on function public.create_team_with_requirements(text,text,text,uuid,smallint,jsonb) from public, anon;
revoke execute on function public.get_event_participant_profiles(uuid) from public, anon;
revoke execute on function public.is_active_team_member(uuid) from public, anon;
revoke execute on function public.is_admin(uuid) from public, anon;
revoke execute on function public.is_organizer_member(uuid,text[]) from public, anon;
revoke execute on function public.is_team_leader(uuid) from public, anon;
revoke execute on function public.is_team_visible_member(uuid) from public, anon;
revoke execute on function public.publish_event_announcement(uuid,text,text) from public, anon;
revoke execute on function public.register_for_hosted_event(uuid,text,text,boolean) from public, anon;
revoke execute on function public.request_organizer_profile(text,text,text,text) from public, anon;
revoke execute on function public.respond_to_team_invite(uuid,boolean) from public, anon;
revoke execute on function public.respond_to_team_join_request(uuid,boolean) from public, anon;
revoke execute on function public.transfer_team_leadership(uuid,uuid) from public, anon;
revoke execute on function public.update_hosted_event_registration_status(uuid,text) from public, anon;
revoke execute on function public.update_team_member_role(uuid,uuid,text) from public, anon;
revoke execute on function public.withdraw_hosted_event_registration(uuid) from public, anon;

grant execute on function public.can_manage_hackathon(uuid) to authenticated, service_role;
grant execute on function public.can_read_event_announcement(uuid) to authenticated, service_role;
grant execute on function public.create_team_with_requirements(text,text,text,uuid,smallint,jsonb) to authenticated, service_role;
grant execute on function public.get_event_participant_profiles(uuid) to authenticated, service_role;
grant execute on function public.is_active_team_member(uuid) to authenticated, service_role;
grant execute on function public.is_admin(uuid) to authenticated, service_role;
grant execute on function public.is_organizer_member(uuid,text[]) to authenticated, service_role;
grant execute on function public.is_team_leader(uuid) to authenticated, service_role;
grant execute on function public.is_team_visible_member(uuid) to authenticated, service_role;
grant execute on function public.publish_event_announcement(uuid,text,text) to authenticated, service_role;
grant execute on function public.register_for_hosted_event(uuid,text,text,boolean) to authenticated, service_role;
grant execute on function public.request_organizer_profile(text,text,text,text) to authenticated, service_role;
grant execute on function public.respond_to_team_invite(uuid,boolean) to authenticated, service_role;
grant execute on function public.respond_to_team_join_request(uuid,boolean) to authenticated, service_role;
grant execute on function public.transfer_team_leadership(uuid,uuid) to authenticated, service_role;
grant execute on function public.update_hosted_event_registration_status(uuid,text) to authenticated, service_role;
grant execute on function public.update_team_member_role(uuid,uuid,text) to authenticated, service_role;
grant execute on function public.withdraw_hosted_event_registration(uuid) to authenticated, service_role;

comment on schema private is
  'Internal, non-PostgREST schema. SECURITY DEFINER implementation functions must retain explicit search_path settings and caller authorization checks.';

commit;
