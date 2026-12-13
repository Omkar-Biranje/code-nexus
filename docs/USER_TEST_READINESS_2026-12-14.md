# Code Nexus — user testing readiness (14 December 2026)

## Current decision

**Staging user testing: conditionally ready. Production release: blocked.**

The changes are on `design/figma-inspired-ui-refinement` and PR #21:
https://github.com/Omkar-Biranje/code-nexus/pull/21

Latest application code head at the time of this report: `925e888639bc6fc73fc915aa58a1d82c36e0e170`. The readiness-report update is commit `d355afd3093d4ca4ec75b53dadd3e263b877c745`.

PR #21 is stacked on PR #20's `feature/hosted-event-registration-whatsapp` branch. It has 43 commits on top of that base and remains open/mergeable. Do not merge PR #21 directly to `main` without first agreeing the release sequence: PR #20 is still open and the design branch contains the feature-branch history as well as the UI work. Do not merge PR #21 directly to `main` without first agreeing the release sequence: the design branch contains the feature branch history as well as the UI work, and PR #20 is still open.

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

The latest application head has a READY Vercel preview at https://code-nexus-pr327b9z8-hackmind1.vercel.app (`dpl_7ivzdwFQASAuDz9sNp8yR4hc851R`), commit `925e888639bc6fc73fc915aa58a1d82c36e0e170`. GitHub's Vercel status is green. The web viewer could not fetch the preview directly, so this report relies on the Vercel READY state and automated browser checks, not a separate live manual visual audit.

## Staging catalogue audit

Staging Supabase project: `cdxrypnhpbklqxzjncso`.

Final staging audit snapshot (13 December 2026):
- 577 total event rows: 194 published, 330 archived and 53 draft.
- 188 published rows are verified; 6 published rows remain pending review.
- 185 rows pass the exact frontend visibility rules (verified external event or hosted event pending, verified registration URL, official event page, not cancelled, and not expired).
- 187 published rows do not have a structured `event_start_at`.
- 72 published rows have missing or very short eligibility text.
- 69 published rows have no prize amount or prize description.
- No published row is currently missing a registration URL after the placeholder records were archived.
- Two duplicate published source records (Devpost entries for TechFiesta'27 and Inceptrix 3.0) and the malformed “This is a new event” Brabble placeholder were archived, not deleted. The verified canonical event rows remain.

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

Additional source-backed reviews on 13 December:
- VishwaNova 2.0 — switched the registration destination to the official VishwaNova website, corrected teams to 2–4, and updated the ₹3 lakh school/college prize split and the 2027 submission/finale timeline. The official site's lower banner still says dates are to be announced, so confirm the Jan 30 finale with AViNYA before travel.
- Odisha Energy Innovation Hackathon 2027 — registration now points directly to the official IdeaScores portal; corrected the total cash prize from ₹1.8 lakh to ₹10.5 lakh and added the Dec 15 Stage 1 / Dec 22 Stage 2 deadlines.
- HackSmart 2.0 — added the organiser’s Gurugram venue, team size, prize breakdown and hiring caveats. Important: Geek Room's official page says 6–7 February 2027, while Unstop currently says 13–14 February. The mismatch is explicitly stated in the event description pending organiser confirmation.
- CodeUnited India — updated to the current Dec 17–27 event window, Dec 16 registration cutoff, team size 1–6 and conditional ₹399 Round 3 fee.
- The Frontier — added the six-hour individual challenge, three-attempt rule, FAIE evaluation and certificate/internship-only reward details; the six-hour start time is not published.
- Ooty Hacks — added the exact Dec 19 1:30 PM–Dec 20 1:30 PM IST 24-hour sprint, venue, ₹1,000/team fee and ₹1 lakh prize pool.
- IIT Madras CTF SHAASTRA 2027 — added the online prelims, Jan 6 offline IIT Madras final, up-to-two-person team rule and ₹60,000 prize split.
- IIT Madras Road Safety Hackathon 2027 — corrected the total award pool to ₹6 lakh across three themes and added its Dec 20 submission cutoff, team size and submission requirements.

Earlier reviewed records also include BUILDFEST 2026, DCC Hackathon 2026, Ghanex End-Of-Year Buildathon, HackZ'26, TechFiesta'27, Mango Hacks, HACKxCRAFT, PromptWars Hyderabad and Starlight Arena.

Manual facts have per-field provenance markers in `hackathon_enrichment.field_sources`. TechFiesta and DCC rollback-only integration tests simulated conflicting Brabble feed updates; manually researched description, deadlines, format, venue and team details were preserved. The rollback tests leave no fixture record behind.

## Enrichment protection and pipeline

- The staging `enrich-events` Edge Function is ACTIVE at version 31.
- The scheduled ingestion/enrichment jobs remain staging-only.
- New migration files protect manual fields from feed ingestion; the enrichment worker also preserves manual field provenance and does not reapply lower-quality page values over those fields.
- Brabble.ai had 49 successful runs and 7 failed runs in the last 24 hours at the final check; six were single-record processing failures and one was a source timeout. The stored run metadata does not identify the failing record for those generic “Record processing failed” results. Hackalendar had 58 successful runs. The source is functional but degraded; monitor and repair the unresolved record-level failures rather than declaring it fully healthy.


### Brabble archived-event regression — fixed and replayed

The seven Brabble failures in the earlier 24-hour audit were not a random outage. The same stale source record caused the repeated single-record failures:
- Brabble record: `unstop-1837449`, “Zero-G Hacks — Free 72-Hour Online 3D CAD & Slicer Hackathon”.
- The event is correctly archived in staging with `event_end_at = 9 December 2026 02:00 UTC` and no active registration deadline.
- Brabble continued to send a stale registration deadline of 14 December 2026. This violated the database check `hackathons_registration_before_event_end`.
- Added explicit manual provenance for the archived event’s absent registration deadline. The ingestion guard now retains the null value instead of re-importing the stale date.
- A rollback-only replay of the exact discovered record passed. It preserved the archived event, end date, null deadline and manually enriched event description.
- Then a real staging refresh was triggered through the same `refresh-events` endpoint used by the 30-minute scheduled job. The Brabble run `ca5209f3-45a1-4fbf-b946-0ead925f81b2` **succeeded**: 430 records discovered, 365 updated, 0 failed, 65 routed to review; the source health returned to `healthy`. A second consecutive scheduled run (`57b418a2-8936-4114-85d0-091990eaedd2`) also succeeded with 430 discovered, 365 updated and 0 failed. The Zero-G discovered-source row changed from `error` to `imported`, while its hackathon remained archived.

This resolves the identified recurring Brabble record failure. It does not remove earlier failed run history; retain it for audit. Continue monitoring future runs.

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
