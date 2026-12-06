begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select no_plan();

insert into public.ingestion_sources (id, name, source_type)
values
  ('b5b50000-0000-4000-8000-000000000011', 'pgtap lease source one', 'test'),
  ('b5b50000-0000-4000-8000-000000000012', 'pgtap lease source two', 'test');

set local role service_role;

select set_config(
  'test.claim_one',
  public.claim_ingestion_run('b5b50000-0000-4000-8000-000000000011', 300)::text,
  true
);
select is((current_setting('test.claim_one')::jsonb ->> 'acquired')::boolean, true, 'first valid claim acquires a run');
select ok((current_setting('test.claim_one')::jsonb ->> 'runId') is not null, 'first claim returns a run identifier');

select set_config(
  'test.competing_claim',
  public.claim_ingestion_run('b5b50000-0000-4000-8000-000000000011', 300)::text,
  true
);
select is((current_setting('test.competing_claim')::jsonb ->> 'acquired')::boolean, false, 'a second active claim for the same source is rejected');
select is(
  current_setting('test.competing_claim')::jsonb ->> 'activeRunId',
  current_setting('test.claim_one')::jsonb ->> 'runId',
  'competing claim reports the existing active run'
);
select is(
  (select count(*) from public.ingestion_runs where source_id = 'b5b50000-0000-4000-8000-000000000011' and status = 'running'),
  1::bigint,
  'competing claim does not create or overwrite a second active run'
);

select is(
  public.heartbeat_ingestion_run((current_setting('test.claim_one')::jsonb ->> 'runId')::uuid, 600),
  true,
  'heartbeat succeeds for the correct active run'
);
select is(
  public.heartbeat_ingestion_run('b5b50000-0000-4000-8000-000000000099', 300),
  false,
  'heartbeat rejects an unknown run identifier'
);

update public.ingestion_runs
set lease_expires_at = now() - interval '1 second'
where id = (current_setting('test.claim_one')::jsonb ->> 'runId')::uuid;
select is(
  public.heartbeat_ingestion_run((current_setting('test.claim_one')::jsonb ->> 'runId')::uuid, 300),
  false,
  'heartbeat rejects an expired lease'
);

select set_config(
  'test.recovered_claim',
  public.claim_ingestion_run('b5b50000-0000-4000-8000-000000000011', 300)::text,
  true
);
select is((current_setting('test.recovered_claim')::jsonb ->> 'acquired')::boolean, true, 'a new claim recovers an expired lease');
select is(
  (select status from public.ingestion_runs where id = (current_setting('test.claim_one')::jsonb ->> 'runId')::uuid),
  'failed',
  'expired run is marked failed during recovery'
);
select is(
  (select lease_expires_at from public.ingestion_runs where id = (current_setting('test.claim_one')::jsonb ->> 'runId')::uuid),
  null::timestamptz,
  'recovered expired run has its lease cleared'
);
select ok(
  current_setting('test.recovered_claim')::jsonb ->> 'runId'
    <> current_setting('test.claim_one')::jsonb ->> 'runId',
  'recovered lease is assigned a new run identifier'
);
select is(
  (select count(*) from public.ingestion_runs where source_id = 'b5b50000-0000-4000-8000-000000000011' and status = 'running'),
  1::bigint,
  'recovery leaves only one active run for the source'
);
select is(
  public.heartbeat_ingestion_run((current_setting('test.claim_one')::jsonb ->> 'runId')::uuid, 300),
  false,
  'the prior run cannot heartbeat after lease recovery'
);

select set_config(
  'test.claim_two',
  public.claim_ingestion_run('b5b50000-0000-4000-8000-000000000012', 300)::text,
  true
);
select is((current_setting('test.claim_two')::jsonb ->> 'acquired')::boolean, true, 'a separate source can hold an independent active run');

select throws_ok(
  $$select public.claim_ingestion_run('b5b50000-0000-4000-8000-000000000099', 300)$$,
  '23503'::char(5),
  null,
  'claim rejects a source identifier that does not exist'
);
select throws_ok(
  $$select public.claim_ingestion_run('b5b50000-0000-4000-8000-000000000011', 59)$$,
  'P0001'::char(5),
  'Invalid ingestion lease duration',
  'claim rejects a lease shorter than the supported range'
);
select throws_ok(
  $$select public.heartbeat_ingestion_run((current_setting('test.claim_two')::jsonb ->> 'runId')::uuid, 59)$$,
  'P0001'::char(5),
  'Invalid ingestion lease duration',
  'heartbeat rejects a lease duration shorter than the supported range'
);

reset role;
select * from finish();
rollback;
