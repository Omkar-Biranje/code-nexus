-- CODE NEXUS Phase 5C follow-up: close helper grants and preserve external-ingestion defaults.
-- Additive migration; no existing data is rewritten.

begin;

-- PostgreSQL/Supabase may grant EXECUTE to anon through role/default privileges.
-- This helper is only used by authenticated organiser management policies.
revoke all on function public.can_manage_hackathon(uuid) from public, anon;
grant execute on function public.can_manage_hackathon(uuid) to authenticated;

-- persist_ingestion_record currently materializes a full hackathons row from JSON.
-- jsonb_populate_record produces NULL for omitted composite fields, so table
-- defaults are bypassed when that composite is inserted with SELECT (row).*.
-- Normalize only the two Phase 5C fields whose safe defaults are required for
-- external discovery records.
create or replace function public.apply_hackathon_origin_defaults()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.event_origin is null then
    new.event_origin := 'external';
  end if;

  if new.registration_host_type is null then
    new.registration_host_type := 'unknown';
  end if;

  return new;
end;
$$;

revoke all on function public.apply_hackathon_origin_defaults() from public, anon, authenticated;

drop trigger if exists hackathons_apply_origin_defaults on public.hackathons;
create trigger hackathons_apply_origin_defaults
before insert on public.hackathons
for each row execute function public.apply_hackathon_origin_defaults();

comment on function public.apply_hackathon_origin_defaults() is
  'Applies safe external/unknown defaults when whole-row JSON ingestion bypasses column defaults.';

commit;
