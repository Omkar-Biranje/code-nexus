begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select no_plan();

select is(
  (
    select column_default
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'ingestion_sources'
      and column_name = 'is_enabled'
  ),
  'false',
  'new ingestion sources default to disabled'
);

select ok(
  exists (
    select 1
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'hackathons'
      and t.tgname = 'hackathons_set_last_updated_at'
      and not t.tgisinternal
  ),
  'the hackathons timestamp trigger exists before retrying its migration block'
);

select lives_ok(
  $test$
  do $migration$
  begin
    execute 'drop trigger if exists hackathons_set_updated_at on public.hackathons';
    execute 'drop trigger if exists hackathons_set_last_updated_at on public.hackathons';
    execute 'create trigger hackathons_set_last_updated_at before update on public.hackathons for each row execute function public.set_hackathon_last_updated_at()';
  end
  $migration$;
  $test$,
  'the Phase 5B trigger replacement can be retried when its intended trigger already exists'
);

select is(
  (
    select count(*)
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'hackathons'
      and t.tgname = 'hackathons_set_last_updated_at'
      and not t.tgisinternal
  ),
  1::bigint,
  'retry leaves exactly one last_updated_at trigger'
);

insert into public.hackathons (
  id, title, verification_status, publication_status, last_updated_at
)
values (
  'b5b50000-0000-4000-8000-000000000028',
  'pgtap timestamp trigger fixture',
  'pending',
  'draft',
  '2000-01-01 00:00:00+00'
);

update public.hackathons
set title = 'pgtap timestamp trigger fixture updated',
    last_updated_at = '2000-01-01 00:00:00+00'
where id = 'b5b50000-0000-4000-8000-000000000028';

select ok(
  (
    select last_updated_at > '2000-01-01 00:00:00+00'::timestamptz
    from public.hackathons
    where id = 'b5b50000-0000-4000-8000-000000000028'
  ),
  'hackathons update trigger writes last_updated_at'
);

select * from finish();
rollback;