begin;

revoke all on function public.expire_stale_hackathons()
  from public, anon, authenticated;
grant execute on function public.expire_stale_hackathons()
  to service_role;

commit;
