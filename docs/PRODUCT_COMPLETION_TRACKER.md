# Code Nexus — product completion tracker

Last updated: 14 December 2026 — after clean-database, hosted-registration and RLS performance CI verification.

## Release decision

- **Staging candidate:** automated checks pass on the current feature branch; ready for a supervised two-account walkthrough after the Auth URL/SMTP owner action.
- **Public Production:** **blocked**. Production environment variables are now separated, but the production Supabase project has no catalogue or Auth users, has a migration-history gap, and is missing the discovery/expiry/enrichment Edge Functions and source configuration.
- Current branch: `feature/hosted-event-registration-whatsapp`.
- Current head: `55352d2d2b94d3b64c7a880d96c1f0de5c74d641`.
- PR #20 remains open; PR #21 has been merged into the feature branch.

## Automated verification evidence

- Source integration CI #736 passed: https://github.com/Omkar-Biranje/code-nexus/actions/runs/49332427065
- CODE NEXUS build workflow #222 passed on the same head.
- Application: npm tests, dependency audit, ESLint, TypeScript and Vite build passed.
- Browser: Chromium Playwright desktop/mobile smoke passed for home/navigation, Compare empty state, Explore search, signup validation, password reset/recovery screens, protected-route redirect, mobile menu/filter, horizontal overflow and uncaught page errors.
- Edge/database: 51 Deno tests passed; all 15 pgTAP files / 310 assertions passed on a fresh Supabase install; 25 disposable virtual-user collaboration test passed.
- Proxy: pinned egress security tests, static analysis and Docker build passed.
- The browser suite does not send email or perform real authenticated student sign-in. Backend CI uses disposable local identities and transactions.

## Feature status

| Feature area | Implementation status | Verification status | Remaining acceptance |
|---|---|---|---|
| Home and navigation | Responsive hero, CTA, navigation and workflow presentation | Desktop/mobile Playwright and HTTP route checks pass | Live visual review and all navigation destinations |
| Explore | Supabase-backed listings, search and filters; no fake listing fallback | Search interaction and staging catalogue query pass | Real filter combinations, pagination, refresh, empty/error states |
| Event details | Organiser, official event, discovery and registration links are distinct fields | Link provenance audit; four verified destinations corrected in staging | Manually open representative links and report stale/expired targets |
| External registration | Sends students to the organiser/platform registration destination | Four verified Unstop listing destinations now have verified timestamps and manual provenance | Open outbound links from the actual event detail page |
| Saved events | Persisted user-scoped Supabase bookmarks | Existing tests/RLS implementation; not part of current Playwright path | Save, remove, refresh and check second-device persistence |
| Compare | Up to three real event comparisons; shortlist selection is browser-local | Route/empty-state smoke passes | Compare multiple real events and review fact accuracy |
| Student profiles | Skills, proficiency, interests, availability, roles, discoverability and notification settings | Auth bootstrap, profile and RLS tests in CI | Edit/save with two human accounts; check discoverability consent |
| Team Finder | Rules-based matching with explainable skill/interest/availability/role signals | Matching tests and collaboration CI pass | Real opted-in profile matching in browser |
| Skill gaps | Team requirements compared with member skills; unknown skills are not assumed | Skill-gap unit tests pass | Verify recalculation after member/profile changes |
| Teams | Create, invitations, join requests, leader approval/rejection and membership rules | 25-user CI, RLS isolation and workflow pgTAP pass | Two-person browser walkthrough |
| Project workspace | Persisted team projects, task board and comments | 25-user cross-member task/comment tests pass | Real-time updates between separate browsers |
| Task manager | Owners, priority, status, due date and comments | Database workflow, assignment and notification tests pass | Human check on usability and permissions |
| Notifications | Persisted notifications, targeted recipients, read state and realtime hooks | Notification pgTAP, 25-user isolation and hosted-event notification tests pass | Verify live notification UI/realtime and unread/read state |
| Project guides | Beginner project briefs and curated links | Build and public route smoke pass | Open/review links and ask students if guidance is useful |
| Organizer dashboard | Organizer applications, hosted events, roster, status actions and announcements | Role/ownership and organizer RPC tests pass | Owner/editor browser walkthrough |
| Hosted registration | First-party individual registration, capacity, waitlist, withdrawal/promotion, organizer actions | 27-case hosted registration pgTAP passes; duplicate and external-event rejection checked | Run clean staging QA fixture with two human student accounts |
| Admin operations | Source and verification controls with server-side admin checks | RLS/RPC permission checks and clean CI pass | Admin browser walkthrough plus non-admin denial checks |
| Authentication | Signup validation and recovery UI implemented | Playwright form/recovery routes pass; no real inbox delivery tested | Staging Site URL, redirect allowlist, SMTP and two real inbox acceptance |
| WhatsApp | Consent, phone-link, webhook and outbox foundation deployed | Unit/security tests pass; no provider delivery acceptance | Meta sender, approved template/webhook and real opt-in test; disclose not live |

## Current staging data and discovery

Supabase project: `code-nexus-staging`, ref `cdxrypnhpbklqxzjncso`, healthy.

Latest live snapshot after QA event and link corrections:
- 580 total hackathon rows.
- 192 published: 184 verified and 8 pending review.
- 335 archived; 53 drafts.
- One pending duplicate still has no verified registration destination; keep it pending.
- All published rows have an official event URL.
- The four verified event records with missing registration links were updated with official Unstop event listing destinations and manual provenance:
  - Road Safety Hackathon 2027
  - Ooty Hacks
  - DeFy'27 (official event URL now points to the organiser site; registration is separate)
  - HackSmart 2.0 Hackathon
- Do not invent any missing start/end date, prize, fee or eligibility facts.

Only two external discovery integrations are enabled in staging:
- Brabble.ai: 46 successful / 3 failed runs in the latest 24-hour window; latest run succeeded (400 discovered, 338 updated).
- Hackalendar: 48 successful / 1 failed; latest run succeeded (3 discovered, 3 updated).
The scheduler is 30-minute; four failures remain in the rolling 24-hour history. No direct Devpost, MLH, Hack2Skill, Unstop or Reskilll crawler is enabled.

## Staging QA fixtures

- Original `Code Nexus Preview QA Event` remains intact and already has one existing registered participant. Do not reuse/reset it.
- New clean fixture: `code-nexus-qa-clean-capacity-2026-dec`, hosted, published, verification pending, organizer verified, capacity 1, waitlist on, zero registrations.
- Event page: https://code-nexus-git-feature-hosted-event-registrati-5880a1-hackmind1.vercel.app/hackathons/code-nexus-qa-clean-capacity-2026-dec
- Registration page: https://code-nexus-git-feature-hosted-event-registrati-5880a1-hackmind1.vercel.app/hackathons/code-nexus-qa-clean-capacity-2026-dec/register

## Security/performance status

- RLS enabled on all 28 public application tables.
- Five internal RLS-without-policy tables have no anon/authenticated table privileges; privileged service/database roles only.
- 18 authenticated-callable SECURITY DEFINER RPC warnings remain because these functions are required by the app. The live audit confirmed empty search paths, anon EXECUTE denied and caller identity checks. Do not blanket-revoke them.
- RLS policy expressions now wrap caller identity in statement-scoped SELECTs. Advisor no longer reports auth.uid init-plan warnings.
- Six multiple-permissive-policy warnings remain for separated admin/organizer/public policies on hackathons and related tables; avoid policy consolidation without an equivalence review.
- Leaked Password Protection remains disabled because Supabase documents it as Pro-plan only. Do not upgrade without owner approval.

## Authentication and external tester gates

Before external sign-up:
1. Set the staging Site URL to the stable preview alias in Supabase Auth URL Configuration.
2. Add the stable preview and matching wildcard preview redirect patterns.
3. Configure custom SMTP in the staging Supabase dashboard; keep confirmation enabled.
4. Verify signup confirmation, login/logout and password reset/recovery using two distinct real inboxes.
Until those steps pass, external email sign-up/reset is not verified; continue tests with existing controlled staging accounts.

## Production release blockers

Production Supabase ref: `iwupkcprejgzqwgazgzf`.

Verified current state:
- Project healthy, but 0 Auth users, 0 hackathon rows and 0 enabled ingestion sources.
- 46 production migrations versus 56 in staging; version/name differences need reviewed reconciliation.
- Only three WhatsApp Edge Functions are deployed in production; ingest, refresh, expire and enrichment functions are absent.
- Production Auth/SMTP, source secrets/egress proxy, source activation and reviewed catalogue import are incomplete.
- Vercel variables are now correctly scoped: Production uses the production Supabase URL/key; Preview/Development use staging.
- A fresh production build is still required after backend provisioning. Do not promote the staging preview, run a blind `db push`, or merge PR #20 as a shortcut.

## UI and Figma reference

The current branch includes the refined light UI, atmospheric/glass surfaces, restrained motion, responsive navigation, explainable match breakdown and task-completion indicator based on persisted work. Demo-only percentages/events/actions were not copied. The exact Figma Make file URL is not in repository docs, PR context or the searchable Library; pixel-level match against that file is therefore not verified.

## Release sequence

The stated schedule is Monday 14 December user testing, Tuesday 15 December presentation and Wednesday 16 December public release. Public release on 16 December should proceed only if Production backend, Auth/email, catalogue, functions, security review, route checks and fresh production deployment are all green. Otherwise present the verified staging candidate and state the public launch remains gated.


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
