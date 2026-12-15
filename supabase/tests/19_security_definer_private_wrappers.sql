begin;
select no_plan();

select is(
  (
    select count(*)::bigint
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = any (array[
        'can_manage_hackathon','can_read_event_announcement','create_team_with_requirements',
        'get_event_participant_profiles','is_active_team_member','is_admin',
        'is_organizer_member','is_team_leader','is_team_visible_member',
        'publish_event_announcement','register_for_hosted_event','request_organizer_profile',
        'respond_to_team_invite','respond_to_team_join_request','transfer_team_leadership',
        'update_hosted_event_registration_status','update_team_member_role',
        'withdraw_hosted_event_registration'
      ])
      and p.prosecdef
  ),
  0::bigint,
  'public RPC compatibility wrappers execute as the caller'
);

select is(
  (
    select count(*)::bigint
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private'
      and p.proname = any (array[
        'can_manage_hackathon','can_read_event_announcement','create_team_with_requirements',
        'get_event_participant_profiles','is_active_team_member','is_admin',
        'is_organizer_member','is_team_leader','is_team_visible_member',
        'publish_event_announcement','register_for_hosted_event','request_organizer_profile',
        'respond_to_team_invite','respond_to_team_join_request','transfer_team_leadership',
        'update_hosted_event_registration_status','update_team_member_role',
        'withdraw_hosted_event_registration'
      ])
      and p.prosecdef
      and coalesce(p.proconfig, array[]::text[]) @> array['search_path=""']
  ),
  18::bigint,
  'all privileged implementations stay private and keep an empty search_path'
);

select ok(
  has_schema_privilege('authenticated', 'private', 'USAGE')
  and has_schema_privilege('service_role', 'private', 'USAGE')
  and not has_schema_privilege('anon', 'private', 'USAGE'),
  'only authenticated/service roles can resolve the private implementation schema'
);

select is(
  (
    select count(*)::bigint
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private'
      and p.proname = any (array[
        'can_manage_hackathon','can_read_event_announcement','create_team_with_requirements',
        'get_event_participant_profiles','is_active_team_member','is_admin',
        'is_organizer_member','is_team_leader','is_team_visible_member',
        'publish_event_announcement','register_for_hosted_event','request_organizer_profile',
        'respond_to_team_invite','respond_to_team_join_request','transfer_team_leadership',
        'update_hosted_event_registration_status','update_team_member_role',
        'withdraw_hosted_event_registration'
      ])
      and has_function_privilege('anon', p.oid, 'EXECUTE')
  ),
  0::bigint,
  'anonymous users cannot execute private implementations'
);

select is(
  (
    select count(*)::bigint
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = any (array[
        'can_manage_hackathon','can_read_event_announcement','create_team_with_requirements',
        'get_event_participant_profiles','is_active_team_member','is_admin',
        'is_organizer_member','is_team_leader','is_team_visible_member',
        'publish_event_announcement','register_for_hosted_event','request_organizer_profile',
        'respond_to_team_invite','respond_to_team_join_request','transfer_team_leadership',
        'update_hosted_event_registration_status','update_team_member_role',
        'withdraw_hosted_event_registration'
      ])
      and has_function_privilege('authenticated', p.oid, 'EXECUTE')
      and not has_function_privilege('anon', p.oid, 'EXECUTE')
  ),
  18::bigint,
  'authenticated callers retain the existing RPC API without anonymous execution'
);

select is(
  (select pronargdefaults from pg_proc where oid='public.is_admin(uuid)'::regprocedure),
  1::smallint,
  'the is_admin default argument remains compatible'
);

select is(
  (select pronargdefaults from pg_proc where oid='public.is_organizer_member(uuid,text[])'::regprocedure),
  1::smallint,
  'the organizer helper default argument remains compatible'
);

select is(
  (select pronargdefaults from pg_proc where oid='public.register_for_hosted_event(uuid,text,text,boolean)'::regprocedure),
  3::smallint,
  'hosted registration optional arguments remain compatible'
);

select is(
  (select pronargdefaults from pg_proc where oid='public.request_organizer_profile(text,text,text,text)'::regprocedure),
  2::smallint,
  'organizer request optional arguments remain compatible'
);

select * from finish();
rollback;
