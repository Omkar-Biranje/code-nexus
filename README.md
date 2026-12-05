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

As of 6 December 2026, staging has Brabble.ai and Hackalendar enabled, with active hourly source refresh, five-minute enrichment and daily expiry schedules. Discovery Edge Functions are active (`ingest-events` v17, `refresh-events` v16, `enrich-events` v19 and `expire-events` v5). The collaboration branch implements Supabase-backed student profiles and skills, explainable opt-in teammate matching, skill-gap analysis, team formation/invitations, shared tasks/comments, persisted Realtime notifications, Save/Dashboard/Compare and beginner project guides. Auth signup now automatically creates a student profile and notification preferences. WhatsApp phone-link, webhook and dispatch foundations are deployed; its cron reads the secret from Vault, but outbound messaging is paused pending Meta credentials, a registered sender, an approved template and a real opted-in recipient.

**Event trust is not yet complete:** the latest staging audit counted 473 total records, 378 published, 371 published/current by the visibility query, no published event records marked verified, and only three registration links with a verification timestamp. Published listings must not be described as verified; use Explore's separate event-verification and registration-link-verification filters.

The collaboration preview is https://code-nexus-collaboration-preview.onrender.com. Render has applied the SPA rewrite `/* → /index.html` to the existing static site. Latest app-code commit `da8f6c8` passed all CI checks; deploy the latest branch head before treating it as the final demo build. The discovery preview remains https://code-nexus-staging-preview.onrender.com on `automation/brabble-source-adapter`. Production Supabase and the production frontend have not been deployed. Two-account browser E2E, Supabase Auth redirect allowlisting, direct-route browser refresh, legacy migration-history reconciliation and production rollback checks are still release gates. WhatsApp has not sent an outbound message. See `docs/PRODUCT_COMPLETION_TRACKER.md` and `docs/LAUNCH_PLAN_2026-12-08.md` for evidence and remaining blockers.
## Project documentation

- `docs/PRODUCT_SPEC.md` — product requirements.
- `docs/ARCHITECTURE.md` — architecture and security.
- `docs/BUILD_PLAN.md` — phased implementation plan.
- `supabase/PHASE5B_DEPLOYMENT.md` — ingestion, source policy and safe deployment requirements.
- `CONTEXT.md` — current decisions and validation state.
- `docs/DEVELOPMENT_STATUS_2026-12-02.md` — current technical status and verified staging evidence (updated 5 December 2026).
- `docs/LAUNCH_PLAN_2026-12-08.md` — strict MVP scope and daily release checklist for Tuesday, 8 December 2026.
- `.vscode/tasks.json` — VS Code tasks for running tests, lint, audit, build and the dev server.
