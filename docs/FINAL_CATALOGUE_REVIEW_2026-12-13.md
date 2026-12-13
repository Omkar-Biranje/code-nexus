# Code Nexus — final catalogue review and user-test gate
Date: 13 December 2026 (IST)
Target session: 14 December 2026

## Release decision

- Staging user testing: conditionally ready, after the manual tester checklist below.
- Production release: blocked.
- WhatsApp provider configuration: intentionally unchanged; real WhatsApp delivery is not enabled.
- PR #21 was merged on 13 December 2026 into `feature/hosted-event-registration-whatsapp` (merge commit `c0d60453eda9db83ee5853716aa494062908d2d4`). PR #20 remains open against `main`; do not merge it until production Supabase and Vercel environment separation are complete.

PR #21: https://github.com/Omkar-Biranje/code-nexus/pull/21
PR #20: https://github.com/Omkar-Biranje/code-nexus/pull/20
Staging preview for merged PR #21: https://code-nexus-j3rprdyey-hackmind1.vercel.app

## Automated validation inspected

The code head before the final documentation commit (`75853ed465c48cdcd84bd6caff7d3de2e50151c0`) had successful application, edge/database, browser UI and pinned-egress-proxy jobs. The documentation commit is `c87b277912539c16d231db7ce34c980c5dfd1ceb`; its fresh CI runs were still in progress at the time this file was updated. Do not treat queued/in-progress checks as passed.

The earlier failure was traced to a malformed regular expression in `supabase/functions/_shared/eventPageExtraction.ts` (line 204 at failing commit `c9d47992e638f11a37044f3c3a55ef9a10d5b58b`). That earlier run had 117 application tests passing and `npm audit` reporting zero vulnerabilities, but both lint and Deno check failed on the same parser error. Later PR #21 code checks completed successfully.

Automated browser coverage reported in the existing readiness record includes desktop/mobile navigation, Explore search, signup validation, password recovery screen, protected-route redirects, mobile menu and horizontal overflow. After PR #21 was merged into its intended feature branch, the merge commit preview reached READY. Application, build, browser and pinned-proxy checks passed; the edge/database job was still running at the last status query. A subsequent documentation-only commit on PR #20 started a fresh validation run. READY preview status and CI are not a substitute for a human checking all workflows on a real device.

## Staging catalogue snapshot

Live staging project: `code-nexus-staging` (`cdxrypnhpbklqxzjncso`).

Latest live recount after the four corrections:
- 577 total event rows: 194 published, 330 archived, 53 draft.
- 189 published records are verified and 5 published records remain pending.
- 185 records pass the reported public frontend visibility conditions (verified, verified registration destination, official event page, not cancelled and not expired).
- 186 published rows have no structured `event_start_at`; 185 have no structured `event_end_at`.
- 68 published rows have no prize amount and no meaningful prize description.
- 79 published rows have null or fewer than 40 characters of eligibility text. The earlier readiness report recorded 72; use the latest query's threshold-based count when reporting this metric.
- 1 published row has no registration deadline.
- No published row was missing an exact registration URL or official event URL in the query.
- 29 published rows have no entry fee. This can mean the organiser has not stated one; do not treat it automatically as an error.

Missing dates, prizes or entry fees must remain unknown when the organiser has not published them. Do not manufacture midnight timestamps, prizes or eligibility rules to fill empty database columns.

## Six staging records corrected from source pages

Manual source provenance was stored in `hackathon_enrichment.field_sources` using `manual_...` methods so later feed syncs can preserve the reviewed values.

### Hack On-Line
Official organiser page: https://www.hackon-line.co.in/
- Corrected registration cutoff to 30 January 2027, 11:59 PM IST.
- Added the 24-hour online sprint: 27 February 2027, 9:00 AM IST to 28 February 2027, 9:00 AM IST.
- Added problem release time (27 February, 8:45 AM IST), judging schedule, five tracks and solo/1–5-person participation.
- Added no-fee status and prize information up to ₹15,000.
- Updated verification from pending to verified and wrote a verification log.
- UTC timestamps saved: registration cutoff 2027-01-30 18:29Z; event start 2027-02-27 03:30Z; event end/submission 2027-02-28 03:30Z.

### HackNexus’27
Official event microsite: https://hacknexus-27.vercel.app/
- Corrected the total cash prizes to ₹22,500 (₹10,000 / ₹7,500 / ₹5,000).
- Added ₹599 per-person entry fee, 2–4 team size, Coimbatore venue, event dates (5–6 February 2027), event format and internship/mentor/meal details.
- Stored the published dates in the description; structured start/end timestamps remain null because the reviewed microsite did not publish exact kickoff/finish times.

### The Arcticathon
Event listing: https://unstop.com/hackathons/the-arcticathon-bidaya-1759619
- Corrected prize currency from INR to USD.
- Clarified that $100,000 is a shared domain-credit pool and each qualifying successful submission receives a $15 domain gift card; this is not a $100,000 individual prize.
- Added the solo school-student online format, project requirements, AI-tool restriction and submission method.
- Entry fee and event schedule remain unknown because the reviewed listing does not state them.

### CODEX Buildathon 2026
Event listing: https://unstop.com/hackathons/codex-buildathon-2026-xerox-1839978
- Expanded the event description, international eligibility and tracks.
- Clarified the ₹5,000 cash award split (₹3,000 winner and ₹2,000 first runner-up).
- Registration cutoff retained as 1 December 2027, 12:00 AM IST.
- Entry fee and event start/end timestamps remain unknown because the reviewed listing does not state them.

### IDEATHON – FutureX
Event listing: https://api.unstop.com/hackathons/ideathon-futurex-innovating-for-global-challenges-skill2career-1803074
- Removed the incorrect ₹1 cash prize. The listing describes certificates and internship opportunities, not a published cash prize.
- Added the event start of 19 December 2026, 12:30 PM IST.
- Added the 18 December 2026, 12:29 PM IST abstract submission/payment cutoff to the event description and enrichment metadata; it is not the final submission deadline field.
- Removed the assumed zero entry fee because the listing indicates a payment step but does not publish the amount.
- The listing shows a second earlier registration timestamp in addition to the 16 December 2026, 12:00 AM IST cutoff retained in the database. Confirm the operative deadline on the live registration page. No end time is published.

### Earth Hacks 2027
Official organiser page: https://earthhacks.dev/; registration listing: https://luma.com/g2b20h2b
- Corrected the start/end timestamps to 23 January 2027, 9:00 AM–8:30 PM Pacific Time (17:00Z–04:30Z next day).
- Corrected the location to San Francisco, California, with the exact venue explicitly marked TBA.
- Added free entry, solo or teams up to four, Luma host approval, and no-pre-building rule.
- A data integrity query found a registration deadline later than event start before this correction; after the update, zero published rows have registration deadlines after their structured event start.

## Ingestion pipeline health

Latest live source-run query:
- Brabble.ai: 54 runs in 24 hours, 47 succeeded, 7 failed. The failures occurred before the repeated fix-validation runs; the most recent five runs succeeded. Each recent run discovered 430 records and had zero record failures, with 65 routed to review.
- Hackalendar: 55 runs in 24 hours, all 55 succeeded. The latest run processed 3 records.
- There were no discovered-event rows in `error` status at the time of the audit.

The earlier Brabble failure cluster included single-record processing failures and one request timeout. Existing readiness notes identify the stale Zero-G Hacks registration-deadline regression and its fix. Keep the older failed run history for audit; do not count it as though it disappeared. After these six manual corrections, confirm one subsequent scheduled ingestion run still preserves the manual fields. At this audit point, the last successful Brabble run predates the manual catalogue corrections; manual provenance is present, but post-correction replay has not yet been observed.

## Existing Compare and matching interaction

The PR #21 Compare implementation already includes:
- comparison of up to four opportunities;
- best compatible profile recommendation;
- compatibility breakdown cards with explanatory signal labels;
- reweighted available signals instead of treating missing facts as mismatches;
- a differences-only quick decision matrix;
- remove controls and official event/registration links.

The profile compatibility weights shown in the interface are 45% skills, 25% interests/themes, 20% branch/year eligibility and 10% format/location. The interface correctly warns that this is a planning estimate, not an organiser eligibility decision or guarantee.

The repository contains `docs/FIGMA_PROTOTYPE_ADOPTION_2026-12-13.md`, which documents the selected prototype patterns. The connected Figma account is available, but no exact reference file URL/file key and node ID were present in the repository audit; therefore no claim is made that the current canvas was inspected directly.

## Staging user-test checklist — 14 December

Use the staging preview, not production. Use two separate non-admin student accounts and test with real inboxes.

1. Confirm staging Supabase Auth Site URL and redirect allowlist include the staging preview domain.
2. Configure staging custom SMTP or verify an email provider that can deliver to the testers' actual addresses. Built-in Supabase sender restrictions can block unrelated external addresses.
3. Sign up, confirm email, sign in/out, request password reset and set a new password.
4. Complete profile fields and verify optional fields, skill/interest tags, validation and persistence.
5. Explore: search, every filter, sort, bookmark/unbookmark, empty states, open/closed event handling and pagination/refresh.
6. Open event details and check dates/timezone, fee, eligibility, team size, prize wording, official source and registration destination. Try every external link.
7. Compare 2, 3 and 4 events; remove an event; toggle differences-only; review compatibility explanations; confirm an unknown signal does not become a false negative.
8. Team Finder: discover teams/students, inspect match explanation and skill gaps, create/join request, accept/decline invitations, confirm membership isolation.
9. Workspace: create/update/complete a task, add a comment, check announcement, notifications and read/unread state.
10. Check that one student's private profile/team/task data cannot be read or changed by the other account unless sharing/membership rules allow it.
11. Repeat critical screens and interactions on a real phone, not only a desktop browser resized to mobile width.
12. Tell testers WhatsApp notifications are not live. Do not promise a WhatsApp OTP/message.

Record screenshots, browser/device, test account role, steps, expected/actual result and severity for every issue. Retest each fix and repeat the failed scenario plus its neighbouring flow.

## Production release blockers

Vercel project environment metadata shows `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` currently scoped to Production, Preview and Development, with comments identifying them as staging-demo values.

The intended production Supabase project (`iwupkcprejgzqwgazgzf`) currently has:
- zero hackathon rows;
- zero Auth users;
- zero enabled ingestion sources.

Therefore, do not promote the staging-linked preview or point real users at this production backend yet. Before release:
1. Split Vercel environment variables by Production versus Preview/Development and point Production only at the intended production Supabase project.
2. Apply and verify the full migration sequence, RLS policies, required functions and storage configuration in production.
3. Configure production Auth Site URL/redirect URLs and custom SMTP; verify password/security settings.
4. Add/verify production ingestion source secrets and source schedules without copying staging secrets.
5. Decide how to seed/import the reviewed event catalogue and test it on production before public traffic.
6. Run production smoke checks for static assets/routes, auth redirects, public event reads, protected operations, Edge Function JWT/cron guards and ingestion health.
7. Complete the stacked PR merge sequence and only then promote a READY build.
8. Review Supabase warnings: leaked-password protection is disabled; RLS auth-function initplan and multiple-permissive-policy performance warnings remain; inspect SECURITY DEFINER RPC execution grants and verify every callable function enforces its intended role/ownership.

WhatsApp remains a separate go-live track requiring the owner's Meta Business sender/Phone Number ID/token/App Secret/webhook setup, approved Utility template and recipient consent. No WhatsApp provider settings were changed during this audit.

## Additional integrity checks

A live read-only query found zero published rows with missing titles, official event URLs, registration URLs or registration URL verification timestamps; zero duplicate published titles or official URLs; zero negative fee/prize values; zero event end times earlier than event starts; and zero registration deadlines later than event starts after the Earth Hacks correction. These checks do not prove that every external destination returns a successful HTTP response or that every event page has been manually reviewed.

The source-note text was also corrected to agree with staging reality: Brabble.ai and Hackalendar are both enabled and have successful scheduled runs. The notes now describe staging status and explicitly distinguish it from production setup. No source credentials, feed endpoints or enablement flags were changed.

## Local VS Code sync

From PowerShell in the project directory:

```powershell
git fetch origin
git switch feature/hosted-event-registration-whatsapp
git pull --ff-only origin feature/hosted-event-registration-whatsapp
npm ci
npm run lint
npm test
npm run build
```

The GitHub branch is the source of code changes. Staging Supabase record corrections are live database data, not automatically downloaded into VS Code as files.
