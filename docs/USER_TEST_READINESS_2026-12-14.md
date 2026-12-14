# Code Nexus — user-testing readiness (14 December 2026)

## Release decision

**Staging: CI-verified and ready for a supervised two-account walkthrough after the Auth owner gates below. Public production: blocked.**

Do not use the production domain for student testing. Do not merge PR #20 or promote a staging deployment to Production.

## Current code and preview

- Repository: [Omkar-Biranje/code-nexus](https://github.com/Omkar-Biranje/code-nexus)
- Branch: `feature/hosted-event-registration-whatsapp`
- Current code head: `55352d2d2b94d3b64c7a880d96c1f0de5c74d641`
- PR #20 remains open against `main`: [hosted registration and participant notifications](https://github.com/Omkar-Biranje/code-nexus/pull/20)
- PR #21 (Figma-inspired UI refinement) is already merged into this feature branch.
- Stable tester alias: https://code-nexus-git-feature-hosted-event-registrati-5880a1-hackmind1.vercel.app
- Exact latest READY preview: https://code-nexus-2cbvttew6-hackmind1.vercel.app
- Latest Vercel preview deployment: `dpl_84J7pnaCHLH4W5QKMtz3XnheZQga`, commit `55352d2`.
- Stable alias and exact latest preview were fetched successfully and served the same frontend asset bundle.
- Both preview domains are wired to staging Supabase. Production has a separate backend connection.

## Automated test evidence — current branch head

GitHub Actions:
- [Source integration CI #736](https://github.com/Omkar-Biranje/code-nexus/actions/runs/49332427065): **passed**.
- CODE NEXUS build workflow #222: **passed**.

The successful source integration workflow covered:
- Application tests, dependency audit, ESLint, TypeScript and Vite production build.
- Chromium Playwright desktop and mobile smoke tests, including the home page, Compare empty state, Explore search interaction, signup validation, password-reset/recovery screens, protected-route redirect, mobile menu/filter toggle, viewport overflow and uncaught page errors.
- 51 Deno Edge Function tests and type checks.
- 15 fresh-database pgTAP files / 310 database assertions, including the hosted registration lifecycle and RLS auth-context migration.
- Disposable 25-user collaboration/isolation test: 25 teams created, invitation acceptance, join-request approvals, task assignment/status, comments, notifications, cross-account isolation and WhatsApp outbox consent gating.
- Pinned egress proxy security tests, static analysis and Docker build.

The browser job is an unauthenticated UI smoke suite. It does **not** send confirmation emails, create live student accounts, or replace a real two-person browser walkthrough. The 25-user workflow and hosted-registration tests use disposable local CI identities/data, not staging student accounts.

## Feature acceptance status

| Feature area | Implemented path | Automated evidence | Still required in the live browser |
|---|---|---|---|
| Home and navigation | Responsive hero, nav, workflow and CTAs | Desktop/mobile Playwright, route checks | Review visual hierarchy and all links with testers |
| Explore | Supabase-backed published event catalogue, search and filters | Explore route + search interaction; live staging catalogue query | Try real filters, pagination, refresh, empty/error states |
| Event details | Organiser, event and registration destinations kept separate | Route shell smoke, catalogue link/provenance checks | Open several events and check accuracy/expired links |
| External registration | Opens the organiser/platform registration destination | Four verified listing destinations corrected in staging; registration policy is distinct from hosted flow | Open external destination on a real browser/device |
| Saved events | User-scoped persisted Supabase bookmarks | Existing unit/DB/RLS coverage | Save, remove and refresh with a signed-in student |
| Compare | Compare up to three real event records; shortlist selection is browser-local | Compare route and empty-state smoke | Add/remove several events and verify comparison facts |
| Student profiles | Profile, skills, interests, availability, roles and discoverability | Auth profile bootstrap and database/RLS tests | Edit/save with two real student accounts; test opt-in privacy |
| Team Finder | Rules-based explainable matching; unknown signals excluded/reweighted | Matching and skill-gap unit tests | Compare real opted-in profiles and send requests |
| Skill gaps | Team requirements compared with member skills | Matching/skill-gap tests | Validate gaps update after profile/team changes |
| Teams | Create, invite, join requests, accept/reject and member permissions | 25-user CI workflow and RLS isolation | Two students complete join/invite flow in browser |
| Workspace and tasks | Persisted teams, tasks, owners, status, due dates and comments | 25-user workflow, notification and isolation tests | Cross-device realtime update and workspace usability |
| Notifications | Persisted in-app notifications and read state | Notification pgTAP and 25-user recipient/isolation tests | Confirm correct live inbox, unread and mark-read behavior |
| Project guides | Beginner project briefs and curated learning links | Build and public route checks | Open links and review usefulness |
| Organizer dashboard | Organizer applications, hosted events, participant roster, status actions and announcements | Hosted-registration pgTAP; role/permission tests | Owner/editor browser walkthrough |
| Hosted registration | In-app registration, capacity, waitlist, withdrawal, promotion, organizer actions | Capacity-one pgTAP lifecycle, duplicate and external-event rejection, targeted announcements/read state | Complete the clean staging QA event with two browser accounts |
| Admin operations | Source and event verification controls; privileged admin-only checks | Database policies and CI checks; direct live permission review | Admin account walkthrough and verify non-admin denial |

## Staging Supabase — current snapshot

Project: `code-nexus-staging`, ref `cdxrypnhpbklqxzjncso`, region `ap-south-1`.

- Project health: ACTIVE_HEALTHY.
- Catalogue: **580 total** — **192 published**, **335 archived**, **53 drafts**.
- Published: **184 verified**, **8 pending**.
- Four verified listings that previously had no verified registration destination now have organiser/platform-backed Unstop destinations and manual provenance.
- One remaining published row without a verified registration destination is the separate pending DeFy duplicate; it remains pending review.
- No published row is missing its official event URL.
- Unknown/missing structured dates, fee, prize or eligibility are not automatically false data. Do not invent unavailable facts.
- The original `Code Nexus Preview QA Event` has one existing registered participant. It has **not** been modified or cleared.
- A separate clean QA event now exists: `code-nexus-qa-clean-capacity-2026-dec`. It is published as a clearly-labelled staging fixture, capacity 1, waitlist enabled, verified organizer, and has zero registrations.

### Discovery source coverage and health

Only these two integrations are enabled in staging:
1. Brabble.ai
2. Hackalendar

There are no active direct crawler integrations for Devpost, MLH, Hack2Skill, Unstop or Reskilll.

Latest 24-hour query:
- Brabble.ai: 46 successful runs, 3 failed; latest run succeeded with 400 discovered / 338 updated.
- Hackalendar: 48 successful runs, 1 failed; latest run succeeded with 3 discovered / 3 updated.
- Both sources are enabled and their latest runs succeeded. Four failures remain in the 24-hour history, so do not describe the window as failure-free. Continue monitoring.

### Staging users and test data

Latest counts before the new fixture:
- 4 Auth users / 4 student profiles.
- 1 existing team.
- 1 registration on the original QA event.
- 0 project tasks and 0 comments.

The new clean QA event is unregistered. Use two controlled, distinct student accounts for the browser walkthrough. Do not delete the original registration.

## Hosted-event browser test for Monday

Use the separate clean event, not the original QA event:

https://code-nexus-git-feature-hosted-event-registrati-5880a1-hackmind1.vercel.app/hackathons/code-nexus-qa-clean-capacity-2026-dec

Registration page:
https://code-nexus-git-feature-hosted-event-registrati-5880a1-hackmind1.vercel.app/hackathons/code-nexus-qa-clean-capacity-2026-dec/register

Test with two separate student browser profiles:
1. Student A registers; status must be `registered`.
2. Student B registers; status must be `waitlisted`.
3. Student A withdraws; Student B must be promoted to `registered`.
4. Organizer accepts/updates status and publishes an announcement.
5. Verify only the correct active/consenting participant receives the announcement and notification; test unread/read state.
6. Confirm an unrelated account cannot view another participant's private registration/workspace data.

External events have a different workflow: the registration action must open the organiser/platform page. Never use an external event to claim the hosted registration flow passed.

## Authentication and email — owner action still required

Playwright has tested signup validation and password-recovery screens, but not live inbox delivery. Before inviting external testers:

1. In [Staging Auth URL Configuration](https://supabase.com/dashboard/project/cdxrypnhpbklqxzjncso/auth/url-configuration), set the Site URL to the stable preview alias and allow:
   - `https://code-nexus-git-feature-hosted-event-registrati-5880a1-hackmind1.vercel.app/**`
   - `https://code-nexus-*-hackmind1.vercel.app/**`
2. Configure custom SMTP in [Staging SMTP settings](https://supabase.com/dashboard/project/cdxrypnhpbklqxzjncso/auth/smtp). Use a verified Resend domain or a dedicated Gmail account with an App Password for a small pilot.
3. Keep email confirmation enabled.
4. With two genuinely different student inboxes, test signup, confirmation, login/logout, password-reset email delivery and successful recovery callback.

Enter SMTP credentials only in the Supabase dashboard, not this chat, source code, GitHub or frontend environment variables. Until the real messages arrive and links work, external signup/reset is **not verified**. If SMTP is not ready, test other features using controlled existing confirmed accounts and mark external signup/reset as pending.

## Security and performance

- RLS is enabled on all 28 public application tables.
- Five internal tables with no client RLS policies have been checked: `anon` and `authenticated` have no table privileges; access is reserved for privileged database roles. Do not add broad client policies.
- The 18 authenticated-callable SECURITY DEFINER RPC warnings remain. They are intended app RPCs; live review confirmed empty search paths, no anon EXECUTE and caller-identity scoping. Do not blanket-revoke them or the app flows break.
- Staging now has the RLS auth-context optimization migration; Supabase Performance Advisor no longer reports the auth.uid init-plan finding. Six multiple-permissive-policy warnings remain on deliberately split admin/organizer/public access policies; avoid merging them without a policy equivalence review.
- Leaked Password Protection remains disabled. Supabase documents it as Pro-plan only; do not incur an upgrade without owner approval.
- WhatsApp is not live: no verified Meta sender/provider delivery. Keep it disclosed as not connected.

## Production cutover — blocked, separate from Monday testing

Vercel production and preview environments are now correctly separated:
- Production `VITE_SUPABASE_URL` and public anon key target only Production and point to the production project.
- Preview/Development `VITE_SUPABASE_URL` and anon key target only Preview/Development and point to staging.

Production Supabase project `iwupkcprejgzqwgazgzf` is healthy, but it is not a populated public backend:
- 0 Auth users, 0 hackathon rows and 0 enabled ingestion sources.
- 46 production migration entries versus 56 staging entries; production also uses two alternate migration versions for the security/read-state changes.
- Required discovery/refresh/expiry/enrichment Edge Functions are not deployed to Production; only three WhatsApp functions exist there.
- Production Auth URLs/SMTP, ingestion secrets/proxy and reviewed catalogue import have not been completed.

Do not run a blind `db push`, copy staging environment secrets into production, merge PR #20 or promote a staging build. Before public release, reconcile the migration/schema plan, seed a reviewed catalogue, deploy and configure the required functions/sources, set production Auth/SMTP/redirects, rerun security/data/RLS/E2E tests and build a fresh production deployment with production environment variables.

## Figma/UI note

The feature branch includes the previously adopted Figma-inspired patterns: the refined responsive hero, navigation and workflow sections, subtle layered/glass surfaces and motion, explainable match breakdown and real task-completion indicator. Demo percentages, mock events and local-only prototype interactions were deliberately not copied. The exact Figma Make file URL is not present in the current repository docs/PR context or Library search, so pixel-by-pixel comparison is still unverified. Keep the current Supabase-backed behavior; use the exact Figma link for a targeted visual pass when supplied.

## Date and release plan

The current calendar date is **Monday, 14 December 2026**. The planned sequence of Monday testing, Tuesday presentation and Wednesday public release therefore maps to:
- Monday 14 December: supervised staging user test and P0 fixes.
- Tuesday 15 December: presentation build and demo rehearsal.
- Wednesday 16 December: public release only if production gates above are cleared.

If the user-testing session is actually scheduled for tomorrow, Tuesday 15 December, that conflicts with the stated Tuesday presentation slot and needs rescheduling.


## Latest audit addendum — 14 December 2026, 22:15 IST

This addendum supersedes earlier branch/test counts in this document.

- Current branch head: `b5cd27820d1e9de37a85d376ff10369b4b160b1f`.
- Latest preview deployment: https://code-nexus-bj2fbrl6a-hackmind1.vercel.app (READY). Stable branch alias: https://code-nexus-git-feature-hosted-event-registrati-5880a1-hackmind1.vercel.app.
- Latest CODE NEXUS build #232 and Source integration CI #746 both passed. CI evidence: https://github.com/Omkar-Biranje/code-nexus/actions/runs/49344225984.
- CI on the latest head: application tests, audit, lint, TypeScript/build, browser desktop/mobile smoke, 51 Deno tests, 16 fresh-database pgTAP files / 321 assertions, and 25-user collaboration/isolation all passed.
- External registration tracking is now implemented as a **self-reported personal status**, not provider verification. The tracker explicitly explains that the user must complete the organiser form, return to Code Nexus, and mark it complete. My Registrations separates hosted registrations from external self-reports. The external tracker cannot be used to register for a hosted event or write another user's status.
- Staging migration `track_self_reported_external_registrations` is applied. Live verification: table exists with RLS enabled, exactly three owner-scoped policies, no anon SELECT, authenticated SELECT/INSERT/UPDATE, and zero rows after a rollback-only two-account isolation test.
- The first new pgTAP run exposed a fixture defect: its hosted-event test row lacked an organizer owner; the follow-up exposed that the external event fixture also needed the official event URL required by the public-read policy. Both test-fixture issues were corrected; latest fresh-database CI is green.
- Latest staging catalogue snapshot: 590 hackathons and 4 Auth users. Brabble.ai: 45 successful / 3 failed runs in 24h; Hackalendar: 47 successful / 1 failed. Both latest runs succeeded. Scheduled refresh, enrichment, expiry, reminder and WhatsApp-outbox jobs are active; recent refresh/enrichment function requests returned HTTP 200. Four source-run failures remain visible and should continue to be monitored.
- Staging Auth logs show successful existing-user token refresh and user-session requests from the preview. They do not prove external signup confirmation or password-reset email delivery; those still require two real inboxes.
- Production remains blocked: 0 Auth users, 0 hackathons, 48 migration entries versus 57 on staging, and only the three WhatsApp functions deployed. Production ingestion sources are not enabled and the discovery/refresh/expiry/enrichment functions are absent. Do not merge PR #20 or promote the preview.
- Production Vercel environment variables are separated from Preview/Development: production VITE Supabase variables point to Production; Preview/Development point to staging. No secrets are included in this document.
- Current security follow-ups: 18 intentional authenticated SECURITY DEFINER RPC warnings remain under caller-identity checks and hardened search paths; five internal RLS tables have no policies but are not granted to anon/authenticated. Leaked-password protection remains disabled. Do not weaken RLS or revoke the app RPCs wholesale.
