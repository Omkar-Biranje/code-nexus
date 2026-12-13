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
- Discovery source adapters and staging ingestion/enrichment are implemented. Brabble.ai + Hackalendar scheduled ingestion remains active. A live refresh smoke test after the latest deployment completed successfully: Brabble discovered 423 and updated 365 records; Hackalendar discovered and updated 7; both run records reported zero failures. Brabble slug-collision/update-path fixes remain deployed and repeated refresh is idempotent.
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
- CI run `47614834628` passed all three jobs on exact head `7b5acf0929ed3dc5edce7afd766155b08f3c2e19`: application tests/lint/TypeScript production build, Edge Function checks and unit tests (including registration URL regression coverage), fresh-database migrations/pgTAP, and pinned-egress proxy security.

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
- Collaboration preview: https://code-nexus-collaboration-preview.onrender.com (branch `feature/team-matching-collaboration`). Render confirms deploy `dep-dcafgg59el5s73985kpg` is **Live**, serving commit `7b5acf0929ed3dc5edce7afd766155b08f3c2e19`. The approved SPA rewrite `/* → /index.html` remains configured on this existing static service.
- Both Render services use only public frontend `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` settings.
- Direct-route refresh and two-account browser checks remain pending because an external browser session was not available in this run; the route rewrite itself is configured and the Render deployment is Live.
- Production Supabase and production frontend remain untouched. PRs #2, #3 and #4 remain open/draft; no merge has been performed.

### Local VS Code handoff
- Latest tested GitHub branch head is `7b5acf0` on `feature/team-matching-collaboration`; the public collaboration preview is deployed from that commit.
- A Windows PowerShell sync/check script is supplied separately. It fast-forwards this branch, installs the locked dependencies, runs lint/tests/build and confirms the local dev-server command. It stops without changing anything if the working tree is dirty; review and preserve local edits (including `package-lock.json`) before running it.

### Still outstanding — do not misrepresent
- Two-account browser walkthrough of signup/login, profile opt-in, matching, create/join team, leader acceptance, task assignment, comments, Realtime and notification read state. The Auth trigger is applied and its data path is proven in isolated CI, but there are no real student test accounts yet. Auth URL allowlisting and real-account signup/reset flows still need verification.
- Browser direct navigation/refresh checks for `/teams`, `/profile`, `/notifications`, `/workspace/:projectId`, `/dashboard` and `/compare` after the SPA rewrite.
- Student usability review of the new project-guide page and learning links.
- Meta provider onboarding is outstanding: WABA/registered sender, access token, App Secret, webhook verify token, link-code pepper and an approved Utility template. The staging phone-link, webhook and dispatcher code is deployed, but provider delivery is paused; **the WhatsApp bot has not completed a real message exchange and no outbound delivery is live**.
- Resolve legacy migration-history drift before broad schema sync; review and apply production migrations only after reproducible clean-database and staging checks.
- Catalogue trust gap: latest staging query shows 480 records, 379 published (378 currently visible), zero event-level verified, and all 379 published records pending review. 43 registration destinations have an independent verification timestamp (437 still unverified/unknown). Enrichment statuses: 199 succeeded, 199 partial, 17 needs review and 18 failed. Automated registration-page verification is not human verification of event facts; do not bulk-promote events.
- Production auth redirect URLs, secrets, migration/function deployment, browser smoke tests and rollback validation.

## Execution order

1. Complete the Render SPA rewrite and two-account staging browser walkthrough.
2. Fix any real defects found in profile, matching, skill gaps, team membership, task permissions and Realtime.
3. Reconcile staging migration history against checked-in migrations; verify a fresh production migration plan before applying anything.
4. Review beginner project/resource guidance with students.
5. Integrate WhatsApp only with provider credentials, verified sender, phone verification, explicit consent and delivery callbacks.
6. Run all release checks, obtain explicit release approval, deploy production and verify the public URL.

External WhatsApp approval/credentials are a real integration dependency. If unavailable by the release date, ship the verified in-app notification capability and state WhatsApp as not yet connected; never simulate message delivery.


## Verified external-testing readiness update — 13 December 2026

This section supersedes the older deployment, migration-history and catalogue snapshots above.

### Shareable preview and route checks
- Vercel Preview SSO protection, password protection and trusted-IP restrictions are disabled at the project level.
- Current shareable branch alias: https://code-nexus-git-feature-hosted-event-registrati-5880a1-hackmind1.vercel.app
- The hosted-event URL builder now uses `window.location.origin`, so events created from a preview link back to that same deployment rather than a hard-coded production hostname.
- HTTP 200 route smoke checks passed for Home, Explore, Signup, Login, Dashboard, Profile, Teams, Skill Gaps, Tasks, Notifications, Compare, Organizer, My Registrations, Project Guides, Admin, the QA event detail page and its registration page.
- These are HTTP/SPA-shell checks only; they do not prove JavaScript hydration, real sign-in, email confirmation, interactive form completion, or mobile layout.

### Staging test fixtures and end-to-end backend evidence
- A staging-only organizer, `Code Nexus Preview QA`, and clearly labelled `Code Nexus Preview QA Event` have been created. It has capacity one and waitlisting enabled; it is explicitly a test fixture, not a real competition.
- Hosted-event registration was tested transactionally with two confirmed staging identities: first registration, second waitlist, waitlist promotion after withdrawal, organizer acceptance and announcement publication all passed. The transaction was rolled back.
- Team collaboration was tested transactionally with two confirmed staging identities: join request, leader approval, member activation, task assignment/update, comment creation and targeted notifications all passed. The transaction was rolled back.
- No test passwords or real participant inboxes were created or handled by this automation.

### Migration history reconciliation
- The staging migration ledger now contains **51 entries**, matching the **51 checked-in repository migrations** by version and name.
- Existing legacy version drift was reconciled as a metadata-only update; schema objects and user/catalogue rows were not replayed or dropped.
- Historical staging-only migrations are represented by explanatory no-op SQL markers, preserving repeatable clean-database installs.
- A new hardening migration `20261213100000_security_definer_search_path_hardening` was applied to staging. It sets an empty `search_path` for `can_manage_hackathon` and `request_organizer_profile`. Both still deny anon execution and retain authenticated execution for their scoped RPC usage.
- Staging's 28 public application tables all have RLS enabled.

### CI and security evidence
- CI #662 passed on code/migration commit `be2163fc415a6f18cda6432e10ec103259488b1c`: application tests, audit, lint/build, Edge Function checks, fresh Supabase migrations/pgTAP, 25-user collaboration isolation and pinned-egress proxy security.
- Documentation-only commits followed that validated code/migration commit.
- Supabase Security Advisor still reports the broad authenticated SECURITY DEFINER warning for 18 callable functions (the two with broader search paths were corrected), 29 RLS init-plan performance findings, 6 multiple-permissive-policy findings and 5 informational RLS-without-policy findings on internal service-only tables.
- Staging leaked-password protection remains disabled. Supabase documents this feature as a Pro-plan feature; owner must enable it in Auth password security if supported by the current subscription. Do not buy or upgrade a plan without explicit approval.

### Remaining owner/browser gates before real external signups
1. In Supabase Auth → URL Configuration, set the staging Site URL to the stable preview alias and allow:
   - `https://code-nexus-git-feature-hosted-event-registrati-5880a1-hackmind1.vercel.app/**`
   - `https://code-nexus-*-hackmind1.vercel.app/**`
2. Configure custom SMTP before inviting external testers. Supabase's built-in hosted sender only delivers to email addresses belonging to the Supabase organization's team; other recipients fail with `email_address_not_authorized`. Keep email confirmation enabled.
3. Test signup, confirmation, login, logout, password reset and recovery in a real browser with inboxes controlled by the testers.
3. Run the two-human browser walkthrough across profile, Explore, team creation/join, tasks/comments, notifications, hosted registration and waitlist; check desktop and mobile layouts.
4. Keep WhatsApp explicitly marked as not connected until Meta setup, approved template, webhook and real opted-in delivery are verified.

Production remains separate and untouched by this staging readiness work: production has schema but no Auth users or event catalogue rows, and its discovery sources remain disabled. Do not merge PR #20 or switch Vercel production environment variables as part of this staging user-test release.
