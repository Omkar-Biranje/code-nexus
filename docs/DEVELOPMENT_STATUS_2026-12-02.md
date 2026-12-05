# CODE NEXUS — Development status

**Last updated:** 5 December 2026  
**Active branch:** `automation/brabble-source-adapter`  
**Draft pull request:** [#3 — Add Brabble discovery and pinned-egress proxy](https://github.com/Omkar-Biranje/code-nexus/pull/3)  
**Latest branch commit at this update:** `1866478f4db955633d13027b1d24e47db08797f4`

This document records verified repository, local-test and Supabase staging state. It supersedes older deployment notes in `CONTEXT.md` and `docs/PRESENTATION_MILESTONE.md` where those notes say that hosted discovery has not yet been deployed.

## 1. Product and frontend work

- React + TypeScript + Vite frontend with Supabase as the event system of record.
- Public Explore directory displays real Supabase records; no fabricated demo-event fallback.
- Search, filters, event cards and individual hackathon detail pages are implemented.
- Event URL roles are separated: organiser website, official event page, registration destination and discovery source.
- Card/detail UI avoids showing the same URL twice and labels unverified registration destinations honestly.
- A registration extraction fix allows an evidenced, distinct registration destination extracted from a matching event page to replace a duplicated event-page URL. Existing independent registration destinations are not overwritten.
- The latest frontend feature adds a field-by-field “Check these details before applying” checklist for missing organizer, full event description, eligibility, team size, prizes, dates, official event page, registration destination, registration verification and event mode/location.
- The checklist is implemented in `src/lib/hackathonCompleteness.ts`, covered by `src/lib/__tests__/hackathonCompleteness.test.ts`, and displayed by `src/pages/HackathonDetailsPage.tsx`.

## 2. Automated discovery implementation

Two configured sources are active in the staging environment:

- **Brabble.ai** documented hackathon listings API.
- **Hackalendar** documented public JSON API.

The repository includes source adapters, bounded pagination, canonical URL handling, validation, normalization, deduplication, source attribution, conservative field mapping and ingestion run tracking.

The scheduled `refresh-events` function calls the ingestion engine for each enabled source. A separate new ingestion cron is not required for the current design.

The staging schedule inspected on 2 December 2026 is:

| Job | Schedule | State |
|---|---|---|
| Source refresh and ingestion | Hourly | Active |
| Event enrichment | Every 5 minutes | Active |
| Event expiry | Daily | Active |

Four Supabase Edge Functions are active in staging: `ingest-events`, `refresh-events`, `enrich-events` and `expire-events`. The updated `enrich-events` function is deployed as **version 19**. Production Supabase has not been changed by this feature work.

## 3. Controlled staging refresh — 2 December 2026

A controlled authenticated request to the staging `refresh-events` function returned HTTP 200 (request ID 73).

| Result | Brabble.ai | Hackalendar | Total |
|---|---:|---:|---:|
| Records discovered in the source response | 395 | 12 | 407 |
| Existing records updated | 345 | 12 | 357 |
| Failed records | 0 | 0 | 0 |

The remaining 50 Brabble records were routed to review. No new hackathon row was created in this particular refresh, because the returned source records were already represented in the database. **The genuinely new-event creation path still needs a separate test with a newly appearing source record or a safe controlled fixture.**

The last inspected published external-event inventory contained 362 records: 350 attributed to Brabble.ai and 12 to Hackalendar. A separate check also found 53 Brabble draft records. Treat these as the last inspected inventory counts, not as guaranteed live counts.

## 4. Data quality still incomplete

The pipeline is operational for the two configured sources, but discovery quality is not complete:

- In the last Brabble description audit, 242 of 350 published Brabble records had metadata-summary descriptions; 108 had fuller extracted event-page text.
- Many source pages do not expose enough details, block fetching, or return content that cannot confidently be matched to the event.
- Registration URL fields often repeat the event-page URL. Only two registration destinations were independently verified in the last link audit.
- The new extraction fix has been deployed, but its improvement on subsequent enrichment runs still needs measurement.
- Imported source records remain subject to verification/review rules. Successful ingestion is not the same as organizer verification.

Unknown event facts must remain unknown. Do not infer prizes, eligibility, deadlines, locations or registration destinations.

## 5. Local checks and CI

On the latest pulled feature commit, the owner ran:

- Vitest: **76/76 passed**.
- Google Apps Script discovery tests: **7/7 passed**.
- Total local tests: **83 passed, 0 failed**.

The npm audit previously reported **0 vulnerabilities** after the normal `npm audit fix`; `cross-spawn` resolved to 7.1.2. ESLint and the Vite/TypeScript production build also passed locally before the latest checklist commit.

GitHub Actions CI for commit `1866478` passed in run [#300](https://github.com/Omkar-Biranje/code-nexus/actions/runs/46747239629). All three jobs succeeded:

1. Application tests, lint and production build/TypeScript checks.
2. Edge Function import/type checks, Edge Function unit tests, fresh database migrations and pgTAP tests.
3. Pinned-egress proxy formatting, security tests, static analysis, binary build and Docker image build.

The Vite bundle still emits a non-blocking chunk-size warning (the main JavaScript asset is approximately 719 KB minified).

## 6. Remaining work

1. **New-event creation test:** prove that a genuinely new source record creates exactly one appropriate candidate/public record and is correctly deduplicated on the next run.
2. **Registration URL validation:** verify that enrichment extracts and persists an evidenced direct registration destination without replacing stronger existing data.
3. **Description completeness:** improve extraction for pages that are permitted and accessible; preserve review/block reasons for inaccessible or ambiguous pages.
4. **Source coverage:** add only documented, permitted APIs or feeds. Do not enable undocumented direct crawlers or bypass access controls for Devpost, MLH, Hack2Skill, Unstop or Reskilll.
5. **Operations:** monitor source freshness, run failures, retries, blocked hosts and review backlog.
6. **Frontend QA:** visually inspect Explore cards and detail pages on desktop and mobile, including missing/unverified-data states.
7. **Product features:** student profiles, saved events, teammate matching, team workflows, project tracking and submissions remain future work.
8. **Release:** PR #3 is still draft and unmerged. The public frontend is not confirmed as deployed. Keep production untouched until the full review and release gates pass.

## 7. Next working session

1. Check the local Git working tree, then pull the latest feature branch.
2. Run `npm.cmd test`, `npm.cmd run lint` and `npm.cmd run build`.
3. Create or identify a safe, newly appearing source fixture and test the new-event path end to end.
4. Compare source response, `discovered_events`, `ingestion_runs` and `hackathons` to prove idempotency and correct publication/review status.

## Presentation-safe summary

> CODE NEXUS has a working staging discovery pipeline for Brabble.ai and Hackalendar. It automatically refreshes sources, normalizes and deduplicates event records, stores them in Supabase, and runs scheduled enrichment and expiry. A controlled staging refresh processed 407 source records with zero failures. The next focus is proving genuinely new-event creation, improving event-detail completeness and validating direct registration links. Records with incomplete or unverified facts are identified rather than filled with guesses.

**Do not claim** that all hackathons on the internet are covered, every imported event is verified, the new-event insertion path is fully proven, or production is deployed.


## Additional idempotency coverage — 5 December 2026

- Added `creates a new source event once and updates the same record on the next discovery run` to `src/lib/__tests__/ingestionPipeline.test.ts`.
- The test uses a stateful in-memory persistence adapter: the first discovery run creates one event; a subsequent scheduled run sees the stored identity and updates it instead of creating a second row.
- This is deterministic unit-level coverage of the new-event/idempotency path. It does **not** replace a live staging test against a genuinely new source item.
- Commit: `bbe1d96651dddfd03dbeb401322b15694d111240`.
- CI run [#47537881874](https://github.com/Omkar-Biranje/code-nexus/actions/runs/47537881874) was queued when this note was written; do not claim it passed until the run completes.


## New-event creation verified against live staging data — 5 December 2026

A review of the actual staging database confirms that new Brabble records were inserted by scheduled ingestion:

- On 4 December at 03:00 UTC, 16 new Brabble hackathon rows were created.
- On 5 December at 11:00 UTC, a Brabble run discovered 426 source records, created 19 new hackathon rows, updated 344 existing rows, routed 61 to review and recorded 2 record-processing failures.
- Later hourly runs returned the same source set and updated existing rows with `records_created = 0`; the 19 inserted rows retained their original IDs. This is live evidence of create-once/update-on-refresh behavior.
- The same two Brabble source records repeatedly fail: `mlh-code-for-change-a8` (“Code for Change”) and `unstop-1759192` (“BeachHack Season 8”). Their discovery records show `error` and have no linked hackathon row. The run-level error text is intentionally generic (“Record processing failed.”); the exact underlying database/operation exception has not yet been isolated. Investigate before marking Brabble fully healthy.
- Brabble's `lastSuccessfulSyncAt` remains stale (last inspected: 2 December), because the two per-record errors cause the source run to be marked failed/degraded even though other records are being created and updated.
- Last inspected staging inventory: 459 Brabble rows (368 published, 53 draft, 38 archived) and 12 Hackalendar rows (8 published, 4 archived).

### Recurring-discovery unit test and CI

- Added the deterministic test `creates a new source event once and updates the same record on the next discovery run`, using stateful test persistence to model two scheduled runs. The test proves one create on run one and one update/no duplicate on run two.
- Owner pulled and ran the latest code: Vitest 77/77 plus Google Apps Script Node tests 7/7 (84 total); ESLint and Vite/TypeScript production build passed. The only build message is the non-blocking >500 KB bundle warning (main JS approximately 721 KB).
- GitHub Actions run [#308](https://github.com/Omkar-Biranje/code-nexus/actions/runs/47537881874) passed all three jobs: application, edge/database (including fresh migrations and pgTAP), and pinned-egress proxy.
- Test code commit: `bbe1d96651dddfd03dbeb401322b15694d111240`.


## Brabble per-record failure diagnosis and slug-collision fix — 5 December 2026

The two recurring Brabble record failures were traced to the global unique constraint on `hackathons.slug`:

- “Code for Change” already had slug `code-for-change` for a different archived Devpost event; the incoming MLH event has a different official URL and organizer.
- “BeachHack Season 8” already had slug `beachhack-season-8` for a different MLH event; the incoming Unstop event has a different source record and official URL.
- Exact source/official URL deduplication correctly treated them as distinct events, but the create step attempted the already-used title-only slug and hit the unique constraint.

Fix now committed on the feature branch:
- Existing event lookup includes slugs across both external and CODE NEXUS-hosted events.
- External identity deduplication deliberately ignores hosted events, so hosted records cannot be mistaken for an external source duplicate.
- For a new event only, if its base title slug is already occupied, the pipeline adds a stable, source-specific suffix based on the source name and source record identity. Existing slugs are not rewritten.
- Added a regression test where an existing hosted event owns the same title slug and the external event is inserted with a distinct stable slug.

**Status:** code is committed; GitHub Actions validation for the latest slug-collision fix is queued. The Supabase staging `ingest-events`/refresh runtime has not yet been redeployed with this code. Keep the staging configuration unchanged until CI passes; then deploy the updated ingest/refresh function bundle and confirm the two records no longer fail.

Latest fix commit: `57a849978c310e58ee6c3e09fdb322865563f7a7`.


## Release deadline and latest slug-collision validation — 5 December 2026

The release target is **Tuesday, 8 December 2026**. The agreed release scope is a student-facing discovery MVP; do not claim the full long-term platform is complete. See `docs/LAUNCH_PLAN_2026-12-08.md` for the daily schedule, release gates and explicit deferrals.

### Slug-collision fix — CI passed

- Live failures were caused by the unique `hackathons.slug` constraint: different events named “Code for Change” and “BeachHack Season 8” collided with existing event slugs.
- Existing slug lookup now includes both external and hosted records, while external matching excludes hosted events so distinct hosted events are never deduplicated as source imports.
- New external events receive a stable source-name/source-record suffix only when the title slug is already occupied. Existing slugs are preserved.
- After each successful create, the in-memory identity cache now records the actual inserted slug and `event_origin='external'`, preventing two same-title events in a single incoming batch from reusing the same suffix.
- Regression tests cover collision with an existing hosted event and two different same-title events in the same discovery batch.
- CI passed all three jobs on runtime-code commit `cf8d05e377b6d14a00b826f5aa8be9f0a5796c0b`: application, edge/database (including fresh migrations and pgTAP), and pinned-egress proxy.
- The latest documentation/VS Code task commits have their own CI run in progress; application job passed, edge/database and proxy jobs were still running at last check.
- **Not yet deployed:** Supabase staging `ingest-events` and `refresh-events` still need the tested collision-handling bundle deployed, followed by a staging refresh confirming the two affected rows insert successfully and later refreshes do not duplicate them.

### VS Code deadline support

- Added `.vscode/tasks.json` with a single sequential **Code Nexus: Release checks** task (audit → lint → tests → production build), plus dev-server and preview tasks.
- Added `docs/LAUNCH_PLAN_2026-12-08.md` with must-pass scope, daily tasks and production-release gates.
- The current repo also contains placeholder routes for Dashboard, Compare, Team Finder, Project Workspace, Organizer Dashboard and Admin Dashboard. The existing database has `saved_hackathons` and organizer tables, but no student-profile/team-post tables. These need a time-boxed MVP treatment or must be clearly deferred/hidden for the launch; do not present placeholders as completed features.
- Immediate priority: deploy the passed slug fix to staging, then complete saved-hackathon dashboard and comparison, verify auth/RLS, complete UI QA, and deploy the frontend by Monday with Tuesday reserved for final smoke tests.


## 5 December late-session release update

### Saved opportunities and comparison MVP
- Added `fetchSavedHackathons`, `getHackathonSavedState` and `setHackathonSaved` to `src/lib/hackathons.ts`, using the existing `saved_hackathons` table and owner-only RLS. No schema migration was needed.
- Added Save/unsave and Compare actions to hackathon cards and detail pages.
- Replaced the Dashboard placeholder with an account-backed saved-hackathon list, real empty/error/loading states and refresh.
- Replaced Compare placeholder with a side-by-side comparison of up to three current published records. Compared IDs are stored locally in the browser; the actual event data is always fetched from Supabase.
- Main header now offers Compare instead of linking the unfinished Team Finder. Team Finder and Project Workspace/Organizer Dashboard explicitly say “coming next”; Admin Dashboard is a restricted preview. These routes are deferred from the Tuesday MVP.

### Frontend deployment preparation
- Added `vercel.json` with Vite build command, `dist` output and SPA deep-link rewrite.
- Required frontend environment variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` only. Do not add service-role, source API, cron or egress proxy secrets to Vercel/frontend.
- Vercel integration is not yet connected in this ChatGPT session; connect it to speed up the frontend deployment workflow, or deploy from the Vercel dashboard/CLI.
 
### Latest CI and staging validation
- Full green GitHub Actions run [#47540899551](https://github.com/Omkar-Biranje/code-nexus/actions/runs/47540899551) on the saved-dashboard/compare code: all 3 jobs succeeded.
- CI executed 83 Vitest tests and 7 Apps Script discovery tests (90 total), ESLint and production build; Deno Edge Function checks/tests; fresh DB migrations and pgTAP; pinned-egress proxy security tests/build.
- Staging functions now: `ingest-events` v17, `refresh-events` v16, `enrich-events` v19.
- Targeted Brabble staging rerun request ID 1260 succeeded: 425 discovered, 0 created, 364 updated, zero record errors. Both previous slug-collision records remain `imported` and linked; each has exactly one hackathon row. Brabble successful-sync timestamp advanced to `2026-12-05T16:16:09.736Z`.
- Production Supabase and public frontend remain unchanged/not deployed.

### Immediate release blockers
1. Connect Vercel or confirm an existing free frontend host/project; configure the two public Vite environment variables; deploy and test deep links.
2. Owner must commit/push their local `package-lock.json` security fix (after reviewing `git diff -- package-lock.json`); it remains a local modification and is not included in branch CI.
3. Pull latest branch into VS Code, preserve the local lockfile change, and run the VS Code Release checks task.
4. Browser-test signup/login, save/unsave, Dashboard, Compare, mobile Explore/detail and refresh/deep links.
5. Apply only reviewed production migrations/functions and deploy production after staging/CI/release checks. Production remains untouched.


## Frontend hosting selection — 5 December 2026

- Primary deployment route is now Render Static Site because the Render connection is available; Vercel remains an alternative only if the user connects that integration.
- Render workspace discovery returned one workspace named `My Workspace`. Read-only service discovery found the existing egress proxy and no frontend static site. The Render workspace is not selected; creation is paused until the user explicitly confirms this workspace.
- After confirmation, create `code-nexus-staging-preview` from branch `automation/brabble-source-adapter` using build `npm ci && npm run build`, publish path `dist`, and only the public Supabase variables `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
- Configure a Render Dashboard rewrite `/*` → `/index.html`; the direct-create tool does not expose route configuration. Then smoke-test direct routes. Production site deployment follows PR approval/merge.
