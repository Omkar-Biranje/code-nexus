# Code Nexus — Full Product Completion Tracker

Last updated: 6 December 2026 — refreshed staging audit

## Product commitment

The 8 December 2026 target is the release target, not a reason to remove differentiating capabilities. Team matching, skill-gap analysis, team formation, collaborative task management, live in-app notifications and a WhatsApp integration remain required product capabilities. A feature is complete only when its real data flow, permissions, UI states and tests work. Never present mock or local-only behaviour as live.

## Evidence from the student survey

The 34-response survey reports:
- 55.9% struggle to find a suitable team.
- 50% struggle to find the right skills.
- 64.7% need project ideas and problem-solving guidance.
- 73.5% experience project-progress tracking difficulty at least sometimes.
- 52.9% have missed a hackathon because they discovered it too late.

The survey supports the connected journey: Discover → Match → Team → Plan → Track. The sample is small (n=34) and 79.4% are first-semester students; describe these as directional findings, not proof of universal adoption.

## Reference prototype review

Reference: https://github.com/01010011S/CODE-NEXUS-v1.O

The reference UI is useful for interaction patterns: Dashboard, discovery, save/compare, team management, task tracking, progress, profile, notifications and settings. Its README describes browser-persisted Zustand demo state and no database or messaging integrations. Do not copy its demo credentials, sample users, mock listings or local-only state into Code Nexus. The production implementation must use Supabase Auth/Postgres/RLS/Realtime and actual sourced event records.

## Full feature acceptance scope

### 1. Discover
- Real sourced hackathon listings, provenance, publication/verification states, freshness and expiry.
- Search/filters for skills, themes, mode, location, prize, team size, deadlines and eligibility where facts exist.
- Detail pages distinguish organiser site, official event page, registration destination and discovery listing.
- Save/compare and deadline reminders.
- Unknown facts remain unknown; never invent eligibility, dates, prizes or registration links.

### 2. Match and skill-gap analysis
- Authenticated student profiles with skills, proficiency, experience, interests, availability, preferred roles, education/branch/semester and optional links.
- Discoverable profiles require explicit opt-in and privacy controls.
- Explainable rules-based matching using skills, interests, availability and role fit. Unknown dimensions are excluded and weights re-normalized.
- Skill-gap analysis compares stated team requirements with member skill records and flags missing/under-covered skills.
- Suggestions are guidance, not verified competence; no AI claim for deterministic matching.

### 3. Team formation
- Create teams/projects linked to hackathons, set goals and define required skills/roles.
- Discover teams, submit join requests and receive leader notifications.
- Accept/reject requests, manage roles, transfer leadership, remove members or leave.
- Enforce leader/member authorization and private workspace isolation.

### 4. Plan and Track
- Shared persisted task board with title, description, owner, priority, status, due date and comments.
- Create/assign/update/move/complete/delete tasks with team-scoped authorization.
- Project progress derives from persisted task states, not demo counters.
- Realtime updates for team, task, comment and membership changes.

### 5. Notifications and WhatsApp
- Persisted in-app notifications for join requests, team changes, task assignments/status changes and hackathon deadlines.
- Realtime notification updates and read/unread controls.
- WhatsApp connection for opted-in users: phone verification, explicit consent/opt-out, preferences, message templates/rate limits and provider delivery callbacks.
- Use an approved WhatsApp Business provider/API and server-side secrets. Never claim a message was sent without provider confirmation.

### 6. Beginner project help
- Beginner-friendly project/problem-solving guidance.
- Reviewed learning resources linked to actual skill gaps and event themes.
- Do not invent resources, claim learning completion or imply a generative model ran when it did not.

### 7. Production readiness
- Auth, RLS and server-side validation for every private record.
- Mobile/desktop responsive UI, keyboard/accessibility review and loading/empty/error/permission states.
- Automated matching, skill-gap, task, notification and RLS isolation tests.
- Two-account browser E2E, migration-history reconciliation, staging smoke tests, production review, rollback and public route checks.

## Verified implementation status — 6 December 2026

### Code and CI
- Discovery source adapters and staging ingestion/enrichment are implemented. Brabble.ai + Hackalendar scheduled ingestion remains active; latest source run succeeded with 433 discovered, 372 updated and zero failures. Brabble slug-collision/update-path fixes are deployed to staging and repeat-run idempotency was verified (request 1260: 425 discovered, 364 updated, 0 record/run failures).
- Saved-hackathon Dashboard and Save/Unsave use real Supabase rows and user-scoped RLS.
- Compare works for up to three real published hackathons; its selection is browser-local, not cross-device.
- Student profile and skill editing is implemented against Supabase. A Supabase Auth auth.users trigger creates each new student's profile and notification preferences; the rollback-only pgTAP test inserts a temporary Auth user and verifies both records.
- Team discovery/creation, required skills, join requests, leader/member actions and explainable rules-based matching are implemented in the collaboration branch.
- Teammate matching ranks opted-in students against recruiting teams led by the signed-in user, excludes existing/invited members and supports sending invitations.
- Invitees have an Invitations tab and can accept or decline using an authenticated, capacity-locked RPC; invitation and response notifications are persisted.
- Student and team profiles store explicit interest tags and availability. Empty/unknown preferences are excluded from match scoring; explicit conflicts remain scoreable.
- Skill-gap analysis is implemented and unit-tested; missing skill data is not treated as proven coverage.
- Shared team tasks and comments persist in Supabase; workspace supports assignment, priority, due date, status, create/edit/delete workflows. Delete controls are restricted to team leaders/task creators.
- In-app Notifications page reads/writes persisted notification rows and subscribes to Supabase Realtime. Database triggers generate team/task notifications; hourly hackathon deadline reminders are scheduled.
- WhatsApp foundation is deployed on staging: private outbox/phone-link/webhook tables, server-managed consent/verification, and three Active Edge Functions (`whatsapp-link-code`, `whatsapp-webhook` and `whatsapp-dispatch`). The one-minute dispatcher cron now reads `CODE_NEXUS_CRON_SECRET` from Vault rather than embedding the credential in the job command. The one-minute cron receives HTTP 200 with `paused: true` while Meta credentials are absent; no outbound WhatsApp message has been sent.
- Matching/skill-gap/availability tests and fresh-database migration/pgTAP tests are included.
- `/project-guides` provides original practice briefs (clearly labelled as ideas, not validated opportunities) and reviewed links to official MDN, React, Python, GitHub Skills and Supabase learning material.
- Explore has independent event-verification and registration-destination verification filters, backed by separate server-side and client-side filters. Hackathon cards and detail pages show both trust statuses independently.
- CI run `47557662208` passed all three jobs on `0d4cb866e8763914ed6ec173787acc9c4736cc28`, including application tests/lint/build, Edge Function checks, fresh-database migrations and 65 collaboration/Auth signup pgTAP assertions, plus proxy security. Latest exact Explore verification-filter commit `da8f6c87160c20ec68111c64da94ea30e298a564` passed all three CI jobs in run `47557852738`.

### Staging database and security
- Applied migration `20261205184316_security_definer_privilege_hardening` (source filename aligned to this recorded version). Anonymous EXECUTE on `is_admin`, `is_organizer_member` and the link-history trigger is revoked; `is_admin` is bound to `auth.uid()`; anonymous organizer reads are limited to verified profiles. Verification query confirms the grants and policies. Supabase Security Advisor no longer reports anonymous SECURITY DEFINER warnings; remaining warnings are 12 authenticated SECURITY DEFINER functions requiring per-function review and leaked-password protection disabled.
- Staging project contains `student_profiles`, `student_skills`, `team_projects`, `team_members`, `team_required_skills`, `team_join_requests`, `project_tasks`, `task_comments`, `user_notifications` and `notification_preferences`; RLS is enabled on each. The Auth signup bootstrap trigger is present on `auth.users`; its function uses SECURITY DEFINER with an empty search path and is not executable by anon/authenticated roles.
- Policies were inspected for user-owned profiles/notifications, discoverable opt-in profiles/teams and active-team-only task/comment reads.
- Privileged helper/trigger functions use fixed empty search paths and execute grants were checked; sensitive trigger functions are not executable by PUBLIC/anon.
- Team/task/comment/notification tables are in the Supabase Realtime publication. The hourly deadline-reminder cron is active.
- The invitation, team matching-context, WhatsApp outbox, security hardening, Auth profile bootstrap and Vault-backed WhatsApp cron migrations were applied to staging and verified. Supabase recorded `20261205180042_team_invites`, `20261205180048_team_matching_context`, `20261205182151_whatsapp_notification_pipeline`, `20261205184316_security_definer_privilege_hardening`, `20261205190854_auth_student_profile_bootstrap` and `20261205190857_whatsapp_cron_secret_vault`; source migration filenames have been aligned to these versions. `team_projects.interests`/`availability`, the invite RPC, WhatsApp outbox, phone-link tables, RLS guards, enqueue trigger and dispatcher cron are present.
- **Legacy migration-history drift remains:** the initial social-collaboration foundation migration is absent from recorded history although its objects exist, and several older migration version/name pairs differ from checked-in filenames. Do not run a broad `supabase db push` until older history is reconciled deliberately.

### Deployments
- Discovery preview: https://code-nexus-staging-preview.onrender.com (branch `automation/brabble-source-adapter`).
- Collaboration preview: https://code-nexus-collaboration-preview.onrender.com (branch `feature/team-matching-collaboration`). Render confirmed the SPA rewrite is applied to the existing static service; latest confirmed Live deploy is `dep-dca6046k1f9s738t59eg` from commit `0c9985fdb842d5ff568a1003dcf11288f8b1aef4`. Latest branch commit `da8f6c8` has passed CI and is awaiting the next frontend deploy.
- Both Render services have only the public `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` frontend variable names configured.
- Render SPA rewrite `/* → /index.html` is present in the approved Render Blueprint and was applied by deploy `dep-dca6046k1f9s738t59eg`. A browser-based direct-refresh test of `/teams`, `/profile`, `/notifications` and `/workspace/:projectId` remains pending because external page inspection was blocked.
- Production Supabase and production frontend remain untouched. PRs #2, #3 and #4 remain open/draft; no merge has been performed.

### Still outstanding — do not misrepresent
- Two-account browser walkthrough of signup/login, profile opt-in, matching, create/join team, leader acceptance, task assignment, comments, Realtime and notification read state. The Auth trigger is applied, but Auth URL allowlisting and real-account signup/reset flows still need verification.
- Browser direct navigation/refresh checks for `/teams`, `/profile`, `/notifications`, `/workspace/:projectId`, `/dashboard` and `/compare` after the SPA rewrite.
- Student usability review of the new project-guide page and learning links.
- Meta provider onboarding is outstanding: WABA/registered sender, access token, App Secret, webhook verify token, link-code pepper and an approved Utility template. The staging phone-link, webhook and dispatcher code is deployed, but provider delivery is paused; **the WhatsApp bot has not completed a real message exchange and no outbound delivery is live**.
- Resolve legacy migration-history drift before broad schema sync; review and apply production migrations only after reproducible clean-database and staging checks.
- Catalogue trust gap: 378 published records are pending review, none are event-verified, and only 3 registration destinations have verification timestamps. Enrichment status after the ID-matched Unstop batches is 44 succeeded, 346 partial, 17 needs review and 19 failed. Fix source/enrichment issues and complete actual verification; do not bulk-promote records.
- Production auth redirect URLs, secrets, migration/function deployment, browser smoke tests and rollback validation.

## Execution order

1. Complete the Render SPA rewrite and two-account staging browser walkthrough.
2. Fix any real defects found in profile, matching, skill gaps, team membership, task permissions and Realtime.
3. Reconcile staging migration history against checked-in migrations; verify a fresh production migration plan before applying anything.
4. Review beginner project/resource guidance with students.
5. Integrate WhatsApp only with provider credentials, verified sender, phone verification, explicit consent and delivery callbacks.
6. Run all release checks, obtain explicit release approval, deploy production and verify the public URL.

External WhatsApp approval/credentials are a real integration dependency. If unavailable by the release date, ship the verified in-app notification capability and state WhatsApp as not yet connected; never simulate message delivery.
