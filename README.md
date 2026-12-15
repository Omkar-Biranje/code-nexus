# CODE NEXUS

**Discover. Connect. Build.**

A hackathon discovery and collaboration platform for students and builders. Supabase is the system of record; public event pages must display real records and must never be filled with invented sample hackathons.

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

Every imported record keeps its source and discovery link. Brabble listings also require visible attribution and a link to its listing page. Participants are sent to the outbound organiser/platform page; CODE NEXUS does not collect registrations on behalf of an external source.

Source registrations are environment-specific. Review documented access requirements and terms, keep credentials only as server-side secrets, and verify the complete ingestion path before enabling a source. The Supabase project currently connected to the deployed application has Brabble.ai and Hackalendar enabled. A source adapter existing in the repository does not, by itself, mean that every source listing was imported or verified.

Direct crawlers for Devpost, MLH, Hack2Skill, Unstop and Reskilll are not enabled. Do not bypass platform access controls or invent API integrations. Add sources only through documented, permitted APIs or feeds.

## Pinned egress proxy

A standalone Go proxy is included in `egress-proxy/`. It applies exact source-host allowlists, resolves and validates public DNS answers, pins outbound TCP connections to those IPs while preserving HTTPS hostname verification, blocks redirects, and enforces source response and timeout limits. Its security tests and Docker build run in GitHub Actions.

A Render Blueprint is included at the repository root as `render.yaml`. It provisions the proxy service on the Free plan; it does not create or modify Supabase resources. Follow `egress-proxy/README.md` before provisioning it and copying its generated token into Supabase Function secrets.

Render's free Web Services sleep after 15 minutes idle and can take about a minute to wake; this is not a production availability guarantee. [Render free service limitations](https://render.com/docs/free).

## Run the frontend

Requires Node.js 22 or later.

1. Install dependencies: `npm install`
2. Configure the public Supabase URL and anon key in your local environment.
3. Start development: `npm run dev`
4. Run checks: `npm test`, `npm run lint`, `npm run build`.
5. In VS Code, use **Terminal → Run Task → Code Nexus: Release checks** to run audit, lint, tests and production build in sequence.

The browser must contain only the public anon key. Service-role credentials, source API keys, cron secrets and egress-proxy credentials belong in server-side Supabase Function secrets.

## Current deployment status

Last audited: 15 December 2026.

- Public website: https://code-nexus-nu.vercel.app
- Legacy URL https://code-nexus-hackmind1.vercel.app permanently redirects to the canonical production hostname.
- Repository: https://github.com/Omkar-Biranje/code-nexus
- Default branch: `main`
- Application release commit (UX/accessibility/SEO fixes): `d875c3a1422eafa89d7225e9f481dcb8f1642eca`.
- Vercel target: `production`; the latest `main` build is automatically promoted after successful CI.
- The deployed Vercel alias is currently associated with Supabase project `cdxrypnhpbklqxzjncso`, whose dashboard display name is `code-nexus-staging`. Treat this as a shared live/testing backend until the owner deliberately provisions and verifies separate production resources; do not assume environment isolation.

The connected Supabase project is healthy in the ap-south-1 region. The latest read-only audit found 29 public tables with RLS enabled on all 29; 595 hackathon rows total, including 178 published+verified external events and 21 published events still pending verification. Brabble.ai and Hackalendar are enabled. The latest 24-hour ingestion audit recorded 46 successful and 4 failed Brabble runs, and 50 successful Hackalendar runs; the latest run for each source succeeded. These are run counts, not a guarantee that all source records are complete or verified.

The active schedules include source refresh every 30 minutes, enrichment every 5 minutes, daily event expiry, hourly hackathon deadline reminders and hosted-event reminders every 30 minutes. WhatsApp dispatch is intentionally disabled until the Meta sender, webhook and approved template are configured and verified.

The team task-progress feature is deployed. Teams → My teams displays each active member's team task completion progress and links to the task board. The current connected database has one team, one active membership and no live project tasks, so the progress bar will show 0% until tasks are created.

## Release acceptance boundaries

Latest application release commit: `d875c3a1422eafa89d7225e9f481dcb8f1642eca` (subsequent release-documentation and smoke-test updates do not change application code). Mobile Lighthouse: Performance 95, Accessibility 100, Best Practices 100, SEO 100 on the canonical production hostname.

The current deployment is a **deployed user-testing candidate**, not a claim that every live workflow is fully production-accepted.

- Automated application, Edge Function, migration/pgTAP, collaboration simulation and browser-smoke suites have passed; see `docs/FINAL_RELEASE_AUDIT_2026-12-15.md`.
- The latest direct HTTP smoke check confirmed the SPA shell returns HTTP 200 for the homepage, Explore, Teams, Login, Signup and Forgot Password. This does not replace a real interactive browser session.
- A real two-student browser walkthrough is still required.
- Recipient-side signup confirmation and password-reset delivery must be checked in real inboxes; a sender-side Sent copy alone does not prove delivery.
- Google Search Console's Security Issues report must be checked by the verified property owner.
- WhatsApp is not live. Do not promise WhatsApp notifications.
- Supabase advisor reports zero critical findings. The earlier SECURITY DEFINER and multiple-permissive-policy warnings were resolved by private-schema implementations and policy consolidation. Leaked-password protection remains unavailable on the current Free plan; informational index/internal-table findings remain. Do not disable working application RPCs or weaken RLS to clear warnings.

Before broad public launch, establish and verify a dedicated production backend or formally approve the shared backend, including Auth redirect URLs, SMTP, backups and data ownership. Do not run destructive QA against real user data.

See `docs/FINAL_RELEASE_AUDIT_2026-12-15.md` for current verified results and remaining acceptance checks, `docs/EXTERNAL_USER_TESTING_2026-12-13.md` for the human tester walkthrough, and `docs/WHATSAPP_SETUP.md` for the separate Meta integration.

## Project documentation

- `docs/PRODUCT_SPEC.md` — product requirements.
- `docs/ARCHITECTURE.md` — architecture and security.
- `docs/BUILD_PLAN.md` — phased implementation plan.
- `supabase/PHASE5B_DEPLOYMENT.md` — ingestion, source policy and safe deployment requirements.
- `CONTEXT.md` — current decisions and validation state.
- `docs/DEVELOPMENT_STATUS_2026-12-02.md` — historical implementation status and evidence.
- `docs/LAUNCH_PLAN_2026-12-08.md` — original release checklist.
- `.vscode/tasks.json` — VS Code tasks for running tests, lint, audit, build and the dev server.
