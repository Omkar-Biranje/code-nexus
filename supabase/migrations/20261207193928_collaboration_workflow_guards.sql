-- Historical staging migration marker.
-- Final collaboration authorization and workflow guards are represented by the
-- canonical migrations 20261205165949_social_collaboration_access_hardening.sql,
-- 20261205174000_team_membership_notification_guards.sql,
-- 20261205180000_collaboration_flow_fixes.sql and
-- 20261209070013_team_join_request_resubmission_and_invite_routing.sql.
-- The current repository's fresh-database CI validates the consolidated schema.
select 1;
