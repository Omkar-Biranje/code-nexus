-- Remove the recursive self-query from the recipient's notification UPDATE policy.
-- The existing BEFORE UPDATE trigger still blocks changes to every field except
-- read_at, and column-level grants enforce that restriction for Data API users.
drop policy if exists user_notifications_update_own on public.user_notifications;

create policy user_notifications_update_own
  on public.user_notifications
  for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

revoke update on table public.user_notifications from authenticated;
grant update (read_at) on table public.user_notifications to authenticated;
