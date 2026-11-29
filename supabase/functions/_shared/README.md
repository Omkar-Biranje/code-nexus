# Edge ingestion modules

The Edge Function entry points use the shared pipeline in `src/lib/ingestionPipeline.ts`. This directory provides the service-role database dependencies, request authorization, and the SSRF-conscious source transport.

The source transport requires an exact configured host allowlist and a configured pinned-egress proxy. It validates public DNS answers, rejects redirects, enforces HTTPS/content types/timeouts/body limits, and retries transient fetch failures. It fails closed when the proxy URL or token is missing; the Edge Function never directly fetches a source URL.

The proxy is an external deployment prerequisite and is not implemented in this repository. It must authenticate `X-Egress-Proxy-Token`, enforce the supplied exact host allowlist, resolve and inspect every A/AAAA answer, connect only to an approved public address while preserving the original hostname for TLS SNI and certificate validation, reject redirects, enforce the supplied timeout and response-size limits, apply global per-host rate/concurrency limits across Edge isolates, and avoid logging credentials or API authorization headers. Do not configure sources until this contract is independently implemented and tested.

Edge Functions authenticate either an admin JWT through `public.is_admin(uid)` or the server-held `PHASE5B_CRON_SECRET`. Configure exact browser origins using `CORS_ALLOWED_ORIGINS`.

The Phase 5B migration provides an atomic per-source run claim with an expiring lease and a transactional per-record persistence RPC. Apply only after reconciling any existing `running` rows; the migration intentionally refuses to proceed while one exists.
