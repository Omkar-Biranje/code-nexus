-- Historical staging migration marker.
-- Hosted-event capacity fields and constraints are represented by the canonical
-- 20261212192317_hosted_event_registration_and_announcement_notifications.sql
-- migration and its follow-up registration safety migration.
-- This no-op preserves the legacy staging migration timeline on clean installs.
select 1;
