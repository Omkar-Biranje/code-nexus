-- Historical staging migration marker.
-- The idempotent student-profile bootstrap and duplicate-insert guard are
-- represented by the canonical auth_student_profile_bootstrap migration.
-- This no-op preserves the legacy staging migration timeline on clean installs.
select 1;
