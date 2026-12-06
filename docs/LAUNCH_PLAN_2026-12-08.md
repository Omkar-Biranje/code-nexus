# Code Nexus — Launch plan for Tuesday, 8 December 2026

**Deadline:** Tuesday, 8 December 2026  
**Timezone:** Asia/Kolkata (IST)  
**Release target:** a real, verified student platform—not a clickable mockup.  
**Scope rule:** Discover, Match, Skill Gaps, Team, Task Manager and live in-app notifications remain required. WhatsApp integration remains the final communication channel and is not to be simulated.

## 1. Product promise

**DISCOVER → UNDERSTAND → MATCH → TEAM → CLOSE SKILL GAPS → PLAN → BUILD → TRACK**

The 34-response survey found 52.9% late hackathon discovery, 55.9% difficulty finding a suitable team, 50% difficulty finding the right skills, 64.7% needing project ideas/problem-solving guidance and 73.5% reporting project-progress tracking difficulty at least sometimes. This sample is directional (n=34; 79.4% first-semester respondents).

## 2. Required feature acceptance scope

### Discover
- Real sourced listings with provenance, verification/freshness state and accurate official event/registration destinations.
- Search and filters for skills/domain, mode, location, prize, team size, deadline and eligibility where source data exists.
- Detail pages with known facts, unknown-data warnings, save/compare and deadline reminders.
- Never invent event facts, registration URLs or verification.

### Match and skill-gap analysis
- Authenticated student profiles with skills/proficiency, interests, preferred roles, availability, education/branch/semester and optional links.
- Explicit opt-in discoverability and privacy controls.
- Explainable deterministic matching for skill coverage, role fit, interests and availability. Exclude unknown dimensions and re-normalize the remaining weights.
- Team skill-gap report from real member skill records; identify missing/under-covered skills and give practical learning guidance.
- Label the engine rules-based; do not claim AI or treat self-reported proficiency as verified ability.

### Team formation
- Create a team/project linked to a hackathon; define goal, required skills/roles and team size.
- Discover teams, request to join, accept/reject/cancel join requests.
- Manage membership, roles, leadership transfer, leave/remove flows.
- Enforce team leader/member permissions and private workspace isolation.

### Project task manager
- Persisted shared task board with title, description, assignee, priority, status, due date, comments and ordering.
- Create, assign, edit, move, complete and delete tasks.
- Progress and overdue/upcoming views derived from persisted tasks.
- Milestones and project resource links; authorized teammates see updates.

### Live notifications and WhatsApp
- Persisted in-app notifications for team invitations/join requests, accept/reject, task assignment/status changes and event deadlines.
- Supabase Realtime for live notification updates; unread/read controls and preferences.
- WhatsApp connection for opted-in users with phone verification, explicit consent/opt-out, template/rate-limit handling and delivery callback reconciliation.
- Use an approved WhatsApp Business provider/API and server-side secrets. No delivery claim without provider confirmation.

### Beginner project guidance
- Curated/reviewed project, coding and problem-solving resources tied to event themes and actual skill gaps.
- Beginner-first explanations and actionable learning steps.
- Do not invent links or claim a user completed learning.

### Release quality
- Supabase Auth, RLS and server-side validation on every private record.
- Responsive accessible UI with loading/empty/error/permission states.
- Automated matching, skill-gap, task, notification and RLS isolation checks.
- Two-account browser E2E, direct-route refresh checks, migration-history reconciliation, release rollback and deployment smoke tests.
- Never expose service-role, provider or cron secrets in frontend variables or Git.

## 3. Reference prototype

Reference: https://github.com/01010011S/CODE-NEXUS-v1.O

Use its dashboard, discovery, comparison, team, progress, task board, profile and notification interactions as UI reference. The reviewed README states that its demo state is browser-persisted and it has no database or messaging integrations. Do not copy its fixed demo login, sample users, mock listings or local-only workflows into production.

## 4. Verified state — 6 December 2026, refreshed staging audit

### Implemented in the current collaboration branch
- Student profile and skill CRUD backed by Supabase; discoverability is opt-in.
- Explainable rules-based teammate matching. Unknown inputs are omitted from scoring and the remaining weights re-normalized.
- Skill-gap calculation against team required skills and member skill records; unit-tested.
- Team creation with required skills/roles, team discovery, join requests and leader notifications.
- Leader-to-student matching against recruiting teams led by the signed-in student; excludes existing/invited members and supports persisted invitations.
- Invitees can accept/decline through an authenticated capacity-locked RPC; invite notifications and leader responses are persisted.
- Student and team profiles hold explicit interests and availability; unknown/empty dimensions are excluded from match scoring.
- Team membership/role/leadership management and team settings.
- Shared Supabase-backed task board with owners, priorities, due dates, statuses, comments and create/edit/delete workflows.
- Persisted in-app notifications, read/unread management and Supabase Realtime subscription.
- Database triggers for join requests, task assignment and task updates; hourly hackathon-deadline notification cron.
- WhatsApp outbox migration was applied and verified at recorded version `20261205182151`. The three Edge Functions are Active and the one-minute cron receives HTTP 200 with `paused: true` because Meta provider secrets are not configured. No WhatsApp message has been sent.
- Collaboration tables exist in staging with RLS enabled, including profiles, skills, teams, members, required skills, join requests, tasks, comments, notifications and preferences.
- Invite and team matching-context migrations were applied and verified. `team_projects.interests`/`availability`, the authenticated invitation RPC, visibility helper, team-project SELECT policy and invitation trigger now exist. Recorded versions: `20261205180042` and `20261205180048`.
- Privileged helper/trigger functions use empty search paths and execute grants are restricted; team policies, membership guards and Realtime publication were inspected.
- `/project-guides` provides original practice briefs and reviewed links to official MDN, React, Python, GitHub Skills and Supabase learning resources.
- CI run `47614834628` passed all three jobs on exact head `7b5acf0929ed3dc5edce7afd766155b08f3c2e19`: application tests/lint/build, Edge Function type/unit tests including registration-destination regression coverage, fresh-database migrations/pgTAP and egress-proxy security.
- Security hardening migration `20261205184316_security_definer_privilege_hardening` has been applied to staging and verified. Anonymous helper/trigger EXECUTE is revoked, `is_admin` binds the requested ID to the caller, and anonymous organizer reads are restricted to verified profiles. Remaining Supabase Security Advisor warnings: 12 authenticated SECURITY DEFINER helpers/RPCs (review individually; several are intentionally used by authenticated RLS/RPC flows) and leaked-password protection disabled.

### Discovery and saved-opportunity foundation
- Brabble.ai and Hackalendar ingestion/enrichment are active in staging. The latest live refresh succeeded: Brabble discovered 423 and updated 365; Hackalendar discovered and updated 7; both source runs recorded zero failures.
- Latest staging audit: 480 total records, 379 published, 378 currently visible by the current/end/deadline query; zero published event records marked verified and all 379 remain pending. 43 registration destinations have an independent verification timestamp; 437 remain unverified/unknown. Enrichment status: 199 succeeded, 199 partial, 17 needs review and 18 failed. Do not describe published listings as event-verified.
- The Unstop identity-aware enrichment fix is deployed as `enrich-events` v21. The related refresh/update path is deployed as `refresh-events` v17 and `ingest-events` v18. It preserves a previously verified registration destination through ordinary source refreshes and refuses to treat an event-detail URL as a registration action.
- A link-history recovery restored only exact `/competitions/{eventId}/register` URLs whose numeric ID matched the record's stored Unstop source ID. Of the 35 recovered history candidates, 34 published listings have since been re-fetched successfully and have new registration-link verification timestamps; the archived record was not promoted. Event-level statuses remain pending.
- Targeted Brabble rerun request 1260: 425 discovered, 364 updated, 0 failures; duplicate slug cases remain imported exactly once.
- Saved Dashboard and Save/Unsave use real Supabase rows and user-scoped RLS.
- Compare uses up to three real published records; compare selection is browser-local, not cross-device.

### Current previews
- Discovery preview: https://code-nexus-staging-preview.onrender.com
- Collaboration preview: https://code-nexus-collaboration-preview.onrender.com. Render confirms deployment `dep-dcafgg59el5s73985kpg` is Live and serves exact branch commit `7b5acf0929ed3dc5edce7afd766155b08f3c2e19`. The SPA rewrite is applied to the existing static service.
- Both previews have only the public `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` variables.
- Render SPA rewrite `/* → /index.html` has been applied through the approved Blueprint. Verify direct refresh on `/teams`, `/profile`, `/notifications`, `/workspace/:projectId`, `/dashboard`, `/compare` and `/project-guides` in a real browser.

## 5. Real blockers — do not hide them

1. **Two-account E2E is pending.** Auth signup automatically provisions profile/preferences and passed an isolated rollback-only test, but real signup/email-confirmation/reset and the profile/match/team/task/Realtime journey still need two separate authenticated student accounts.
2. **Render deep-route browser testing is pending.** The rewrite is applied and the collaboration preview deploy is Live, but direct-route refresh still needs a real browser session.
3. **Legacy staging migration-history reconciliation is pending.** New invite, matching, WhatsApp and security migrations are now aligned to their recorded versions. Older collaboration history still has filename/version drift and the foundation migration is absent from history although its objects exist. Do not run broad `supabase db push` until this is deliberately reconciled.
4. **WhatsApp provider onboarding is pending.** The staging schema, consent/verification flow, webhook, dispatcher and cron are deployed. Meta WABA/registered sender, credentials, approved template and a real test recipient are still missing; the cron is safely paused and no WhatsApp message is live.
5. **Render deep-route E2E and student usability are pending.** The SPA rewrite is now applied; test direct-route refreshes and ask students to review Project Guides.
6. **Production has not been deployed.** Production Supabase/frontend remain untouched; PRs #2, #3 and #4 remain open/draft. Do not merge or deploy production until a separate production Supabase project, production secrets/redirects, release checks and explicit release approval.

## 6. Work sequence to the deadline

### Saturday 5 December — verify the real collaboration foundation
- Preserve the green discovery pipeline and current staging.
- Keep all profile, matching, skill-gap, team and task code in the release branch.
- Complete database/RLS/function review and fix issues found.
- Collaboration CI is green on exact branch head `95a807b`. The latest source is not yet live on Render (last Live SHA `6ff7994`).

### Sunday 6 December — end-to-end student workflows
- Configure Render SPA rewrite and check direct route refresh.
- Use two separate authenticated accounts to test profile opt-in, matching, team create/join, approval, member permissions, task create/assign/status/comment and live notifications.
- Fix actual defects and add regression tests.
- Have students review the project-guide usefulness and learning links.
- Reconcile staging migration history against the checked-in migration chain before any additional schema push.

### Monday 7 December — release candidate and provider setup
- Freeze features only after the required workflows have passed; do not cut the differentiators.
- Run audit, lint, application tests, build, Edge Function tests, fresh DB migrations/pgTAP and proxy security checks on the exact release SHA.
- Validate production migration plan, RLS, Auth redirect URLs, secrets, monitoring and rollback.
- Configure WhatsApp only if the provider account, verified sender, credentials and opt-in/phone verification flow are available. Test provider delivery callbacks; do not pretend.
- Deploy the verified candidate to production only after explicit release approval.

### Tuesday 8 December — production verification and presentation
- Run production signup/login, Explore, detail, Save, Compare, profile, matching, skill gaps, team creation/join, task assignment/status and Realtime notification walkthrough.
- Confirm direct route refresh, mobile/desktop UI, logs and data persistence.
- Demonstrate WhatsApp only when provider-confirmed delivery is enabled; otherwise state the precise provider onboarding blocker.
- Capture the real product, not demo data.

## 7. Definition of done

A feature is complete only if the persisted data flow, access control, UI states and automated checks pass. Team and task workflows must work across separate authenticated accounts. Match results must show their reasoning and disclose missing inputs. Notifications must arrive in the persisted inbox and update live. WhatsApp messages must be opt-in and provider-confirmed.

Do not remove or hide the differentiating capabilities. If provider approval/credentials block WhatsApp, keep the in-app notification system live and report WhatsApp as not connected; continue deploying every independent, verified feature without faking delivery.

## 8. Demo journey

Home → Explore/filter → event detail → sign in → build student profile and skills → find teammates → inspect match reasoning and skill gaps → create/request a team → approve membership → open workspace → assign and update tasks → receive live in-app notifications → show verified WhatsApp delivery only if connected.
