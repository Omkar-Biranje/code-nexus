-- Explicit team matching context: interests and availability are
-- separate facts, not inferred from free-text goals.
begin;

alter table public.team_projects
  add column if not exists interests text[] not null default '{}'::text[],
  add column if not exists availability jsonb not null default '{}'::jsonb;

comment on column public.team_projects.interests is
  'Explicit team/project interest tags used for explainable teammate matching.';
comment on column public.team_projects.availability is
  'Explicit collaboration availability preferences; empty object means unknown.';

commit;
