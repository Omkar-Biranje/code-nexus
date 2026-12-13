-- Historical staging migration marker.
-- Hosted-event waitlist defaults and promotion safety are represented by the
-- canonical hosted-event registration and registration-safety migrations.
-- This no-op preserves the legacy staging migration timeline on clean installs.
select 1;
