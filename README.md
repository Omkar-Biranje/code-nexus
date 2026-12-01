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
4. Run checks: `npm test`, `npm run lint`, `npm run build`

The browser must contain only the public anon key. Service-role credentials, source API keys, cron secrets and egress-proxy credentials belong in server-side Supabase Function secrets.

## Current deployment status

As of 2 December 2026, the staging Supabase project has Brabble.ai and Hackalendar enabled, with active hourly source refresh/ingestion, five-minute enrichment and daily expiry schedules. Four Edge Functions are active; `enrich-events` is deployed as version 19. A controlled staging refresh returned HTTP 200 and processed 407 source records (395 Brabble.ai and 12 Hackalendar): 357 existing records were updated, 50 were routed for review, and zero failed. That run created no new event rows, so new-event insertion still needs a separate test. Staging contains incomplete event details and many registration URLs still duplicate event pages. Production has not been modified, the frontend is not confirmed as publicly deployed, and draft PR #3 remains unmerged. See `docs/DEVELOPMENT_STATUS_2026-12-02.md` for the complete verified status.

## Project documentation

- `docs/PRODUCT_SPEC.md` — product requirements.
- `docs/ARCHITECTURE.md` — architecture and security.
- `docs/BUILD_PLAN.md` — phased implementation plan.
- `supabase/PHASE5B_DEPLOYMENT.md` — ingestion, source policy and safe deployment requirements.
- `CONTEXT.md` — current decisions and validation state.
- `docs/DEVELOPMENT_STATUS_2026-12-02.md` — verified staging, CI, test results and next tasks as of 2 December 2026.
