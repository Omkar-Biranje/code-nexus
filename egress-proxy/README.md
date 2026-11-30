# CODE NEXUS pinned-egress proxy

This service is the network boundary used by the Supabase Edge ingestion engine. It accepts only authenticated POST requests to `/fetch`, limits every request to HTTPS, and connects to a vetted DNS answer by IP while leaving the original hostname in the HTTPS URL so Go's TLS stack still validates the original host certificate.

## Security controls

- Requires a random `EGRESS_PROXY_TOKEN` of at least 32 characters.
- Requires server-side `EGRESS_ALLOWED_HOSTS` exact DNS names (comma-separated, no wildcards).
- Intersects the request's allowlist with the server allowlist; a caller cannot expand it.
- Rejects URL credentials, IP literals, non-HTTPS schemes, non-standard ports and secret-like query parameters.
- Resolves A/AAAA records itself and rejects the whole answer set if any address is not globally routable.
- Dials only one of those already-vetted IP addresses. The HTTP URL host remains unchanged for TLS SNI and certificate validation.
- Disables redirects, connection reuse, ambient HTTP proxies and compression.
- Only performs GET requests to sources; accepts JSON or XML media types only.
- Enforces authentication, bounded request size, bounded response size, request timeout, global per-process per-host spacing, and a concurrency cap.
- Never logs source URLs, source authorization headers or either proxy/source credentials.
- Does not expose a generic URL fetch, arbitrary methods, or response headers from the upstream.

The hosting environment must provide outbound HTTPS access. Keep this service private to Supabase Edge Functions where the hosting provider supports ingress restrictions; otherwise use a long random token and HTTPS.

## Local run

Requires Go 1.24+.

```powershell
$env:EGRESS_PROXY_TOKEN = "<generate-a-random-secret-at-least-32-characters>"
$env:EGRESS_ALLOWED_HOSTS = "hackalendar.com,brabble.ai"
$env:PORT = "8080"
go test ./...
go run .
```

Health check: `GET /healthz`.

Do not use a production Supabase secret as the local token. Generate a dedicated random value.

## Docker

```powershell
docker build -t code-nexus-egress:local .
docker run --rm -p 8080:8080 -e EGRESS_PROXY_TOKEN="<dedicated-random-secret>" -e EGRESS_ALLOWED_HOSTS="hackalendar.com,brabble.ai" code-nexus-egress:local
```

## Supabase Edge Function configuration

After the service is deployed behind HTTPS, set these server-side Supabase Function secrets:

- `PHASE5B_EGRESS_PROXY_URL=https://<your-proxy-host>/fetch`
- `PHASE5B_EGRESS_PROXY_TOKEN=<the-same-dedicated-random-secret>`

Do not put these values in Vite environment variables, browser code, SQL migrations, GitHub commits or chat. Keep each source host separately allowlisted in the `ingestion_sources.config.allowedHosts` field.

## Render staging deployment (free)

The repository root contains `render.yaml`. To create a staging proxy service:

1. Sign in to Render and choose **New → Blueprint**.
2. Connect `Omkar-Biranje/code-nexus` and select branch `automation/brabble-source-adapter`.
3. Review the Blueprint. It creates one public Docker Web Service named `code-nexus-egress-proxy`; it does not create or alter any Supabase resource.
4. Choose the Free plan and create the service. Render generates `EGRESS_PROXY_TOKEN`; the Blueprint sets `EGRESS_ALLOWED_HOSTS=hackalendar.com,brabble.ai`.
5. After deployment, copy the generated token inside Render's dashboard and set Supabase's server-side Function secret `PHASE5B_EGRESS_PROXY_TOKEN` to the same value. Set `PHASE5B_EGRESS_PROXY_URL` to `https://<render-service-host>/fetch`. Never send either value through chat or commit it.
6. Check `https://<render-service-host>/healthz` returns JSON status `ok`. Then use the staging Supabase project for one controlled ingestion run.

**Free-plan warning:** Render free web services can sleep after 15 minutes idle, take about a minute to wake, and may restart. They are suitable for manual staging verification only, not reliable production ingestion. Keep the Brabble and Hackalendar sources disabled outside the approved staging test. See [Render's free service limitations](https://render.com/docs/free) and [Blueprint reference](https://render.com/docs/blueprint-spec).

## Deployment gate

This repository contains the implementation and tests only. It is not deployed by a GitHub commit. Before enabling any source, deploy it to a staging-capable host, confirm HTTPS, verify `/healthz`, test public-DNS pinning and blocked-address behavior, then run one staging ingestion. Do not enable a source on production until staging and the production migration reconciliation are complete.

The host-level limiter is global only within this single process. Run one proxy instance unless the hosting provider supplies a shared/global rate limiter; multiple replicas each have separate in-memory spacing state.
