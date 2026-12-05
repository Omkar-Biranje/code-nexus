# CODE NEXUS — Launch plan for Tuesday, 8 December 2026

**Deadline:** Tuesday, 8 December 2026  
**Timezone:** Asia/Kolkata (IST)  
**Current branch:** `automation/brabble-source-adapter`  
**Release target:** a stable, demonstrable, student-facing MVP — not every long-term platform feature.

## 1. Release rule

From 5–8 December, no feature expansion unless it directly supports the launch path. Fix correctness and security issues first. Keep staging separate from production. Never use fabricated listings, fake student profiles, guessed registration links, committed secrets or unreviewed public database policies.

The complete long-term product is larger than the remaining three-day window. Several routes are currently placeholders and the database does not yet contain student-profile or team-post tables. Therefore the 8 December goal is a complete, polished MVP around discovery and student opportunity management. Team matching, collaboration workspace and organizer/admin tooling must either receive a tested minimal implementation or be explicitly hidden/deferred in the release UI; do not present placeholder copy as working features.

## 2. Must-pass MVP scope

### Public discovery
- Home page, Explore directory, search and filters.
- Hackathon detail page with accurate source, official event-page and registration-link roles.
- Clear missing-data and unverified-registration warnings.
- No fake/demo listings in the production feed.
- Mobile and desktop layouts, loading, error and empty states.

### Student account and saved opportunities
- Email signup/login/logout and session persistence.
- Dashboard backed by the existing `saved_hackathons` table.
- Save/unsave hackathons from cards and details.
- Saved list loads only the signed-in user's records; RLS must be verified.
- Compare page: real selected records, no sample-only comparison cards.

### Discovery operations
- Brabble.ai and Hackalendar source adapters.
- Hourly refresh/ingestion, five-minute enrichment and daily expiry.
- Stable source-specific slug handling, duplicate safety and review routing.
- Source health/run logs visible to developers; recoverable record failures must not silently mark a healthy run.
- At least one successful live new-event insert plus subsequent zero-duplicate refresh on staging.

### Release and deployment
- GitHub Actions green on the exact release commit.
- Local audit, lint, test and production build green.
- Supabase staging smoke tests, then production migration/function deployment only after staging passes.
- Frontend production deploy, environment-variable review, auth redirect URLs and public URL smoke test.
- Production secrets stay in provider secret stores; never in Git.

## 3. Explicitly defer unless already working

- Full student profiles, automatic teammate scoring and team posts (student/team schema does not currently exist).
- Full project workspace, task boards, file collaboration and submission tracking.
- Full organizer dashboard and admin moderation UI beyond existing protected controls.
- Additional sources that lack documented, permitted APIs/feeds.
- Advanced analytics, notifications and non-essential animations.

If these features remain incomplete, remove them from the public navigation or display a clear, non-misleading “Coming next” state. Do not ship dead links that look finished.

## 4. Three-day execution schedule

### Saturday, 5 December — Stabilize discovery
1. Finish source-specific slug collision fix and its regression tests.
2. Get all GitHub Actions jobs green on the exact branch head.
3. Pull exact tested commit locally; run audit, lint, all tests and build.
4. Deploy only affected ingestion/refresh Edge Functions to staging.
5. Re-run Brabble and Hackalendar; verify the two previously failing records, new event creation and repeat-run idempotency.
6. Record source success/error counts and remaining issues.

### Sunday, 6 December — Finish student-facing core
1. Implement saved/unsaved state with the existing `saved_hackathons` table and RLS.
2. Turn Dashboard into a useful saved-opportunities view.
3. Implement a real Compare flow using selected hackathon records.
4. Review signup/login/session redirects and protected routes.
5. Audit every navigation item; hide or clearly defer placeholder routes.
6. Run desktop/mobile checks and fix critical UX issues.

### Monday, 7 December — Release candidate and deploy
1. Freeze scope; no new feature work after the morning.
2. Run all quality checks from the VS Code Release Checks task.
3. Apply only reviewed production database migrations; verify RLS and secrets.
4. Deploy production Edge Functions and frontend to the chosen free hosting plan.
5. Test production signup/login, Explore, details, save/unsave, compare and refresh operations.
6. Fix only launch-blocking defects; preserve a rollback path.

### Tuesday, 8 December — Final verification and presentation
1. Check the production URL on desktop and mobile.
2. Confirm no console/runtime errors, broken routes or dead buttons.
3. Verify current listings, source attribution and registration-link labels.
4. Verify authentication and saved events with a test account.
5. Capture screenshots and prepare a short demo flow.
6. No risky schema or feature changes on launch day.

## 5. Definition of done for 8 December

- A public production URL opens reliably.
- Main discovery journey works end to end.
- Signup/login works and protected routes respect session state.
- Students can save and revisit published opportunities using private `saved_hackathons` RLS.
- Compare works with up to three real published records; selection is browser-local.
- Source links are accurately labelled and unsafe/missing data is not invented.
- Production CI/build and security checks pass.
- Discovery scheduler is healthy and duplicate-safe.
- All incomplete routes are either implemented or visibly deferred.
- Rollback and staging environment remain available.

## 6. Current blockers to clear first

- Slug collision and update-path fixes are committed, fully CI-green, and deployed to staging: `ingest-events` v17 and `refresh-events` v16. `enrich-events` remains v19.
- Staging Brabble verification after deployment succeeded: 425 discovered, 0 created, 364 updated, 0 run errors. The two previously failing events remain imported and linked with stable unique slugs.
- Registration URL coverage and long-form descriptions remain incomplete; preserve unknown data and show verification warnings rather than invent facts.
- Dashboard (saved events) and Compare are now implemented. Team Finder, Project Workspace and Organizer Dashboard remain explicitly marked as coming next; Admin is a restricted preview. Student/team schema does not exist yet.
- `vercel.json` is added for Vite SPA routing. Connect the Vercel integration and confirm frontend project/domain before Monday. Production environment variables are only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`; never set service-role or cron secrets in frontend hosting.

## 7. Demo path

Home → Explore → filter/search → open hackathon → inspect source and registration details → sign in → save hackathon → Dashboard saved list → Compare two real events.

This path prioritizes the product's strongest verified value: **Discover. Connect. Build.** Team/project collaboration should be shown only if the relevant implementation is genuinely complete.


## 8. Verified MVP implementation update — 5 December 2026 (latest)

- Student Dashboard now reads private saved opportunities from `saved_hackathons`; the table's RLS policies restrict select/insert/update/delete to the signed-in owner. Save/unsave actions are available on event cards and detail pages.
- Compare page now compares up to three real published events side-by-side using live detail reads. Selected IDs are stored locally in the browser, not shared across devices.
- Main navigation now links to Compare instead of the unfinished Team Finder. Team Finder, Project Workspace and Organizer Dashboard explicitly say “coming next”; Admin is labelled a restricted preview. These are deferred, not part of the Tuesday MVP feature claim.
- A Vercel SPA configuration (`vercel.json`) is committed: Vite build, `dist` output, deep-link rewrite to `index.html`.
- Latest complete GitHub Actions run: [#47540899551](https://github.com/Omkar-Biranje/code-nexus/actions/runs/47540899551), all three jobs passed. It ran 83 Vitest tests plus 7 Apps Script tests, lint, production build, Edge Function checks, fresh migrations/pgTAP, and pinned-egress proxy checks.
- Staging Edge Functions after slug fix: `ingest-events` v17, `refresh-events` v16, `enrich-events` v19.
- Targeted Brabble staging rerun (request ID 1260) succeeded: 425 discovered, 0 created, 364 updated, no record failures. Both `mlh-code-for-change-a8` and `unstop-1759192` are imported and linked; each has exactly one Brabble hackathon row. Brabble `lastSuccessfulSyncAt` advanced to `2026-12-05T16:16:09.736Z`.
- Production Supabase and public frontend are not yet deployed. Vercel integration must be connected (or deployment done manually); then configure only public Vite Supabase env vars.
- Owner's local `package-lock.json` still contains the uncommitted audit-fix change. Preserve it and commit/push it before production release after checking the diff; CI currently uses the tracked lockfile, not the local modification.


### Render frontend hosting preparation — 5 December 2026

- Render static-site documentation confirms Vite uses build command `npm ci && npm run build`, publishes `dist`, supports a free static-site tier, and provides a CDN-backed `onrender.com` URL. The service counts against workspace bandwidth and pipeline-minute allowances.
- Connected Render workspace list currently contains one workspace: `My Workspace`. Read-only service list shows the existing egress proxy only; no frontend site exists.
- Static site creation is ready but paused for explicit workspace confirmation. Planned name: `code-nexus-staging-preview`; branch: `automation/brabble-source-adapter`.
- After creation, configure Render Dashboard Settings → Redirects/Rewrites with `/*` → `/index.html` (rewrite). Then verify direct navigation to `/explore`, `/dashboard` and `/compare`.
- Render tools cannot currently set this redirect rule through the direct-create action. Keep Vercel config as an alternate, not as the active Render routing config.
