# CODE NEXUS — Working Context

Last updated: 2026-11-29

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
- Active implementation branch: integration/phase5-code-nexus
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

