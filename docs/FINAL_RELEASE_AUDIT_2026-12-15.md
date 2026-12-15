# Code Nexus — Final Release Audit (15 December 2026)

## Release identity

- Repository: https://github.com/Omkar-Biranje/code-nexus
- Default branch: `main`
- Production URL: https://code-nexus-hackmind1.vercel.app
- Vercel deployment: `dpl_A8wjSUm3DT4TwuuVMTP83JoZmT2d` — `READY`, target `production`
- Deployment commit: `3e740df40fd23dcc96c15197bf9fb8a4fe82174e`
- Supabase project ref inspected: `cdxrypnhpbklqxzjncso`, region `ap-south-1`, display name `code-nexus-staging`, status `ACTIVE_HEALTHY`.

The Vercel production alias is deployed from `main`. The Supabase project used for the live application has a staging-labelled display name; treat this as a shared testing/live backend until the owner deliberately provisions and verifies environment separation. Do not assume it is a clean, isolated production database.

## What was verified in this audit

### GitHub and deployment

- GitHub repository exists, is public, and `main` points to the deployment commit above.
- The task-progress feature is included in `main`; PR #25 was merged.
- GitHub Actions push run #273 for the deployment commit completed successfully. Its build job passed the Apps Script syntax check, discovery normalization/safety tests and TypeScript/Vite production build.
- Vercel reports the deployment as `READY` and confirms the stable production alias is attached.
- Live HTTP fetches returned `200 OK` for `/`, `/explore`, `/teams`, `/login`, `/signup` and `/forgot-password`. Each returned the Vite SPA HTML shell with the application root and versioned JS/CSS references. This is an HTTP/route-shell check, not a full interactive browser test of each authenticated feature.

### Previously completed CI and automated test suites

The full release CI evidence recorded before this audit includes:

- Application tests: 124 passed across 13 files.
- Dependency audit: 0 vulnerabilities at the configured high-severity threshold.
- ESLint and TypeScript/Vite production build passed.
- Edge Function checks and tests: 51 passed, 0 failed.
- Fresh local Supabase migrations and pgTAP: 338 tests passed across 17 files.
- Isolated 25-user collaboration simulation passed: 25 teams created, 25 invitations accepted, 25 join requests approved, 25 tasks and 25 comments created; task assignment/status updates, notifications and cross-account isolation were exercised.
- Playwright Chromium smoke checks passed for public navigation, Explore search, signup validation, forgot-password/recovery views, protected-route redirects and mobile navigation/overflow.

These checks do not prove that real confirmation/reset emails reach recipient inboxes or that two human students completed the entire workflow. The 25-user simulation is automated, not 25 real accounts.

### Live Supabase data snapshot (read-only queries)

- Public tables: 29; RLS enabled on 29/29.
- Hackathon rows: 595 total across all origins and publication/verification states.
- External events published and verified: 178.
- External events published but pending verification: 21. Do not describe these 21 as verified.
- Teams: 1; active team memberships: 1; live project tasks: 0. The new My Teams progress bar currently has no live task rows to count and should show 0% until tasks are created.
- Ingestion sources: 2/2 enabled (Brabble.ai and Hackalendar).
- In the 24 hours preceding this audit query: Brabble.ai had 46 successful and 4 failed runs; Hackalendar had 50 successful runs. The latest run for each source succeeded. These are run counts, not a guarantee that every source listing was imported or fully enriched.

Active scheduled jobs observed in `cron.job`:

| Job | Schedule | State |
|---|---|---|
| Event-source refresh | Every 30 minutes | Active |
| Event enrichment | Every 5 minutes | Active |
| Event expiry | Daily at 02:30 UTC | Active |
| Hackathon deadline reminders | Hourly at minute 15 | Active |
| Hosted-event reminders | Every 30 minutes | Active |
| WhatsApp outbox dispatch | Every minute | Disabled intentionally |

### Supabase security/performance advisor

- Critical findings: 0.
- Warnings remain: leaked-password protection disabled; 18 authenticated-callable `SECURITY DEFINER` RPC findings; and 6 multiple-permissive-policy table/action findings.
- Informational findings include RLS-enabled internal tables with no client policies, 18 unindexed foreign keys and 8 unused indexes.
- Do not blanket-revoke application RPCs or loosen RLS to silence the advisor. Review each function's intended authorization and policy overlap individually.
- Leaked-password protection is not available on the current Supabase Free plan; enabling it requires a plan upgrade. No paid upgrade was made.

## Remaining human/owner acceptance checks

1. **Two real students:** use two separate accounts and browsers to create a team, request/approve membership, create/assign/update tasks, verify both members see the same progress, check comments/notifications, and exercise hosted-event registration. Do not use the production dataset for destructive QA.
2. **Email recipient delivery:** sender-side Sent-folder evidence confirms outbound sending/handoff only. Confirm signup and password-reset messages arrive in a real recipient Inbox or Spam folder and complete both flows.
3. **Google Search Console:** the property owner must open Security & Manual Actions → Security Issues for the verified production property. A public Safe Browsing lookup with no available data is not a clean Search Console report.
4. **WhatsApp:** not live. Meta business sender, webhook setup, approved template and real opted-in recipient delivery remain unconfigured/unverified. Dispatch cron remains disabled by design.
5. **Environment separation:** the deployed Vercel production alias is currently associated with a Supabase project whose display name is `code-nexus-staging`. Before broad public launch, establish and verify a dedicated production backend or formally approve this shared backend, including Auth redirect URLs, SMTP, backups and data ownership.

## Production smoke automation

This branch adds:

- `scripts/smoke-test-production.mjs`: checks 19 SPA routes, versioned JS/CSS assets, HTTPS/HSTS and that unauthenticated WhatsApp phone-link/dispatcher requests and invalid webhook verification are rejected.
- `.github/workflows/production-smoke.yml`: runs after a successful `CODE NEXUS build` on `main`, and supports manual dispatch.

The smoke script makes only HTTP GET requests to the website and deliberately rejected unauthenticated requests to backend endpoints; it does not create or modify application records. Its workflow must be observed passing after merge before claiming the new production smoke job is green.

## Release decision

The current `main` commit is deployed and the Vercel deployment is ready. Build, application, Edge Function, migration/pgTAP, collaboration simulation and prior browser-smoke suites have passed. This is a **deployed user-testing candidate**, not a claim that every live user workflow or third-party delivery channel has been fully accepted. Complete the human checks above before declaring the platform fully production-accepted.
