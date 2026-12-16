# Code Nexus — Deep Feature Validation Report

**Date:** 15 December 2026  
**Repository:** `Omkar-Biranje/code-nexus`  
**Review branch:** `fix/team-join-requests-and-discussion`  
**Pull request:** [#36 — Improve team join requests and task discussions](https://github.com/Omkar-Biranje/code-nexus/pull/36)  
**Production URL:** https://code-nexus-nu.vercel.app/  
**Production commit observed:** `018da81cd286bdcc45bbdd342b0044c9b516a7a5`  
**Review branch fixes added in this session:** `d7dcb9899c693b304ec42c4238d3f93acae31a3d`, `3f3375b521b910d4cfbf72b31f8f2ae12f30a3d1`, `4302f6a11d89381f5d90dc08184f7c18ffcdebc2`

## 1. Executive result

The project has useful automated coverage and a substantial pre-beta review, but it is not accurate to claim that every feature is 100% verified or that there are no drawbacks.

This review identified and patched one scoring defect in Compare: missing signals were previously removed from the denominator, allowing an incomplete profile to receive an inflated percentage. The calculation now keeps the original 45/25/20/10 weights and does not award points for unknown signals. The evidence-coverage percentage is shown separately. A regression test has been added for the reported scenario.

The account dropdown and dashboard workspace sidebar styling are present on the review branch: the menu has a defined surface, grouped sections, profile header, icon tiles, hover/active states and shadow; the workspace sidebar has a separate background, active states and responsive drawer. **These CSS changes are not in the currently served production commit.**

**Release recommendation: HOLD production promotion until the latest PR revision passes CI, a fresh preview is available, and the real-user/isolated-staging acceptance checks below are completed.**

## 2. Compare feature — defect and correction

### Previous behaviour

The scoring engine assigned weights of 45% skills, 25% interests, 20% structured eligibility and 10% format/location. It then divided by the sum of only the known signal weights. This rebalance could increase a score when high-weight data was missing.

### Correction committed to the review branch

- The numerator still uses the signal scores and their original weights.
- The denominator is fixed at 100; an unknown signal contributes no points.
- Confidence is retained as evidence coverage: the sum of weights for signals that have usable evidence.
- A score remains unavailable when neither skills nor interests can be compared, so online format alone cannot create a profile match.
- Compare cards now label evidence coverage separately and explain that unknown signals do not add points.

### Regression scenario

The existing deterministic unit-test fixture has:
- Skills: Python (proficiency 3), React (proficiency 2); event skill tags: Python, React and Docker.
- Interests: AI/ML and Web Development; event themes: AI/ML and Health.
- Matching branch/year eligibility and online format.

The expected baseline remains **57%** with **100%** evidence coverage. The same profile with its skills removed is now expected to receive **43%** with **55%** evidence coverage, rather than a higher rebalanced percentage. The test asserts the missing-skills score is lower than the full-profile score.

**Verification state:** source and regression test are committed to the PR branch. The latest GitHub Actions run completed successfully; see Section 9 for the exact run, test counts and boundaries.

### Compare interaction coverage already present on the review branch

The existing Chromium smoke script uses synthetic events and a mock Supabase API to cover:
- Add/remove Compare from Explore and persisted shortlist IDs.
- Accept four selected events and reject the fifth with a visible limit message.
- Render the populated board, matrix, compatibility cards and one best-match highlight.
- Remove an item, reload and verify the remaining shortlist.
- Clear the board and return to the empty state.
- Account for an empty board and profile/event loading errors.

This is a deterministic front-end simulation, not proof that every real Supabase account and production catalogue record behaves correctly. A real signed-in student's flow remains outstanding.

## 3. Account menu and dashboard navigation

The open review branch contains the visual changes for the account menu and dashboard sidebar.

**Account menu:** layered white/blue background, rounded border, soft shadow, profile header, Account/Workspace/Administration group labels, icon tiles, hover and current-route states, notification count, and admin-only entry guarded by the user's admin status.

**Dashboard sidebar:** distinct light gradient surface, border and shadow, workspace header, active navigation styling, collapse/expand control, saved collapse preference, and mobile drawer with Escape dismissal and focus restoration.

**Automated evidence available:** the existing mock-auth browser smoke checks the menu's background, radius and shadow; verifies expected links; checks that Admin operations is hidden for a non-admin; tests Escape/focus return; checks the sidebar surface and collapse/expand; and checks the mobile drawer.

**Production limitation:** production currently serves main commit `018da81`, while the account/sidebar CSS and improved navigation are on PR #36. The styling fix therefore needs review, CI and deployment before it appears on the public site. Admin visibility still needs a real authorised-admin test as well as a negative non-admin test.

## 4. Feature verification matrix

| Feature area | Automated/code evidence | Remaining real-world verification |
|---|---|---|
| Homepage and public navigation | Public-route and Chromium smoke coverage in the prior audit | Visual review on common browsers and actual devices |
| Explore / discovery | Search interaction, empty state, timeout and retry tests; approved Apps Script discovery tests | Real data filters, sort, pagination, freshness, duplicates and official registration URLs |
| Hackathon details | Detail route and listing data paths covered by code/browser checks | Verify a sample of current listings against organiser pages and eligibility text |
| Compare | Selection, cap, populated board, best match, matrix, remove/reload/clear simulated; score regression added | Latest CI; real signed-in profile; real listing quality; timezone/eligibility edge cases |
| Account dropdown | Mock-auth styling, grouping, admin gating, Escape and focus checks | Current production deployment and real admin-account test |
| Dashboard workspace | Desktop surface, active route, collapse/expand and mobile drawer smoke tests | Authenticated route-by-route and assistive-technology review |
| Signup / login / recovery | Client-side validation and screen-transition browser checks; 12-character UI minimum | Real confirmation/reset inbox delivery and successful full account journeys; server-side password policy |
| Profile and skills | Profile/skill query and form logic covered by code/unit tests | Real account edit/save/reload and skill CRUD |
| Saved events / registrations | Code and UI paths present | Real save/unsave, registration and persistence checks with a test account |
| Team finder / join requests | Unit, database/RLS and disposable multi-user CI coverage | Two separate real staging accounts: request, leader approve/reject, withdraw, visibility and notifications |
| Teams / tasks / comments | Unit/database paths and discussion UI covered in the prior CI audit | Real multi-user create/assign/update/comment and notification walkthrough |
| Notifications | Code and automated checks | Verify generation, delivery, unread/read state and inbox behaviour |
| Admin operations | Admin route and role guards; non-admin menu hiding simulated | Authorised admin session and negative direct-route/API access test |
| Event ingestion automation | Google Apps Script discovery tests pass in the prior audit | Monitor live source runs, source breakage, stale listings and official links |
| Legal / privacy / support | Terms and Privacy routes load in smoke checks | Confirm operator identity, jurisdiction, retention, deletion process, privacy contact and monitored support |
| WhatsApp | Not verified as a live feature | Provider credentials, sender approval, webhook and real delivery required |
| Accessibility / performance | Keyboard focus and mobile overflow assertions; prior build succeeded | Current Lighthouse, keyboard-only moderated test, NVDA/VoiceOver, real-device checks and bundle splitting |

## 5. Existing CI evidence versus latest changes

The prior audit recorded a successful GitHub workflow run **49608993510** on the tested application revision:
- Application tests, audit, lint and production build.
- Browser UI smoke.
- Edge Function and database/pgTAP checks.
- Pinned egress-proxy security checks.

That audit recorded 139/139 Vitest tests, 7/7 Google Apps Script discovery tests, successful lint/build, zero production dependency vulnerabilities, and a successful expanded Chromium mock-data run. The build emitted an advisory for a main JavaScript chunk of approximately 502 kB, slightly above the 500 kB warning threshold.

Those earlier results are supplemented by the latest successful run documented in Section 9, which includes the Compare regression fix. The Vercel deployment status is separate: a READY preview exists for an earlier PR revision, but the latest full PR head is still blocked from receiving its own preview by the Vercel daily build-rate limit (HTTP 402).

## 6. Deployment and environment safety

- The registered production alias `code-nexus-nu.vercel.app` maps to a READY production deployment on commit `018da81cd286bdcc45bbdd342b0044c9b516a7a5`.
- The newer PR #36 deployment is a preview (target is null) and must not be treated as production.
- PR #36 is open and unmerged.
- Main has a later production-smoke-only commit than the production alias; that deployment attempt encountered the Vercel build-rate-limit response.
- No production database rows, production user accounts, production environment variables, email-provider settings or live WhatsApp settings were changed in this review.
- The staging label has previously been found to point at a Production Vercel environment. Do **not** execute `supabase/seeds/pre_beta_team_workflow_staging.sql` until a separate Supabase project is verified as isolated from production.

## 7. Remaining work, prioritised

### P0 — required before production promotion
1. Obtain green GitHub Actions results for the latest PR head, including the new missing-signal regression test.
2. Obtain a fresh Vercel Preview for the PR head and confirm the built commit matches the reviewed branch.
3. Complete one real signed-in Compare flow using a disposable student account and genuine published events: select two and four events, verify the board and best match, exercise the fifth-item limit, remove, reload and clear.
4. Verify the staging Supabase project is separate from production before creating any test data.
5. Complete a two-account staging walkthrough for join requests, leader decisions, tasks, comments and notifications.
6. Test real signup confirmation and password-reset emails in separate test inboxes; confirm server-side password policy.
7. Reconcile Production and Preview Supabase URLs, migrations, Auth settings, Edge Functions, ingestion configuration and Vercel environment variables before any cutover.

### P1 — required before inviting external beta users
8. Verify the admin menu and protected admin paths with both admin and non-admin accounts.
9. Decide whether email-only authentication is acceptable or configure and verify OAuth.
10. Publish a monitored support contact, privacy contact, data-retention statement and user account-deletion process.
11. Complete operator/jurisdiction and legal/privacy review.
12. Confirm organiser registration links and eligibility details against a representative sample of live events.

### P2 — quality improvements
13. Run current Lighthouse tests and reduce/route-split the approximately 502 kB main bundle if it remains over the warning threshold.
14. Conduct keyboard-only and screen-reader testing.
15. Decide whether to sync the Compare shortlist between devices; it currently uses browser-local storage and is disclosed as such.
16. Keep communication scope clear: task comments are available; a separate team-wide chat is not implemented.

## 8. Release decision

**Code review branch: targeted Compare fix and styling work committed; latest CI pending. Production: do not promote yet. Public beta: HOLD.**

The goal should be reliable, explainable behaviour with explicit evidence—not a promise of “100% with no drawbacks.” Automated tests can cover defined cases, but real credentials, email delivery, external organisers, operator responsibilities, accessibility and production configuration still require direct acceptance checks.


## 9. Final CI result after this report was drafted

**Verified PR head:** `b98d796c2244d608623ff7fa99767007e2d4b3b9`  
**GitHub Actions run:** [49615314774 — CODE NEXUS source integration CI](https://github.com/Omkar-Biranje/code-nexus/actions/runs/49615314774)  
**Final result:** **SUCCESS** — all required jobs completed successfully.

| Job | Final result | Evidence |
|---|---|---|
| Application | **PASS** | 140/140 Vitest tests across 15 files; 7/7 discovery tests; dependency audit found 0 vulnerabilities; lint and TypeScript/Vite production build passed |
| Browser UI | **PASS** | Desktop/mobile Chromium flow completed; Compare selection/limit/populated board/best match/remove/reload/clear, account menu, dashboard sidebar, mobile drawer, Explore retry, auth form validation and protected routes passed |
| Edge and database | **PASS** | 51 Edge Function tests; fresh local Supabase migrations applied; 19 pgTAP SQL files / 351 tests passed; disposable 25-user workflow and isolation simulation passed |
| Pinned egress proxy | **PASS** | Proxy security tests, static analysis and container build passed |

The 25-user simulation reported `ok: true` and covered signup profile bootstrap, team creation/skills, invitations/acceptance, join requests/approvals, task assignment/status, comments/notifications, cross-account read/write isolation, and the consent-gated WhatsApp outbox.

The browser smoke explicitly reports that it **does not send confirmation/reset emails and does not sign in to real Supabase accounts**. Therefore a green browser job is still simulation evidence, not confirmation of real email delivery or real-student acceptance.

### Deployment status at final verification

- Production alias `code-nexus-nu.vercel.app` remains **READY** on main commit `018da81cd286bdcc45bbdd342b0044c9b516a7a5`; it does not contain these PR changes.
- A READY Vercel preview exists for PR commit `3f3375b521b910d4cfbf72b31f8f2ae12f30a3d1`, which includes the scoring-formula correction and regression test. Its deployment is a preview, not production.
- The latest full PR head `b98d796c2244d608623ff7fa99767007e2d4b3b9` did not receive a new READY Vercel deployment; its Vercel status points to the daily build-rate-limit response.
- PR #36 remains open and unmerged.

**Updated conclusion:** automated CI for the current application code is green. The remaining HOLD is now centred on the exact latest preview/deployment, real authenticated journeys, actual inbox delivery and the operator/privacy/accessibility gates—not on the current unit, browser-simulation, database or proxy CI jobs.


## 10. Follow-up correction — common branch-name aliases

After the successful run in Section 9, the Compare engine also received a focused branch-label correction:
- Common structured aliases now canonicalise for matching, including CSE / Computer Science, ECE / Electronics and Communication, EEE / Electrical and Electronics, ISE / Information Science, IT / Information Technology, AIML and AIDS.
- The mapping is curated and exact; the existing mixed-branch substring fallback is retained for combined rules.
- A regression test proves a CSE profile matches a Computer Science rule but remains ineligible for an Electronics and Communication-only rule.

**Latest application-code commit:** `476d5c59af4083d2a340f261d05eb5cad33ef38d`.

**Follow-up CI:** [49616257315 — source integration CI](https://github.com/Omkar-Biranje/code-nexus/actions/runs/49616257315) and [49616257322 — build](https://github.com/Omkar-Biranje/code-nexus/actions/runs/49616257322). Both completed successfully on application-code commit `476d5c59af4083d2a340f261d05eb5cad33ef38d`. The application job passed **141/141 tests across 15 files**, 7/7 discovery tests, zero dependency vulnerabilities, lint and TypeScript/Vite build. Browser UI and pinned egress-proxy jobs passed. The Edge/database job also passed **51 Edge Function tests**, **351 pgTAP tests across 19 SQL files**, and the **25-user collaboration/isolation simulation** (25 teams, invitations, approvals, tasks and comments; cross-account read/write isolation; WhatsApp outbox consent gating). All required jobs for this revision are green.

The later report-only commit does not alter application code. A fresh Vercel preview for application commit `476d5c59af4083d2a340f261d05eb5cad33ef38d` is still blocked by the Vercel build-rate-limit response. Production remains on main commit `018da81cd286bdcc45bbdd342b0044c9b516a7a5`.
