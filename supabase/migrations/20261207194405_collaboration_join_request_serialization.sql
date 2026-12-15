-- Historical staging migration marker.
-- Join-request locking, capacity and membership validation are represented by
-- the canonical collaboration workflow and join-request migrations.
-- This no-op preserves the legacy staging migration timeline; do not add DDL here.
select 1;
