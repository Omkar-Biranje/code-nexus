# Code Nexus — user testing readiness (14 December 2026)

## Current decision

**Staging user testing: conditionally ready. Production release: blocked.**

The changes are on `design/figma-inspired-ui-refinement` and PR #21:
https://github.com/Omkar-Biranje/code-nexus/pull/21

Current branch head at the time of this report: `0a89d94e7cbc20ad5b5f883b0908865aadd27884`.

PR #21 is stacked on PR #20's `feature/hosted-event-registration-whatsapp` branch. It has 37 commits on top of that base. Do not merge PR #21 directly to `main` without first agreeing the release sequence: the design branch contains the feature branch history as well as the UI work, and PR #20 is still open.

## Verified automated checks

GitHub Actions completed successfully on the branch head:
- Push workflow run 49119052523.
- Pull-request workflow run 49119056765.
- Application tests, dependency audit, lint and TypeScript/Vite build.
- Desktop and mobile Playwright smoke checks: navigation, Explore search, signup validation, password recovery screen, protected-route redirects, mobile menu and horizontal overflow.
- Supabase Edge Function type checks and tests.
- Fresh-database migration and pgTAP tests.
- 25-user collaboration/isolation checks.
- Pinned-egress proxy tests, Deno vet and build.

The first CI pass caught an undefined `extractLinks` helper in organiser-page discovery. It was implemented with HTTPS-only URL validation, same-host filtering in the caller, and tests for unrelated, HTTP, external, credential-bearing and token-bearing links. Subsequent CI runs passed.

The GitHub commit has a Vercel check failure because the preview build hit the Vercel build-rate limit (the status links to Vercel's upgrade/build-rate-limit page); this is not a TypeScript or application-build failure. The last known READY UI preview is an earlier PR commit (`528f86e194b45cb07568192c26709b46c08010db`), not the latest branch head. The frontend UI changes are present in that preview; later commits on this branch mainly harden event enrichment and tests. Do not describe the latest branch head as having a new READY Vercel preview.

## Staging catalogue audit

Staging Supabase project: `cdxrypnhpbklqxzjncso`.

At the time of the audit:
- 193 published rows, 327 archived rows, 0 pending-publication rows.
- 185 rows pass the exact frontend visibility rules (verified external event or hosted event pending, verified registration URL, official event page, not cancelled, and not expired).
- 8 published rows are excluded: 3 had expired registration deadlines, 4 were pending verification or lacked a verified registration link, and 1 was a Brabble placeholder named “This is a new event”.
- 187 published rows do not have a structured `event_start_at`.
- 74 published rows have missing or very short eligibility text.
- 69 published rows have no prize amount or prize description.
- 3 published rows have no registration URL. These are not eligible for the public feed while the link remains unverified.

A missing prize is not necessarily an error: organisers may offer certificates, internships, credits or no cash prize. Multi-stage events may have dates in the description but no single meaningful start timestamp. Do not invent times or prizes to make fields appear complete.

## Manual event review completed in staging

The following staging records received source-backed corrections or fuller summaries during the 13 December review:
- WEBATHON 3.0 — organiser page, four-member team rule, team fee, submission round and offline finale.
- Agentic Arena — online abstract screening, finalist-only fee and offline build stage.
- Hack Sangram — PPT cutoff, results timing, team rule and 12-hour campus finale.
- Zero-G Hacks — marked archived after its event ended.
- ENIGMA 2.0 — Jaipur campus dates, registration fee, team range and prize breakdown.
- DeFy'27 — hybrid stages, 4–6 member team range and cash-versus-sponsor value clarification.
- CoMemor Contributor Challenge — contribution requirements and non-cash, selection-based rewards.
- VYOM — software hackathon plus project expo, eligibility and separate PPT/registration cutoffs; removed a WhatsApp group from the organiser-website field.
- IDC-THINK-WAVE — ₹150 team fee, Pune venue, team range and mandatory second form.
- AI Agent Development & Enhancement — staged registration process and ₹24,000 prize split.
- MANTRASTRA — online quiz and on-campus build rounds, eligibility and ₹12,000 prize split.
- Singularity 2.0 — organiser schedule, Thane venue and conditional finalist fee; prize discrepancy is disclosed.
- ABHINAVA – 2K26 — online assessment followed by campus event and exact four-person team rule.
- Gronex Engineering Cup #2 — exact 7–8 PM IST contest slot and mandatory second registration.

Earlier reviewed records also include BUILDFEST 2026, DCC Hackathon 2026, Ghanex End-Of-Year Buildathon, HackZ'26, TechFiesta'27, Mango Hacks, HACKxCRAFT, PromptWars Hyderabad and Starlight Arena.

Manual facts have per-field provenance markers in `hackathon_enrichment.field_sources`. TechFiesta and DCC rollback-only integration tests simulated conflicting Brabble feed updates; manually researched description, deadlines, format, venue and team details were preserved. The rollback tests leave no fixture record behind.

## Enrichment protection and pipeline

- The staging `enrich-events` Edge Function is ACTIVE at version 31.
- The scheduled ingestion/enrichment jobs remain staging-only.
- New migration files protect manual fields from feed ingestion; the enrichment worker also preserves manual field provenance and does not reapply lower-quality page values over those fields.
- Brabble.ai had 51 successful runs and 3 failed runs in the last 24 hours; the two most recent failures were one timeout and one single-record processing failure. The third failure was not resolved to a record-level cause in the stored run metadata. Hackalendar had 56 successful runs. Monitor it rather than declaring the source fully healthy.

## Before external student testing

1. Use the READY preview, and label it as a staging build. It currently connects to staging data.
2. Configure the staging Supabase Site URL and redirect allowlist for the preview domain.
3. Configure a custom SMTP provider if external testers need confirmation and password-reset emails. Without SMTP, Supabase's hosted test mail restrictions can reject unrelated student addresses.
4. Use two genuinely separate student accounts. Do not use an admin account as a tester.
5. Walk through sign-up/confirmation, sign-in/out, password reset, profile completion, Explore filters/search/bookmark, hackathon details/source links, compare 2–4 events, teammate discovery/join request, team task/comment/announcement, notification read state and access isolation.
6. Repeat the critical flows at mobile width on a real device, not only the automated viewport.
7. Tell testers WhatsApp notifications are not live. No provider tokens, approved template or recipient-consent configuration was changed in this work.

## Production release blockers

Production Vercel environment metadata shows both `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are targeted to **Production, Preview and Development**, with comments identifying them as staging-demo values. Production Supabase project `iwupkcprejgzqwgazgzf` currently has no hackathon catalogue rows, no Auth users and no enabled ingestion sources.

Therefore:
- Do not promote the staging-linked preview to production.
- Do not add real user or event data to the current production project until the production environment boundary and migration/data plan are agreed.
- Separate Vercel production variables from preview/development and point production at the intended production Supabase project.
- Deploy and verify production schema, RLS, Auth, storage, email and ingestion-source configuration; seed or migrate the event catalogue intentionally.
- Only then merge the release PR sequence and promote a READY build.

The WhatsApp provider configuration remains unchanged and is outside this staging user-test release.

## VS Code sync

On the development PC, open the project folder and run:

```powershell
git fetch origin
git switch design/figma-inspired-ui-refinement
git pull --ff-only origin design/figma-inspired-ui-refinement
npm ci
npm run lint
npm test
npm run build
```

The GitHub branch contains the code changes. Staging Supabase catalogue updates are database data, not local Git files; this report records the reviewed scope without exporting live catalogue rows as production seed data.
