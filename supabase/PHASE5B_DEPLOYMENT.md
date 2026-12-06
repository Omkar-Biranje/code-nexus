# CODE NEXUS Phase 5B - Ingestion Deployment Guide

## Current status

The repository now contains Edge Function entry points and a server-side engine connected to the shared normalization, validation, confidence, deduplication, and review pipeline. **No source is configured or enabled here, no live source was verified, and no function or migration was deployed or tested against a Supabase project.** No integration with Devpost, MLH, or another platform is claimed.

## Edge Functions

- `supabase/functions/ingest-events/index.ts` runs one enabled source. Manual calls require an authenticated admin; scheduled calls require the server-side `PHASE5B_CRON_SECRET`.
- `supabase/functions/refresh-events/index.ts` runs verified, enabled sources sequentially, with a bounded source count.
- `supabase/functions/expire-events/index.ts` calls the service-role-only expiration RPC after admin or cron authentication.
- `supabase/functions/_shared/engine.ts` adapts Supabase persistence to `src/lib/ingestionPipeline.ts`.
- `supabase/functions/_shared/secureFetch.ts` enforces HTTPS, exact host allowlists, public DNS checks, no redirects, timeouts, response limits, content types, retry bounds, and per-host spacing. Production source requests require the pinned egress proxy; direct source fetches are not used by the Edge engine.
- `supabase/functions/_shared/http.ts` enforces admin/cron authentication and configurable CORS.

The Supabase gateway JWT check is disabled for these endpoints in `supabase/config.toml` because each function performs its own admin-JWT or cron-secret validation. Keep that application-level check in place.

## Pinned egress proxy implementation and staging host

The standalone Go proxy is implemented under `egress-proxy/`, and the root `render.yaml` offers an optional Render staging Blueprint. It creates only the proxy Web Service, not a Supabase project. The Blueprint uses an automatically generated `EGRESS_PROXY_TOKEN` and exact host allowlist `hackalendar.com,brabble.ai`.

For a manual staging test, follow `egress-proxy/README.md`, deploy the Blueprint from the feature branch, then set `PHASE5B_EGRESS_PROXY_URL` and `PHASE5B_EGRESS_PROXY_TOKEN` in the **staging** Supabase Function secrets. The URL must end in `/fetch`. Keep the generated token only in Render and Supabase dashboards.

Render's free web services sleep after 15 minutes without traffic and take about a minute to wake. They can restart at any time and are not suitable for production availability or predictable scheduled ingestion. Use the free Blueprint only for a manual staging validation; do not activate the source in production using this host. Official limits: https://render.com/docs/free.

## Source configuration

No example source is inserted by this project. Configure sources only after reviewing the source's terms and access permissions. Source rows must remain disabled until checked. The Phase 5B migration changes the future `is_enabled` default to `false`; ingestion also skips enabled rows unless configuration has explicit `accessVerified`, `termsReviewed`, and a nonempty exact `allowedHosts` list.

Supported explicit configurations:

- RSS/Atom: `source_type = "rss"`, `config.adapterType = "rss"` or `"atom"`, plus an HTTPS `feedUrl` or `base_url`.
- Documented JSON API: `source_type = "official_api"`, `config.adapterType = "official_json_api"`, HTTPS `documentationUrl`, and optional `apiUrl`, `recordsPath`.
- Both require an exact `config.allowedHosts` list of hostnames. Do not use wildcard hosts.
- `config.trustedOfficial` defaults to false. Only set it after independently verifying the source. It is not inferred from the source name or response.

### Brabble.ai curated index

The Phase 7 migration registers Brabble.ai as a `curated_api` source named `Brabble.ai`. It is **disabled by default** and does not insert any event records. The adapter:

- pages through the documented `GET https://brabble.ai/api/listings?hub=hackathons` endpoint using its `total`, `limit` and `offset` fields;
- uses the source-specific Supabase Function secret `SOURCE_API_KEY_<SOURCE_UUID_WITH_UNDERSCORES>`; obtain the key from the Brabble dashboard and never place it in SQL, source control or browser code;
- preserves the Brabble share page as `discovery_source_url` and the API's outbound organiser/platform URL as the event/registration destination;
- carries the source name and listing link into the event's existing Source and verification section, providing Brabble attribution;
- interprets `deadline` only when `kind` is known: `competition` maps it to registration deadline, while `contest` maps it to event start. Other kinds leave both fields unknown;
- keeps missing city, fee, prize, team-size and eligibility facts unset instead of filling them with guesses; and
- marks snapshots older than 24 hours as degraded using Brabble's `refreshedAt` field.

Brabble's published documentation requires an API key, states a limit of 1,000 requests per day, describes an hourly snapshot, asks consumers to cache responses, keep Brabble attribution/link visible, and send participants to the organiser rather than collecting registrations through the index. Do not republish its entire index as if CODE NEXUS independently assembled it. A Brabble index entry is not organiser verification. The event's `verification_status` remains pending until the normal verification process approves it.

The database migration records the documented access and attribution policy but leaves `is_enabled = false`. After the migration is applied to staging, retrieve the Brabble source UUID from `public.ingestion_sources`, set the matching Function secret, deploy the Edge Function, then enable the source only for the staging end-to-end run. See the Brabble developer documentation at https://brabble.ai/developers and API field reference at https://brabble.ai/docs.

- `config.lastSuccessfulSyncAt` is set by the engine only after a fully successful run.
- Do not put credentials in the source URL or database config. Optional API credentials use an Edge secret named `SOURCE_API_KEY_<SOURCE_UUID_WITH_UNDERSCORES>`.

The migration must be applied to the intended project before deploying these functions because the code uses Phase 5A/5B tables, constraints, RLS, views, and `expire_stale_hackathons()`. The Phase 5B views require PostgreSQL 15 or newer; the migration fails closed on older servers. This repository does not verify the live project version.

The Phase 5B migration adds a unique running-run-per-source guard, an atomic lease claim/heartbeat, and a service-role-only record persistence RPC that commits the hackathon, discovery, history, and verification writes in one transaction. Before applying it, reconcile every existing `ingestion_runs` row with `status = 'running'`; the migration stops rather than invalidating a potentially active run.

The Phase 5B migration also corrects the Phase 5A hackathon update trigger to write the existing `last_updated_at` column (the Phase 5A generic trigger targets an `updated_at` column that hackathons do not have). The admin review view includes pending/unverified hackathons (including trusted auto-published records awaiting verification) and review-routed discoveries; its invoker security and the underlying Phase 5A RLS policies remain in force.

## Server-side secrets and CORS

Set through Supabase Function secrets / Vault, never `VITE_*` or source code:

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `PHASE5B_CRON_SECRET`
- `PHASE5B_EGRESS_PROXY_URL`
- `PHASE5B_EGRESS_PROXY_TOKEN`
- Optional `SOURCE_API_KEY_<SOURCE_UUID_WITH_UNDERSCORES>`
- `CORS_ALLOWED_ORIGINS`: comma-separated exact origins; leave unset when browser access is not needed.

For Cron, store the same `PHASE5B_CRON_SECRET` value in Vault under `phase5b_cron_secret`; `cron_phase5b.sql` reads the value at execution time and contains no secret. `refresh-events` processes sources one at a time; the SQL expiration job calls the database RPC directly.

The reference proxy implementation lives in `egress-proxy/` (Go, standard library only). It enforces exact server-side and request-side host allowlists, rejects any private/reserved A or AAAA answer, pins the TCP connection to one of the vetted IPs while retaining the original HTTPS hostname for TLS SNI/certificate verification, rejects redirects, enforces timeout/response-size/content-type limits, applies per-host spacing and a concurrency cap, and avoids logging source URLs or credentials. The Edge client forwards only the source URL and bounded request metadata through this proxy. CI runs race-enabled security tests (including a local TLS hostname/pinning test), `go vet`, a static binary build and a Docker image build. This confirms the repository implementation and container build; it does **not** mean a proxy host is deployed or reachable. Ingestion remains fail-closed until the container is deployed behind HTTPS and the staging Edge Function successfully calls it. The limiter is process-local; run a single instance unless a shared rate limiter is added.

## Safe deployment prerequisites

1. Review and apply the Phase 5A and Phase 5B migrations in a staging project only after verifying the project/version and schema baseline. Do not rely on the local migration files as evidence of live schema state.
2. Deploy functions and set secrets through the Supabase server-side secret mechanism.
3. Configure CORS only for exact trusted front-end origins.
4. Configure one source only after checking documented access, terms, rate limits, HTTPS endpoint, host allowlist, and secret handling.
5. Manually run that source, inspect `ingestion_runs`, `discovered_events`, `event_source_history`, `event_verification_logs`, and review routing, then confirm RLS behavior with anon, authenticated non-admin, admin, and service-role identities.
6. Enable Cron only after the manual end-to-end staging run succeeds and Vault/`pg_net`/`pg_cron` are confirmed.
7. Do not consider automation live until the deployed function and database behavior have been verified end to end.

## Known limitations

- No live Supabase project was queried; no migration or function was applied.
- Deno and the Supabase CLI were unavailable in the local environment, so Edge Runtime type-checking/deployment checks were not run.
- DNS answers are checked both in the Edge runtime and in the Go proxy. The proxy code pins the actual connection to the vetted IP while preserving TLS hostname verification, and its local TLS tests pass in CI. However, no proxy host is deployed or configured yet, so connection-level behavior in the chosen hosting network remains unverified until a staging deployment and end-to-end request succeed.
- Per-host throttling is in-memory and per function isolate. It cannot enforce a global rate limit across concurrent isolates or manual runs.
- Cross-isolate source locking now uses a database unique index, atomic claim RPC, lease heartbeat, and transactional per-record persistence in the Phase 5B migration. These database behaviors remain unverified until the migration is applied and tested against a staging Supabase project.
- Each Edge Function has its own `deno.json` with the XML parser import map; the Supabase JS npm dependency is exact-pinned. `deno check` passes for all three entry points on Deno 2.9.6. This is a local type/import-graph check, not a deployed Supabase Edge Runtime test; no Deno lockfile was generated.
- `lastSuccessfulSyncAt` is stored in the source `config` JSON because the current schema has no dedicated column.
- Failed or expired leases are marked failed when the database remains available; a database outage can still prevent status reconciliation. Cron invocation and authorization also remain unverified against a live Supabase project.
