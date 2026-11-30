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

Sources are disabled by default. Before any source is enabled, its documented access requirements and terms must be reviewed, its API credentials stored only as server-side secrets, and its end-to-end ingestion verified in staging. The ingestion engine also requires the separately deployed, tested pinned-egress proxy. A source adapter existing in the repository does not mean that source is live.

Direct crawlers for Devpost, MLH, Hack2Skill, Unstop and Reskilll are not enabled. Do not bypass platform access controls or invent API integrations. Add additional sources only through documented, permitted APIs or feeds.

## Pinned egress proxy (staging)

A standalone Go proxy is included in `egress-proxy/`. It applies exact source-host allowlists, resolves and validates public DNS answers, pins outbound TCP connections to those IPs while preserving HTTPS hostname verification, blocks redirects, and enforces source response and timeout limits. Its security tests and Docker build run in GitHub Actions.

A Render Blueprint is included at the repository root as `render.yaml`. It provisions only the proxy service on the Free plan; it does not create or modify Supabase resources. Follow `egress-proxy/README.md` to create it and copy the generated token into the staging Supabase Function secrets.

Render's free Web Services sleep after 15 minutes idle and can take about a minute to wake. Use this Blueprint only for manual staging verification, not for production availability or scheduled ingestion. Keep all sources disabled until the staging end-to-end test succeeds. [Render free service limitations](https://render.com/docs/free).

## Run the frontend

Requires Node.js 22 or later.

1. Install dependencies: `npm install`
2. Configure the public Supabase URL and anon key in your local environment.
3. Start development: `npm run dev`
4. Run checks: `npm test`, `npm run lint`, `npm run build`

The browser must contain only the public anon key. Service-role credentials, source API keys, cron secrets and egress-proxy credentials belong in server-side Supabase Function secrets.

## Current deployment status

The repository contains the ingestion migrations, Edge Functions and source adapters. The Brabble source migration registers the source as disabled; no Brabble API key is committed or stored in the database. The production Supabase project has not been modified by this feature branch. No statement that ingestion is live should be made until staging and production deployments have been independently verified.

## Project documentation

- `docs/PRODUCT_SPEC.md` — product requirements.
- `docs/ARCHITECTURE.md` — architecture and security.
- `docs/BUILD_PLAN.md` — phased implementation plan.
- `supabase/PHASE5B_DEPLOYMENT.md` — ingestion, source policy and safe deployment requirements.
- `CONTEXT.md` — current decisions and validation state.
