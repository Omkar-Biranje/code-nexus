create table if not exists public.hackathon_enrichment (
  hackathon_id uuid primary key references public.hackathons(id) on delete cascade,
  status text not null default 'pending'
    check (status = any (array['pending','processing','partial','succeeded','needs_review','blocked','failed'])),
  attempts integer not null default 0 check (attempts >= 0),
  attempted_at timestamptz,
  enriched_at timestamptz,
  page_url text check (page_url is null or page_url ~* '^https://'),
  page_title text,
  extracted_fields jsonb not null default '{}'::jsonb,
  field_sources jsonb not null default '{}'::jsonb,
  issues jsonb not null default '[]'::jsonb,
  error_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists hackathon_enrichment_status_attempted_idx
  on public.hackathon_enrichment (status, attempted_at);

alter table public.hackathon_enrichment enable row level security;
revoke all on table public.hackathon_enrichment from anon, authenticated;
grant all on table public.hackathon_enrichment to service_role;

comment on table public.hackathon_enrichment is
  'Internal enrichment audit: extracted event facts, source URLs, field provenance, and conflicts. Service role only.';