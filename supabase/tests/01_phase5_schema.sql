begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select no_plan();

select ok(to_regclass('public.admin_users') is not null, 'admin_users exists');
select ok(to_regclass('public.hackathons') is not null, 'hackathons exists');
select ok(to_regclass('public.ingestion_sources') is not null, 'ingestion_sources exists');
select ok(to_regclass('public.ingestion_runs') is not null, 'ingestion_runs exists');
select ok(to_regclass('public.discovered_events') is not null, 'discovered_events exists');
select ok(to_regclass('public.event_source_history') is not null, 'event_source_history exists');
select ok(to_regclass('public.event_verification_logs') is not null, 'event_verification_logs exists');
select ok(to_regclass('public.saved_hackathons') is not null, 'saved_hackathons exists');

select ok(
  (select count(*) = 2
   from supabase_migrations.schema_migrations
   where version in ('20261124180000', '20261125123000')),
  'both Phase 5 migrations are recorded as applied'
);

select ok((select count(*) = 4 from information_schema.columns where table_schema = 'public' and table_name = 'admin_users' and column_name = any (array['user_id', 'granted_by', 'note', 'created_at'])), 'admin_users has its required columns');
select ok((select count(*) = 8 from information_schema.columns where table_schema = 'public' and table_name = 'hackathons' and column_name = any (array['id', 'title', 'verification_status', 'publication_status', 'registration_deadline', 'event_end_at', 'last_updated_at', 'official_url'])), 'hackathons has its required columns');
select ok((select count(*) = 6 from information_schema.columns where table_schema = 'public' and table_name = 'ingestion_sources' and column_name = any (array['id', 'name', 'source_type', 'base_url', 'is_enabled', 'config'])), 'ingestion_sources has its required columns');
select ok((select count(*) = 6 from information_schema.columns where table_schema = 'public' and table_name = 'ingestion_runs' and column_name = any (array['id', 'source_id', 'status', 'started_at', 'finished_at', 'lease_expires_at'])), 'ingestion_runs has its required columns');
select ok((select count(*) = 7 from information_schema.columns where table_schema = 'public' and table_name = 'discovered_events' and column_name = any (array['id', 'source_id', 'source_record_id', 'external_url', 'raw_payload', 'normalized_payload', 'discovery_status'])), 'discovered_events has its required columns');
select ok((select count(*) = 5 from information_schema.columns where table_schema = 'public' and table_name = 'event_source_history' and column_name = any (array['hackathon_id', 'source_id', 'discovered_event_id', 'source_record_id', 'last_seen_at'])), 'event_source_history has its required columns');
select ok((select count(*) = 5 from information_schema.columns where table_schema = 'public' and table_name = 'event_verification_logs' and column_name = any (array['hackathon_id', 'actor_user_id', 'new_verification_status', 'new_publication_status', 'checked_at'])), 'event_verification_logs has its required columns');
select ok((select count(*) = 4 from information_schema.columns where table_schema = 'public' and table_name = 'saved_hackathons' and column_name = any (array['user_id', 'hackathon_id', 'notes', 'saved_at'])), 'saved_hackathons has its required columns');

select ok(
  (select count(*) = 14
   from pg_constraint
  where connamespace = 'public'::regnamespace
     and conname = any (array[
       'hackathons_team_size_range',
       'hackathons_registration_dates_order',
       'hackathons_event_dates_order',
       'hackathons_registration_before_event_end',
       'hackathons_submission_after_event_start',
       'hackathons_submission_before_event_end',
       'hackathons_official_url_format',
       'hackathons_registration_url_format',
       'ingestion_runs_source_id_fkey',
       'discovered_events_source_id_fkey',
       'discovered_events_linked_hackathon_id_fkey',
       'discovered_events_source_identity',
       'event_source_history_hackathon_id_fkey',
       'saved_hackathons_pkey'
     ])),
  'important date, identity, primary-key, and foreign-key constraints exist'
);

select ok(
  (select count(*) = 6
   from pg_indexes
   where schemaname = 'public'
     and indexname = any (array[
       'hackathons_official_url_unique_idx',
       'hackathons_publication_status_idx',
       'ingestion_runs_one_running_source_idx',
       'discovered_events_source_record_unique_idx',
       'discovered_events_source_url_unique_idx',
       'event_source_history_hackathon_idx'
     ])),
  'important uniqueness, active-run, lookup, and history indexes exist'
);

select ok(to_regprocedure('public.set_updated_at()') is not null, 'set_updated_at() has the expected signature');
select ok(to_regprocedure('public.set_hackathon_last_updated_at()') is not null, 'set_hackathon_last_updated_at() has the expected signature');
select ok(to_regprocedure('public.is_admin(uuid)') is not null, 'is_admin(uuid) has the expected signature');
select ok(to_regprocedure('public.claim_ingestion_run(uuid,integer)') is not null, 'claim_ingestion_run(uuid, integer) has the expected signature');
select ok(to_regprocedure('public.heartbeat_ingestion_run(uuid,integer)') is not null, 'heartbeat_ingestion_run(uuid, integer) has the expected signature');
select ok(to_regprocedure('public.persist_ingestion_record(uuid,jsonb)') is not null, 'persist_ingestion_record(uuid, jsonb) has the expected signature');
select ok(to_regprocedure('public.expire_stale_hackathons()') is not null, 'expire_stale_hackathons() has the expected signature');

select ok(
  (select count(*) = 2
   from pg_class c
   join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public'
     and c.relkind = 'v'
     and c.relname = any (array['admin_review_queue', 'ingestion_source_health'])
     and c.reloptions @> array['security_invoker=true']),
  'both admin views exist and use security_invoker'
);

select ok(
  (select count(*) = 3
   from pg_trigger t
   join pg_class c on c.oid = t.tgrelid
   join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public'
     and not t.tgisinternal
     and (c.relname, t.tgname) in (
       ('hackathons', 'hackathons_set_last_updated_at'),
       ('ingestion_sources', 'ingestion_sources_set_updated_at'),
       ('discovered_events', 'discovered_events_set_updated_at')
     )),
  'expected update triggers target the Phase 5A and 5B tables'
);

select ok(
  pg_get_functiondef('public.set_hackathon_last_updated_at()'::regprocedure) ilike '%new.last_updated_at%'
  and pg_get_functiondef('public.set_updated_at()'::regprocedure) ilike '%new.updated_at%',
  'update-trigger functions target the columns present on their respective tables'
);

select ok(
  (select count(*) = 8
   from pg_class c
   join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public'
     and c.relname = any (array[
       'admin_users',
       'hackathons',
       'ingestion_sources',
       'ingestion_runs',
       'discovered_events',
       'event_source_history',
       'event_verification_logs',
       'saved_hackathons'
     ])
     and c.relrowsecurity),
  'RLS is enabled on all eight Phase 5A and Phase 5B tables'
);

select ok(
  (select count(*) = 27
   from pg_policies
   where schemaname = 'public'
     and tablename = any (array[
       'admin_users',
       'hackathons',
       'ingestion_sources',
       'ingestion_runs',
       'discovered_events',
       'event_source_history',
       'event_verification_logs',
       'saved_hackathons'
     ])),
  'expected Phase 5A, 5B, Phase 5C, Phase 5D, and consolidated policies are installed across the protected tables'
);

select * from finish();
rollback;
