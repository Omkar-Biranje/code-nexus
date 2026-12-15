# CODE NEXUS

**Discover. Connect. Build.**

A real hackathon discovery and collaboration platform for students and builders. Supabase is the system of record; public event pages must display real records and must never be filled with invented sample hackathons.

## Product architecture

- Frontend: React, TypeScript, Vite, Tailwind CSS and React Router.
- System of record: Supabase PostgreSQL, Auth, Storage and Edge Functions.
- Public discovery: Explore, search, filters and event details query published, non-expired records from Supabase.
- External discovery: server-side source adapters, validation, deduplication, provenance and scheduled ingestion.
- Source control and CI: GitHub.

## No demo-event fallback

The public Explore page and home-page event section read from Supabase. They must show a genuine empty state, configuration message or recoverable error when the database is empty or unavailable. Do not add hard-coded demo events, mock listings, fabricated statistics or manual event entry as a substitute for automated discovery.

## Automated event discovery

The Supabase ingestion pipeline contains source adapters for:

- Hackalendar's documented public JSON API.
- Brabble.ai's documented hackathon listings API.

Every imported record keeps its source and discovery link. Brabble listings also require visible attribution and a link to its listing page. The participant is sent to the outbound organiser/platform page; CODE NEXUS does not collect registrations on behalf of an external source.

Source registrations are disabled by default in migrations. Enabling a source is environment-specific: its documented access requirements and terms must be reviewed, credentials stored only as server-side secrets, and the complete ingestion path verified in staging. As of 2 December 2026, Brabble.ai and Hackalendar are enabled in the staging project only. Production has not been changed. A source adapter existing in the repository does not, by itself, mean that the source is live.

Direct crawlers for Devpost, MLH, Hack2Skill, Unstop and Reskilll are not enabled. Do not bypass platform access controls or invent API integrations. Add additional sources only through documented, permitted APIs or feeds.

## Pinned egress proxy (staging)

A standalone Go proxy is included in `egress-proxy/`. It applies exact source-host allowlists, resolves and validates public DNS answers, pins outbound TCP connections to those IPs while preserving HTTPS hostname verification, blocks redirects, and enforces source response and timeout limits. Its security tests and Docker build run in GitHub Actions.

A Render Blueprint is included at the repository root as `render.yaml`. It provisions only the proxy service on the Free plan; it does not create or modify Supabase resources. Follow `egress-proxy/README.md` to create it and copy the generated token into the staging Supabase Function secrets.

Render's free Web Services sleep after 15 minutes idle and can take about a minute to wake; this is not a production availability guarantee. The staging discovery path has been exercised with a controlled refresh, but coverage, new-event creation and direct registration-link quality still require validation. [Render free service limitations](https://render.com/docs/free).

## Run the frontend

Requires Node.js 22 or later.

1. Install dependencies: `npm install`
2. Configure the public Supabase URL and anon key in your local environment.
3. Start development: `npm run dev`
4. Run checks: `npm test`, `npm run lint`, `npm run build`.
5. In VS Code, use **Terminal → Run Task → Code Nexus: Release checks** to run audit, lint, tests and production build in sequence.

The browser must contain only the public anon key. Service-role credentials, source API keys, cron secrets and egress-proxy credentials belong in server-side Supabase Function secrets.

## Current deployment status

Last audited: 13 December 2026.

The current user-testing candidate is the Vercel preview on branch `feature/hosted-event-registration-whatsapp`:

- Shareable preview: https://code-nexus-git-feature-hosted-event-registrati-5880a1-hackmind1.vercel.app
- Preview SSO, password protection and trusted-IP restrictions are disabled for this project.
- The preview uses the **staging** Supabase project `cdxrypnhpbklqxzjncso`. Production is not the test environment.
- The latest branch includes hosted-event registration, organizer management, waitlists, in-app announcements/reminders and a fix that uses the active deployment origin when generating hosted-event links.

The staging application currently has 28 public tables with RLS enabled, active Brabble.ai and Hackalendar discovery schedules, student/team/task collaboration, and a staging-only organizer/event fixture for registration testing. A two-account rollback-only database test has verified team joining, leader approval, task assignment/status updates, comments and notifications. A separate rollback-only test has verified hosted-event registration, capacity, waitlist promotion, organizer status changes and announcements.

The Vercel route smoke check returned HTTP 200 for the main public and authenticated SPA routes, including the QA event and registration routes. HTTP route checks do not replace interactive browser tests. Before inviting external people, configure the Supabase Auth Site URL and redirect allowlist **and custom SMTP**. Supabase's built-in sender only delivers to the Supabase organization's team email addresses. Then test signup, email confirmation, password reset, browser interaction and mobile layouts with real tester inboxes.

Staging migration history has been reconciled to the repository migration sequence. The latest full source CI (run #662 on the code/migration commit immediately before the documentation-only readiness updates) passed application tests, dependency audit, lint, production build, Edge Function checks, fresh-database migrations/pgTAP, the 25-user collaboration isolation test and pinned-egress proxy security.

WhatsApp is **not connected to Meta yet**; no WhatsApp delivery has been verified. The initial external user-testing round can proceed without WhatsApp, provided this is disclosed. Production Supabase still has no user or hackathon catalogue data and is intentionally not connected as the testing backend.

See `docs/EXTERNAL_USER_TESTING_2026-12-13.md` for the current tester setup and walkthrough, and `docs/WHATSAPP_SETUP.md` for the separate Meta integration.
 
## Project documentation

- `docs/PRODUCT_SPEC.md` — product requirements.
- `docs/ARCHITECTURE.md` — architecture and security.
- `docs/BUILD_PLAN.md` — phased implementation plan.
- `supabase/PHASE5B_DEPLOYMENT.md` — ingestion, source policy and safe deployment requirements.
- `CONTEXT.md` — current decisions and validation state.
- `docs/DEVELOPMENT_STATUS_2026-12-02.md` — current technical status and verified staging evidence (updated 5 December 2026).
- `docs/LAUNCH_PLAN_2026-12-08.md` — strict MVP scope and daily release checklist for Tuesday, 8 December 2026.
- `.vscode/tasks.json` — VS Code tasks for running tests, lint, audit, build and the dev server.
