begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select no_plan();

insert into public.ingestion_sources (id, name, source_type)
values
  ('b5b50000-0000-4000-8000-000000000021', 'pgtap persistence source', 'test'),
  ('b5b50000-0000-4000-8000-000000000022', 'pgtap wrong-run source', 'test');

select set_config(
  'test.persist_run',
  public.claim_ingestion_run('b5b50000-0000-4000-8000-000000000021', 300) ->> 'runId',
  true
);
select set_config(
  'test.other_run',
  public.claim_ingestion_run('b5b50000-0000-4000-8000-000000000022', 300) ->> 'runId',
  true
);

insert into public.hackathons (id, title, verification_status, publication_status, event_end_at)
values ('b5b50000-0000-4000-8000-000000000023', 'pgtap expired event', 'verified', 'published', now() - interval '1 day');
insert into public.hackathons (id, title, verification_status, publication_status, registration_deadline)
values ('b5b50000-0000-4000-8000-000000000024', 'pgtap closed registration', 'verified', 'published', now() - interval '1 day');
insert into public.hackathons (id, title, verification_status, publication_status, registration_deadline)
values ('b5b50000-0000-4000-8000-000000000025', 'pgtap future registration', 'verified', 'published', now() + interval '30 days');
insert into public.hackathons (id, title, verification_status, publication_status)
values ('b5b50000-0000-4000-8000-000000000026', 'pgtap unknown deadline', 'verified', 'published');
insert into public.hackathons (id, title, verification_status, publication_status, registration_deadline, event_end_at)
values ('b5b50000-0000-4000-8000-000000000028', 'pgtap expired registration before future event', 'verified', 'published', now() - interval '1 day', now() + interval '30 days');

savepoint rollback_probe;
insert into public.hackathons (id, title, verification_status, publication_status)
values ('b5b50000-0000-4000-8000-000000000027', 'pgtap rollback probe', 'pending', 'draft');
rollback to savepoint rollback_probe;
select is(
  (select count(*) from public.hackathons where id = 'b5b50000-0000-4000-8000-000000000027'),
  0::bigint,
  'savepoint rollback removes a fixture before the test continues'
);

set local role service_role;

select set_config(
  'test.created_record',
  public.persist_ingestion_record(
    current_setting('test.persist_run')::uuid,
    jsonb_build_object(
      'sourceId', 'b5b50000-0000-4000-8000-000000000021',
      'raw', jsonb_build_object(
        'sourceRecordId', 'pgtap-record-1',
        'externalUrl', 'https://events.example.invalid/pgtap-record-1',
        'title', 'Ingested event',
        'rawPayload', jsonb_build_object('fixture', true)
      ),
      'normalized', jsonb_build_object(
        'sourceRecordId', 'pgtap-record-1',
        'title', 'Atomic ingestion fixture',
        'sourceName', 'pgtap persistence source',
        'sourceUrl', 'https://events.example.invalid/feed'
      ),
      'status', 'imported',
      'confidenceScore', 91,
      'linkedHackathonId', null,
      'hackathonAction', jsonb_build_object(
        'type', 'create',
        'payload', jsonb_build_object(
          'title', 'Atomic ingestion fixture',
          'official_url', null,
          'registration_url', 'https://lu.ma/pgtap-registration',
          'event_origin', 'external',
          'organizer_website_url', null,
          'official_event_url', null,
          'discovery_source_url', 'https://hackalendar.com/e/pgtap-record-1',
          'registration_host_type', 'unknown',
          'registration_host_name', 'lu.ma',
          'is_cancelled', null,
          'verification_status', 'pending',
          'publication_status', 'draft'
        )
      ),
      'verificationNotes', 'pgTAP verification fixture',
      'historyNotes', 'pgTAP source history fixture'
    )
  )::text,
  true
);

select ok((current_setting('test.created_record')::jsonb ->> 'hackathonId') is not null, 'valid record creates and returns its hackathon');
select ok((current_setting('test.created_record')::jsonb ->> 'discoveredEventId') is not null, 'valid record creates and returns its discovered-event row');
select is(
  (select event_origin || ':' || registration_host_type
   from public.hackathons
   where id = (current_setting('test.created_record')::jsonb ->> 'hackathonId')::uuid),
  'external:unknown',
  'ingestion-created events receive safe external-origin and unknown-registration-host defaults'
);
select is(
  (select discovery_source_url from public.hackathons where id = (current_setting('test.created_record')::jsonb ->> 'hackathonId')::uuid),
  'https://hackalendar.com/e/pgtap-record-1',
  'event listing URL is saved as discovery provenance, not as the official event URL'
);
select is(
  (select registration_url from public.hackathons where id = (current_setting('test.created_record')::jsonb ->> 'hackathonId')::uuid),
  'https://lu.ma/pgtap-registration',
  'registration destination is stored separately from discovery provenance'
);
select is(
  (select registration_host_name from public.hackathons where id = (current_setting('test.created_record')::jsonb ->> 'hackathonId')::uuid),
  'lu.ma',
  'registration host is retained without claiming its verification type'
);
select is(
  (select is_cancelled from public.hackathons where id = (current_setting('test.created_record')::jsonb ->> 'hackathonId')::uuid),
  null,
  'missing cancellation information remains unknown instead of being stored as false'
);
select is(
  (select count(*) from public.hackathons where id = (current_setting('test.created_record')::jsonb ->> 'hackathonId')::uuid and title = 'Atomic ingestion fixture' and verification_status = 'pending' and publication_status = 'draft'),
  1::bigint,
  'created hackathon data and verification/publication statuses persist'
);
select is(
  (select count(*) from public.discovered_events where id = (current_setting('test.created_record')::jsonb ->> 'discoveredEventId')::uuid and source_record_id = 'pgtap-record-1' and discovery_status = 'imported' and raw_payload = '{"fixture": true}'::jsonb and linked_hackathon_id = (current_setting('test.created_record')::jsonb ->> 'hackathonId')::uuid),
  1::bigint,
  'discovered record persists identity, raw payload, imported status, and hackathon link'
);
select is(
  (select count(*) from public.event_source_history where hackathon_id = (current_setting('test.created_record')::jsonb ->> 'hackathonId')::uuid and discovered_event_id = (current_setting('test.created_record')::jsonb ->> 'discoveredEventId')::uuid and notes = 'pgTAP source history fixture'),
  1::bigint,
  'source history is persisted with the discovered record'
);
select is(
  (select count(*) from public.event_verification_logs where hackathon_id = (current_setting('test.created_record')::jsonb ->> 'hackathonId')::uuid and notes = 'pgTAP verification fixture'),
  1::bigint,
  'verification log is persisted for an ingestion-created hackathon'
);

select set_config(
  'test.duplicate_record',
  public.persist_ingestion_record(
    current_setting('test.persist_run')::uuid,
    jsonb_build_object(
      'sourceId', 'b5b50000-0000-4000-8000-000000000021',
      'raw', jsonb_build_object(
        'sourceRecordId', 'pgtap-record-1',
        'externalUrl', 'https://events.example.invalid/pgtap-record-1',
        'title', 'Updated discovered title',
        'rawPayload', jsonb_build_object('fixture', 'updated')
      ),
      'normalized', jsonb_build_object(
        'sourceRecordId', 'pgtap-record-1',
        'title', 'Updated discovered title',
        'sourceName', 'pgtap persistence source',
        'sourceUrl', 'https://events.example.invalid/feed'
      ),
      'status', 'imported',
      'confidenceScore', 92,
      'linkedHackathonId', current_setting('test.created_record')::jsonb ->> 'hackathonId',
      'historyNotes', 'updated pgTAP source history fixture'
    )
  )::text,
  true
);
select is(
  current_setting('test.duplicate_record')::jsonb ->> 'discoveredEventId',
  current_setting('test.created_record')::jsonb ->> 'discoveredEventId',
  'duplicate source identity updates the existing discovered-event row'
);
select is(
  (select count(*) from public.discovered_events where source_id = 'b5b50000-0000-4000-8000-000000000021' and source_record_id = 'pgtap-record-1'),
  1::bigint,
  'duplicate source identity does not create another discovered-event row'
);
select is(
  (select title from public.discovered_events where id = (current_setting('test.created_record')::jsonb ->> 'discoveredEventId')::uuid),
  'Updated discovered title',
  'duplicate updates the existing record title'
);
select is(
  (select count(*) from public.event_source_history where hackathon_id = (current_setting('test.created_record')::jsonb ->> 'hackathonId')::uuid and discovered_event_id = (current_setting('test.created_record')::jsonb ->> 'discoveredEventId')::uuid),
  1::bigint,
  'duplicate source history is upserted rather than duplicated'
);

-- Seed a more specific, previously verified destination classification before refresh.
update public.hackathons
set
  registration_host_type = 'official_event_platform',
  registration_url_verified_at = now()
where id = (current_setting('test.created_record')::jsonb ->> 'hackathonId')::uuid;

select lives_ok(
  format(
    $$select public.persist_ingestion_record(
      %L::uuid,
      jsonb_build_object(
        'sourceId', 'b5b50000-0000-4000-8000-000000000021',
        'raw', jsonb_build_object('sourceRecordId', 'pgtap-record-1', 'externalUrl', 'https://events.example.invalid/pgtap-record-1', 'title', 'Updated hackathon'),
        'normalized', jsonb_build_object('sourceRecordId', 'pgtap-record-1', 'title', 'Updated hackathon'),
        'status', 'imported',
        'confidenceScore', 93,
        'linkedHackathonId', %L,
        'hackathonAction', jsonb_build_object(
          'type', 'update',
          'hackathonId', %L,
          'payload', jsonb_build_object('title', 'Updated hackathon', 'registration_host_type', 'unknown', 'is_cancelled', true, 'verification_status', 'rejected', 'publication_status', 'archived')
        )
      )
    )$$,
    current_setting('test.persist_run')::uuid,
    current_setting('test.created_record')::jsonb ->> 'hackathonId',
    current_setting('test.created_record')::jsonb ->> 'hackathonId'
  ),
  'valid update record persists without changing admin-owned statuses'
);
select is(
  (select verification_status || ':' || publication_status from public.hackathons where id = (current_setting('test.created_record')::jsonb ->> 'hackathonId')::uuid),
  'pending:draft',
  'ingestion updates leave verification and publication statuses unchanged'
);
select is(
  (select registration_url from public.hackathons where id = (current_setting('test.created_record')::jsonb ->> 'hackathonId')::uuid),
  'https://lu.ma/pgtap-registration',
  'missing registration URL in a later source refresh does not erase the known destination'
);
select is(
  (select registration_host_type from public.hackathons where id = (current_setting('test.created_record')::jsonb ->> 'hackathonId')::uuid),
  'official_event_platform',
  'unknown host classification from a source does not overwrite a more specific existing classification'
);
select is(
  (select is_cancelled from public.hackathons where id = (current_setting('test.created_record')::jsonb ->> 'hackathonId')::uuid),
  true,
  'explicit source cancellation state is persisted on refresh'
);
update public.hackathons
set last_updated_at = '2000-01-01 00:00:00+00'
where id = (current_setting('test.created_record')::jsonb ->> 'hackathonId')::uuid;
select ok(
  (select last_updated_at > '2000-01-01 00:00:00+00'::timestamptz
   from public.hackathons
   where id = (current_setting('test.created_record')::jsonb ->> 'hackathonId')::uuid),
  'hackathon update trigger writes last_updated_at rather than a nonexistent updated_at column'
);

select throws_ok(
  format(
    $$select public.persist_ingestion_record(
      %L::uuid,
      jsonb_build_object(
        'sourceId', 'b5b50000-0000-4000-8000-000000000021',
        'raw', jsonb_build_object('title', 'missing identity'),
        'normalized', jsonb_build_object('title', 'missing identity'),
        'status', 'imported',
        'confidenceScore', 20,
        'hackathonAction', jsonb_build_object(
          'type', 'create',
          'payload', jsonb_build_object('title', 'must roll back after failed persist', 'verification_status', 'pending', 'publication_status', 'draft')
        )
      )
    )$$,
    current_setting('test.persist_run')::uuid
  ),
  'P0001'::char(5),
  'Discovered event identity is required',
  'invalid identity is rejected after the attempted hackathon insert'
);
select is(
  (select count(*) from public.hackathons where title = 'must roll back after failed persist'),
  0::bigint,
  'failed persistence rolls back the earlier hackathon insert from the same function call'
);
select throws_ok(
  format(
    $$select public.persist_ingestion_record(
      %L::uuid,
      jsonb_build_object('sourceId', 'b5b50000-0000-4000-8000-000000000021', 'status', 'not-a-status')
    )$$,
    current_setting('test.persist_run')::uuid
  ),
  'P0001'::char(5),
  'Invalid discovery status',
  'unsupported discovery status is rejected'
);
select throws_ok(
  format(
    $$select public.persist_ingestion_record(
      %L::uuid,
      jsonb_build_object('sourceId', 'b5b50000-0000-4000-8000-000000000021', 'status', 'imported', 'raw', jsonb_build_object('sourceRecordId', 'wrong-run'))
    )$$,
    current_setting('test.other_run')::uuid
  ),
  'P0001'::char(5),
  'Ingestion run lease is no longer active',
  'record cannot be persisted under a run owned by another source'
);

select set_config(
  'test.expiration_count',
  public.expire_stale_hackathons()::text,
  true
);
select is(current_setting('test.expiration_count')::integer, 3, 'expiration archives events with elapsed registration or event dates');
select is(
  (select publication_status from public.hackathons where id = 'b5b50000-0000-4000-8000-000000000023'),
  'archived',
  'event with an elapsed event end is archived'
);
select is(
  (select publication_status from public.hackathons where id = 'b5b50000-0000-4000-8000-000000000024'),
  'archived',
  'event with an elapsed registration deadline and no event end is archived'
);
select is(
  (select publication_status from public.hackathons where id = 'b5b50000-0000-4000-8000-000000000028'),
  'archived',
  'expired registration is archived even when the event end is in the future'
);
select is(
  (select publication_status from public.hackathons where id = 'b5b50000-0000-4000-8000-000000000025'),
  'published',
  'future registration deadline remains open'
);
select is(
  (select publication_status from public.hackathons where id = 'b5b50000-0000-4000-8000-000000000026'),
  'published',
  'unknown deadline is not falsely marked expired'
);

reset role;
select * from finish();
rollback;
