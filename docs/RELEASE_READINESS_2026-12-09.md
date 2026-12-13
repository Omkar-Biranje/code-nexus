# Code Nexus release readiness — 9 December 2026

> **Historical snapshot — superseded on 13 December 2026.** Do not use the preview URLs, staging counts, or remaining-work list below as current status. The latest status is maintained in [EXTERNAL_USER_TESTING_2026-12-13.md](./EXTERNAL_USER_TESTING_2026-12-13.md) and [PRODUCT_COMPLETION_TRACKER.md](./PRODUCT_COMPLETION_TRACKER.md).

## Live frontend smoke check

Production URL: https://code-nexus-hackmind1.vercel.app

The following URLs returned HTTP 200 from Vercel and served the SPA entry document:
- `/`
- `/explore`
- `/profile`
- `/teams`
- `/compare`
- `/skill-gap`

The production JavaScript bundle `/assets/index-CiAN5ddp.js` and stylesheet `/assets/index-BO9Ley4x.css` both returned HTTP 200. This is an HTTP/asset smoke test, not a browser-based interactive, authenticated, or multi-account end-to-end test.

## Staging discovery pipeline

Supabase staging project: `cdxrypnhpbklqxzjncso`

Latest observed Brabble.ai refresh (9 December, 05:00 UTC):
- 411 source records discovered
- 350 existing records updated
- 0 record failures
- 61 routed to review
- Run status: `succeeded`, source health: `healthy`

The immediately preceding 03:00 UTC run had 7 record failures. A subsequent 04:00 UTC run succeeded and created 7 records; the 05:00 UTC run also succeeded. The two historically problematic records (Code for Change and BeachHack Season 8) are now linked to hackathon rows and are no longer in an error state.

Current staging counts at inspection:
- 518 hackathon rows
- 545 discovered-event rows
- Brabble.ai: 453 imported, 80 review, 0 error

The earlier Brabble incident is considered recovered based on subsequent successful scheduled runs and current database state. Continue monitoring later scheduled runs rather than suppressing source failures.

## WhatsApp Cloud API

The database, webhook, link-code and outbox dispatcher foundations exist on staging. The dispatcher remains safely paused until the actual Meta WABA sender credentials, webhook settings and approved template are configured. No outbound message has been sent or verified.

This change adds a fail-closed configuration gate to phone linking. When required Meta settings are absent or malformed, the link-code endpoint returns HTTP 503 and lists only missing/invalid environment-variable names. It does not create a link code or expose secret values. This prevents students from being shown an unusable linking code.

Required user-owned Meta setup is documented in `docs/WHATSAPP_SETUP.md`. Required secrets must be entered directly in Supabase Edge Function Secrets; never commit them to GitHub or paste them into chat.

## Verification boundaries

- CI results must be checked on the PR that carries the WhatsApp gate and tests.
- The production frontend HTTP/asset checks do not establish successful JavaScript execution, sign-in, profile save, team collaboration, or mobile interaction.
- A real WhatsApp delivery test still requires a Meta-approved sender/template and a real recipient who explicitly opts in.
