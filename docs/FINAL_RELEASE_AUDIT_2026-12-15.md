# Code Nexus — Final Release Audit (15 December 2026)

## Release identity

- Repository: `Omkar-Biranje/code-nexus`
- Production URL: https://code-nexus-hackmind1.vercel.app
- Stable Vercel production deployment at audit start: `dpl_A8wjSUm3DT4TwuuVMTP83JoZmT2d`
- Main commit at audit start: `3e740df40fd23dcc96c15197bf9fb8a4fe82174e`
- Supabase project ref: `cdxrypnhpbklqxzjncso` (Mumbai region; project display name remains `code-nexus-staging` although the live frontend uses it).

This audit records checks completed against the release before the production-smoke workflow added by this audit.

## Automated checks passed

- Application CI: 13 test files, 124 tests passed.
- Dependency audit: 0 vulnerabilities at the configured high-severity threshold.
- ESLint and TypeScript production build passed.
- Edge Function import/type checks passed.
- Edge Function unit tests: 51 passed, 0 failed.
- Fresh local Supabase migrations and pgTAP: 17 files, 338 tests passed.
- Disposable collaboration/isolation simulation: 25 virtual users; 25 teams created, 25 invitations accepted, 25 join requests approved, 25 tasks created and 25 comments created. The scenarios included task assignment/status changes, notification behavior, and cross-account read/write isolation.
- Browser UI smoke: home page, Compare empty state, Explore navigation/search, signup validation, forgot-password transition, password visibility, confirmation/recovery views, protected-route redirect, and mobile navigation/overflow passed.
- Vercel production build for the release commit: READY; stable `code-nexus-hackmind1.vercel.app` alias attached.
- Supabase critical security advisor findings: 0.

The browser UI smoke tests do not send real confirmation/reset emails and do not sign in to real Supabase accounts. The 25-user test is an automated isolated simulation, not a pair of human students.

## Live backend snapshot

- Public application tables: 29; RLS enabled on 29/29.
- Hackathon records: 178 external events are both published and verified. A further 21 external records are published but pending verification; they must not be treated as verified public catalogue entries.
- Production team data at audit time: 1 team, 1 active membership and 0 live project tasks. The My Teams task progress bar therefore has no live production task rows to count yet; it will show 0% until the team creates tasks.
- Approved discovery sources: Brabble.ai and Hackalendar, both enabled.
- Last 24 hours: Brabble.ai 47 successful / 3 failed runs; Hackalendar 49 successful / 1 failed run. The most recent run for each source succeeded.
- Schedules active: external-event refresh every 30 minutes, enrichment every 5 minutes, daily event expiry, and hosted-event reminders every 30 minutes.
- WhatsApp outbox dispatch cron is intentionally disabled until Meta sender credentials, webhook configuration and approved template setup are completed. This prevents attempted sends without a working provider configuration.
- No runtime error/fatal records were returned for the latest 30-minute Vercel log window. Hobby-plan retention does not provide a longer historical runtime-log audit.

## Remaining owner / human verification

1. Complete a real two-student browser walkthrough using separate accounts: create/join a team, approve a join request, create/assign/update a task, check notifications, and register for a hosted event.
2. Verify confirmation and password-reset messages in a recipient mailbox. Sender-side Sent-folder evidence alone does not prove recipient delivery.
3. In Google Search Console, open Security & Manual Actions → Security Issues for the production property and verify the owner-visible status. The public transparency lookup previously returned no available status data; that is not equivalent to a clean report.
4. Leaked-password protection is disabled. The Supabase organisation is on the Free plan, which does not include this feature; this is a plan limitation, not a failed release build.
5. Review the Supabase advisor warnings: authenticated-callable SECURITY DEFINER RPCs (application RPCs), multiple permissive RLS policies on six table/action combinations, and leaked-password protection. Do not blanket-revoke application RPCs or relax RLS as a shortcut.
6. The older open PRs #10 and #19 are based on diverged branches. Their older code should not be merged wholesale over the newer `main`; functionality has since evolved. The production route/asset/backend-guard smoke test from that older work is being carried forward separately in the current audit.

## Production smoke automation added by this audit

`scripts/smoke-test-production.mjs` is designed to check the stable production site after the main build:
- 19 SPA routes, including auth-gated and dynamic route shells.
- Versioned JavaScript/CSS assets and their content types.
- HTTPS and HSTS.
- Unauthenticated WhatsApp phone-link and dispatcher requests are rejected.
- Invalid WhatsApp webhook verification tokens are rejected.

The GitHub Actions workflow runs after a successful `CODE NEXUS build` on `main` and also supports manual dispatch. It performs only read requests and deliberately rejected unauthenticated calls; it does not create or modify production data.

## Release decision

The committed application build, automated unit/integration/database tests, and CI desktop/mobile smoke checks passed. Human two-person workflows, recipient-side email confirmation, and the Search Console owner report remain outside what the automated environment can truthfully verify. These are explicitly retained as owner acceptance items rather than reported as completed.
