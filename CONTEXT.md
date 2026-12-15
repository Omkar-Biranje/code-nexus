# CODE NEXUS — Working Context

Last updated: 2026-12-13

## Confirmed product decisions

- Product: CODE NEXUS
- Tagline: Discover. Connect. Build.
- Audience: global student and builder community; beginner-first.
- Two first-class event types in one directory:
  - External hackathons discovered from permitted Indian and international sources.
  - CODE NEXUS-hosted hackathons created and run inside the platform.
- External event experience: discovery, plain-language explanation, readiness, teammate matching, skill-gap guidance and preparation, then a clearly labelled link to the actual official event/registration destination.
- Hosted event experience: full organiser portal with event creation/moderation, participant registration, teams, announcements, project submissions and judging/results.
- Link integrity is mandatory: keep organiser website, official event page, registration URL and discovery-source URL separate. A third-party event platform may be the official host when the organiser uses it; a generic discovery listing must never be presented as the official organiser link.
- Global-ready product intent, but no claim that automation can discover literally every event on the internet. Use permitted multi-source discovery and show provenance/freshness.
- Budget: strictly free-first; do not activate paid plans, APIs or billing without explicit owner approval.
- Repository: https://github.com/Omkar-Biranje/code-nexus
- Default branch: main
- Active integration branch: integration/phase5-code-nexus
- Current source-adapter feature branch: automation/brabble-source-adapter (draft PR #3; not merged)
- Build workflow: update the repository, then guide the owner through local verification one step at a time. The owner is a beginner; make Windows PowerShell commands explicit and use `npm.cmd` where required.

## Current technology decision

The active codebase and migrations use:
- Frontend: React + TypeScript + Vite, Tailwind CSS, React Router, lucide-react.
- Backend/system of record: Supabase PostgreSQL, Auth, Storage and Edge Functions.
- Schema: additive SQL migrations in `supabase/migrations`; RLS/security tests in `supabase/tests`.
- External discovery: Supabase Edge Function pipeline is the intended long-term ingestion path.
- Google Apps Script + Sheets: temporary discovery prototype/bridge only. It is not the application database and must not own registrations, teams, announcements, submissions or judging.
- GitHub is the source control and review workflow.

Do not silently reintroduce Bolt Cloud as a parallel database. The old 2026-11-17 Bolt decision document is historical and has been superseded by the implementation now in the repository. See `docs/ARCHITECTURE.md`.

## Current implementation status — 2026-11-29

### Existing foundation in the repository
- [x] React/Vite/TypeScript application scaffold and public discovery shell.
- [x] Supabase core hackathon and discovery schema migrations.
- [x] Ingestion Edge Function pipeline foundation and URL/egress safety controls.
- [x] Local database migration and pgTAP suite previously passed: 96 assertions across four test files.
- [x] Edge Function Deno tests previously passed: 13/13.
- [x] Frontend/Node tests previously passed: Vitest 53/53 and Node tests 7/7.
- [x] `npm.cmd run lint` and `npm.cmd run build` previously passed.
- [x] Apps Script discovery prototype and deterministic tests exist in the repository.
- [x] Existing Apps Script test suite last reported 7/7 passing.

### Not yet live / must not be claimed as deployed
- [ ] The user's local working tree has not yet confirmed/pulled the latest GitHub commits.
- [x] Phase 5C dual-event origin, URL-provenance and organiser ownership migration committed to the branch; local execution/validation pending.
- [x] Phase 5C pgTAP test committed; not yet executed.
- [ ] Supabase hosted migrations and Edge Functions have not been deployed.
- [ ] No approved-source pinned-egress proxy is configured for the Supabase ingestion pipeline.
- [ ] No production source integrations are enabled.
- [ ] Google Apps Script has not been pasted/run/authorised in the user's Google Sheet; its old setup is paused until link semantics are revised.
- [ ] Public feed endpoint and website are not verified live.
- [ ] Organiser registration/team/announcement/submission/judging portal is not yet implemented.

The current Supabase Edge Function egress path is fail-closed until the required pinned-egress configuration and source policy checks are satisfied. Do not weaken SSRF protections to make a fetch succeed.

## Automated discovery — 2026-11-30 update

- The public Explore page and home-page event section query Supabase; an empty database must remain visibly empty. Never substitute bundled sample events, generated records or fake statistics for missing live data.
- A Brabble.ai JSON API adapter is implemented on `automation/brabble-source-adapter`. It uses bounded `limit`/`offset` pagination, checks the API snapshot timestamp, preserves Brabble attribution/listing URLs separately from the outbound organiser/platform destination, and does not infer missing facts.
- Brabble `competition` deadlines map to registration deadlines; `contest` deadlines map to event start. Unknown types leave the deadline unset.
- Brabble requires an API key stored as the server-side function secret `SOURCE_API_KEY_<SOURCE_UUID_WITH_UNDERSCORES>`. Both scheduled and direct ingestion paths fail closed without the key.
- Migration `20261130203000_phase7_brabble_api_source.sql` registers Brabble as disabled. It does not seed event records or API credentials. Do not enable it until the API key, pinned-egress proxy, and staging end-to-end run are verified.
- Current draft PR: https://github.com/Omkar-Biranje/code-nexus/pull/3
- Latest code revision before this context update: `3f743097062b5fd7a5166ad05160af4f23125eed`. Its CI rerun is in progress; the preceding feature revision passed application tests/lint/build, 13 Edge tests, Deno checks, and 134 pgTAP assertions across six SQL test files.
- The remote integration branch still lacks the locally validated Phase 5D migration `20261130193000_phase5d_verified_organizer_autopublish.sql` and local SQL tests 06/07. Do not merge/deploy the Brabble migration on its own into a combined release until those newer local migration/test changes are reconciled.
- No real source ingestion, staging deployment, production migration, Edge Function deployment, or source enablement has occurred. The production Supabase project remains untouched by this feature work.
- The Go pinned-egress proxy is implemented in `egress-proxy/` with a Dockerfile and CI coverage. The latest passing proxy CI run passed race-enabled security tests, `go vet`, static binary compilation and Docker image build. A Render Blueprint (`render.yaml`) offers a free, staging-only hosting setup. No Render service has been created or deployed, so there is no `PHASE5B_EGRESS_PROXY_URL` or live Edge-to-proxy call yet. Render free services sleep after 15 minutes and take about a minute to wake; do not treat this as production hosting. Ingestion must remain fail-closed until staging deployment and end-to-end verification.

## Architecture documents

- `docs/ARCHITECTURE.md`: current technology and security architecture.
- `docs/PRODUCT_SPEC.md`: user journeys and functional requirements.
- `docs/BUILD_PLAN.md`: ordered implementation/verification phases.
- `docs/ORGANIZER_PORTAL_BLUEPRINT.md`: hosted-event schema, workflows and RLS invariants.
- `automation/google-apps-script/Code.gs`: temporary discovery bridge; not the full portal.

## Non-negotiable constraints

- Never claim an integration, build, test, migration or deployment succeeded until verified in the relevant environment.
- Never ask for passwords, OTPs, recovery codes, service-role keys or API keys in chat.
- Keep provider secrets out of source control and browser bundles.
- Do not use undocumented private endpoints or bypass login, CAPTCHA, paywalls, robots directives or provider terms.
- Never invent event facts. Unknown values remain NULL or clearly labelled not specified.
- Keep registration deadline, submission deadline, event start and event end separate.
- Preserve event-local IANA timezone; do not assume India time.
- Do not fabricate analytics, counts, ratings, match scores or verification claims.
- RLS must protect every private table; organiser/judge/moderator authority is checked server-side.
- Keep migration and data-export paths documented. Review provider free-tier quotas before publishing.
- Do not run the old Apps Script `setupCodeNexus()` process until its event link mapping is updated and the owner confirms the intended temporary feed test. The form it creates is event suggestion intake, not event registration or the organiser portal.
- Do not attempt all portal features in one UI-only pass. Build and test one vertical slice at a time.

## Next implementation sequence

1. Pull the current architecture documentation from `integration/phase5-code-nexus`.
2. Run the Phase 5C migration and pgTAP suite locally; fix any failures.
3. Implement hosted event creation/moderation and organizer review UI/workflows.
4. Add registration/capacity/waitlist and team workflows.
5. Add announcements and notifications.
6. Add submissions/private file handling, judging and result publication.
7. Add beginner skill readiness, explainable matching and skill-gap checklist.
8. Correct external ingestion normalization for the explicit event-link fields and transition to Supabase ingestion when egress is configured.
9. Deploy and verify environments separately.

## Workflow

For each step: state the scope, make repository changes, report exact files/commits, run tests only when actually executable, give one clear local command/check at a time, and stop before account/security-sensitive actions or a major irreversible deployment. Never tell the owner to paste secrets into chat.



## Latest verified implementation state — 2026-12-02

This section is authoritative and supersedes the historical deployment/status statements above where they conflict. See `docs/DEVELOPMENT_STATUS_2026-12-02.md` for the complete status and presentation-safe wording.

### Branch and CI
- Active feature branch: `automation/brabble-source-adapter`; draft PR #3 remains open and unmerged.
- Latest feature commit before this status update: `1866478f4db955633d13027b1d24e47db08797f4`.
- GitHub Actions run #300 passed on that commit. The application job (tests, lint, TypeScript/production build), edge/database job (Deno checks/tests, fresh migrations and pgTAP), and pinned-egress proxy job (security tests, static analysis, binary and Docker build) all succeeded.
- On the owner's Windows checkout, the latest `npm.cmd test` run reported 76 Vitest tests and 7 Google Apps Script Node tests passing (83 total). `npm.cmd audit` reported zero vulnerabilities after `cross-spawn` resolved to 7.1.2.

### Frontend features
- Explore directory, filters, event cards and event detail page are implemented against real Supabase records.
- Link mapping distinguishes organiser website, official event page, registration destination and discovery source.
- Registration extraction was corrected so a clearly evidenced distinct destination can replace a duplicated event-page URL, without overwriting an independent registration URL.
- Event detail pages now have a “Check these details before applying” checklist for missing organizer, full event brief, eligibility, team size, prizes, dates, official event page, registration destination/verification, and event mode/location.
- `src/lib/hackathonCompleteness.ts` and its four unit tests were added; the owner pulled this feature and its 4 tests passed.

### Supabase staging — verified
- Staging project is active; production has not been changed.
- Brabble.ai and Hackalendar are enabled in staging.
- Active functions: `ingest-events`, `refresh-events`, `enrich-events`, `expire-events`; `enrich-events` is deployed as version 19.
- Active schedules: hourly source refresh/ingestion, five-minute enrichment and daily expiry. The hourly refresh function invokes the ingestion engine for each enabled source.
- A controlled authenticated staging refresh returned HTTP 200 (request ID 73): Brabble.ai reported 395 records and Hackalendar 12 (407 total); 357 existing records were updated, 50 were sent to review, and zero failed. No net-new event row was created in that particular run, so the new-event creation path remains to be proven separately.
- The last inspected published external inventory contained 350 Brabble.ai and 12 Hackalendar records; a separate query found 53 Brabble draft records.

### Known quality gaps and next tasks
- Last Brabble description audit: 242 of 350 published records were metadata summaries and 108 had fuller event-page text.
- Only two registration destinations were independently verified in the last link audit; many stored registration URLs still repeat their event-page URL.
- Next: test genuinely new event insertion and idempotency; verify the v19 registration extraction on subsequent runs; improve permitted page extraction; add only documented/approved sources; review stale/failed-source monitoring; complete desktop/mobile UI QA.
- Additional source crawlers for Devpost, MLH, Hack2Skill, Unstop and Reskilll remain disabled unless a documented, permitted API/feed or explicit approval is available.
- Do not claim all events are covered, all imported events are verified, or the feature is production deployed.


## Live new-event insertion validation — 2026-12-05

- The owner pulled the idempotency test commit and local validation passed: Vitest 77/77 plus Apps Script Node tests 7/7 (84 total), ESLint and Vite/TypeScript build passed; the npm lockfile change from the security fix remains local.
- Added a stateful pipeline test: first scheduled discovery run creates one new event; the next run updates the same event and creates no duplicate. GitHub Actions run #308 passed all three jobs (application, edge/database including fresh migrations/pgTAP, and pinned-egress proxy).
- Live Supabase staging database proves actual insertions: 16 new Brabble rows on 2026-12-04 03:00 UTC and 19 new Brabble rows on 2026-12-05 11:00 UTC. Later hourly source responses updated those rows with zero additional creates, demonstrating idempotent refresh behavior on real records.
- The 2026-12-05 11:00 UTC Brabble run discovered 426 source rows, created 19, updated 344, routed 61 to review and encountered 2 record-processing errors. Subsequent runs have repeated the same two errors while updating existing records. The affected source IDs are `mlh-code-for-change-a8` (Code for Change) and `unstop-1759192` (BeachHack Season 8); their discovery rows have no linked hackathon. Exact underlying error remains unresolved; Brabble run status therefore remains failed/degraded and its lastSuccessfulSyncAt timestamp is stale.
- Last inspected staging inventory: Brabble 459 rows (368 published, 53 draft, 38 archived); Hackalendar 12 (8 published, 4 archived). Production remains untouched.
- Immediate next task: identify the underlying persistence failure for the two Brabble records and fix or explicitly quarantine them so the rest of the source run can be reported accurately. Then verify the next hourly run health, direct registration-link quality and frontend display.

## Brabble slug-collision defect identified — 2026-12-05

- The recurring Brabble failures were traced to the global unique `hackathons.slug` constraint: incoming “Code for Change” conflicts with another event's `code-for-change` slug; incoming “BeachHack Season 8” conflicts with another event's `beachhack-season-8` slug. Their source IDs/organizers/official URLs differ, so these are distinct events and should not be merged.
- Feature-branch fix: load existing slugs across external and hosted events; exclude hosted rows from external deduplication; when creating a distinct new event whose base title slug is already used, append a deterministic source-name/source-record suffix. Existing slugs remain unchanged.
- Added regression coverage for an external listing whose title slug is already owned by a CODE NEXUS-hosted event.
- Latest code commit: `57a849978c310e58ee6c3e09fdb322865563f7a7`. GitHub Actions validation for this revision is queued. Do not redeploy the staging ingest/refresh functions until CI passes; production remains untouched.


## Hard launch deadline — 8 December 2026 (updated 5 December)

- User deadline: complete and deploy the whole site by Tuesday, 8 December 2026. Work is now time-boxed to a student-facing MVP; do not expand scope for non-essential features.
- Release plan: `docs/LAUNCH_PLAN_2026-12-08.md`. VS Code workflow tasks: `.vscode/tasks.json` (Terminal → Run Task → Code Nexus: Release checks).
- Repo inspection showed Home, Explore, Hackathon Details, Login and Signup pages are implemented. Dashboard, Compare, Team Finder, Project Workspace, Organizer Dashboard and Admin Dashboard currently render placeholders. Supabase has a `saved_hackathons` table and organizer tables, but no student-profile/team-post tables.
- Discovery: live staging verified 16 new Brabble rows on 4 Dec and 19 on 5 Dec, followed by later refreshes updating without duplicate inserts. 5 Dec Brabble run: discovered 426, created 19, updated 344, routed 61 to review, failed 2 due to slug uniqueness collisions.
- Slug fix on feature branch: loads all existing slugs including hosted events, excludes hosted rows from external duplicate matching, adds stable source-specific suffixes only for occupied slugs, and updates the in-memory identity cache after create. Regression coverage tests hosted slug conflict and same-title events in one discovery batch.
- CI passed all 3 jobs on code commit `cf8d05e377b6d14a00b826f5aa8be9f0a5796c0b`. The latest docs/task commits trigger a further run; check it before production.
- The slug fix has **not yet been deployed to staging**. Next: deploy `ingest-events` and `refresh-events` to staging with all imported/shared dependencies, rerun Brabble, confirm the two previous failures no longer fail and refresh is idempotent. Production remains untouched.
- Daily priority: 5 Dec stabilize discovery; 6 Dec implement saved-hackathon dashboard + compare and clean navigation; 7 Dec staging/production release candidate, auth/RLS/security QA and frontend deploy; 8 Dec final public URL smoke tests and demo. Team profiles, advanced matching, full project workspace, organizer/admin tooling are deferred unless already usable.


## MVP saved events, Compare and staging verification — 5 December late session

- Saved opportunities are now implemented with existing `saved_hackathons` table; RLS checked: authenticated users can select/insert/update/delete only rows whose `user_id = auth.uid()`.
- `src/lib/hackathons.ts` now provides saved-list read, saved-state check, save and unsave helpers.
- `HackathonActions` adds Save/unsave and Compare to each event card and details page.
- Dashboard loads the signed-in user's saved events from Supabase with empty/error/loading states.
- Compare page loads up to three selected live published hackathons and displays actual fields side-by-side; selection is browser-local only.
- Header nav now links to Compare instead of Team Finder; Team Finder, Project Workspace and Organizer Dashboard are explicitly “coming next”; Admin is a restricted preview. These long-term features are not claimed as complete for the deadline.
- Added `vercel.json` for Vite `dist` and SPA deep-link rewrite. Vercel integration not yet connected; public hosting deployment pending. Use only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in frontend hosting; never expose service-role/cron/proxy secrets.
- Full CI run #47540899551 passed all three jobs on commit `4aeb06e6dcbc80f8734d21e673cfb8b1bcbdbf3c`: app (83 Vitest + 7 Apps Script tests, lint, build), edge/database (Deno checks/tests, fresh migrations + pgTAP), pinned egress.
- Staging edge function versions: ingest-events v17; refresh-events v16; enrich-events v19. Brabble staging request 1260 succeeded (425 discovered, 0 created, 364 updated, zero run errors); both previous slug conflict records are imported and linked with one row each. Successful sync at `2026-12-05T16:16:09.736Z`.
- Production unchanged. Local Windows `package-lock.json` remains modified due npm audit fix; review and commit/push before production.
- Target release remains Tuesday 2026-12-08; follow `docs/LAUNCH_PLAN_2026-12-08.md`.


## Frontend hosting route — 5 December 2026

- Render is preferred for the 8 December MVP because the Render integration is available; Vercel is only an alternative and is not connected.
- Render exposes one workspace, `My Workspace`; read-only service discovery found only the egress proxy and no frontend static site. No Render workspace is currently selected. Do not create the static site until the user confirms this workspace.
- Planned preview: `code-nexus-staging-preview` from `automation/brabble-source-adapter`, build `npm ci && npm run build`, publish `dist`, public env only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
- Render SPA catch-all rewrite must be set in Dashboard Settings → Redirects/Rewrites: `/*` → `/index.html`. Then verify deep routes and auth redirects.


## Authoritative staging testing status — 13 December 2026

This section supersedes older dated status snapshots above.

- Current shareable preview: https://code-nexus-git-feature-hosted-event-registrati-5880a1-hackmind1.vercel.app
- Vercel project Preview SSO, password protection and trusted-IP restrictions are disabled.
- The preview is connected to staging Supabase `cdxrypnhpbklqxzjncso`; do not switch it to production for user testing.
- HTTP checks returned 200 for the current public, authenticated and hosted-event routes. This is not an interactive browser/E2E test.
- Staging has 28 public application tables with RLS enabled. Staging migration history now matches all 51 current repository migration filenames/versions.
- The organizer/event QA fixture `Code Nexus Preview QA Event` is available in staging at `/hackathons/code-nexus-preview-qa-2026-dec`, with capacity 1 and waitlist enabled. It is a test-only fixture.
- Rollback-only, two-account SQL integration tests passed for team join/approval, task update, comments, notifications, hosted-event registration, waitlist promotion, organizer status update and event announcements.
- Security migration `20261213100000_security_definer_search_path_hardening` is applied to staging. The previously broader `search_path` settings on `can_manage_hackathon` and `request_organizer_profile` are now empty; anon EXECUTE remains revoked.
- Source integration CI #662 passed on code/migration commit `be2163fc415a6f18cda6432e10ec103259488b1c`; later commits in this sequence update documentation only.
- Owner actions still required before inviting external testers: configure Supabase Auth Site URL/allowed redirect URLs for the Vercel preview; perform actual email signup/confirmation/login/reset in a browser with real inboxes; complete interactive two-person and mobile layout checks; enable leaked-password protection if the Supabase subscription supports it.
- WhatsApp provider onboarding/delivery is not complete and must be disclosed as unavailable for the first pilot.
- Production remains isolated: no Auth users or hackathon rows; production sources disabled. Do not merge the feature PR or switch production environment variables for this staging test.
- See `docs/EXTERNAL_USER_TESTING_2026-12-13.md` for the tester checklist and Auth settings.
