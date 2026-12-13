-- Historical staging migration marker.
-- Its final Realtime publication state is defined by the canonical migrations
-- 20261205180500_enable_social_realtime.sql and
-- 20261212165510_enable_hackathon_realtime.sql.
-- This no-op marker preserves the legacy staging migration timeline without
-- duplicating publication changes on clean installations.
select 1;
