# Code Nexus — Pre-Beta Test Playbook and Seed Data

**Date:** 15 December 2026  
**Status:** Pre-public-beta. Do not announce beta until the release checklist at the end is complete.  
**Canonical production URL:** https://code-nexus-nu.vercel.app  
**Production Supabase ref:** `cdxrypnhpbklqxzjncso` (dashboard name: `code-nexus-staging`)  
**Staging / Preview Supabase ref:** `iwupkcprejgzqwgazgzf` (dashboard name: `code-nexus`)  

> **Environment safety:** Run test-account creation, seed scripts, SMTP setup and destructive test cases only against the staging ref `iwupkcprejgzqwgazgzf`. Never use the production ref `cdxrypnhpbklqxzjncso` for disposable testers.
**Team feature PR:** https://github.com/Omkar-Biranje/code-nexus/pull/36

## 1. Safety and environment gate

**Do not run the seed script against the database currently connected to production.** The Supabase project currently labelled `code-nexus-staging` is the project connected to the deployed application, not a separate disposable staging environment. The connected database already contains team data. Seeding the sample accounts, team, tasks, comments or synthetic event there would contaminate real application data.

Before using the fixtures:

1. Create or designate a separate disposable Supabase project for beta testing.
2. Configure the Vercel Preview environment with that project's URL and publishable key. Keep Production environment variables unchanged.
3. Add the Preview deployment hostname to the staging Auth redirect allow-list.
4. Create all four accounts through the Code Nexus `/signup` flow and confirm each account by clicking its real email link.
5. Only then run `supabase/seeds/pre_beta_team_workflow_staging.sql` in the **staging project's SQL editor**.

The seed file is a trusted-operator SQL script. It sets a transaction-local service-role claim so the database's team-membership guard permits deterministic fixture creation. It does not contain a service-role secret. Do not expose the SQL editor or privileged database credentials to applicants.

### Test accounts

Create the four accounts below through `/signup` only after confirming that each address is a mailbox you can access. Important: these four addresses have different local-parts before `+`, so they are not plus-address aliases of one shared inbox. To route all messages to one mailbox, replace them with four unique tags on the same base address (for example, `yourmail+leader-cnxtest@example.com`, `yourmail+applicant-cnxtest@example.com`, `yourmail+teammate-cnxtest@example.com`, and `yourmail+outsider-cnxtest@example.com`), confirm that your provider supports plus-addressing, and update the seed SQL email lookups to match before creating the accounts. Use a distinct, random, 12+ character password for each account and store it in a password manager. Do not commit passwords to Git.

| Alias | Email | Role |
|---|---|---|
| `leader@test` | `leader.test+cnx@gmail.com` | Creates/reviews the team |
| `applicant@test` | `applicant.test+cnx@gmail.com` | Sends a request and tests withdrawal |
| `teammate@test` | `teammate.test+cnx@gmail.com` | Joins after the applicant and comments |
| `outsider@test` | `outsider.test+cnx@gmail.com` | Checks public discoverability without membership |

The fixture script refuses to run if any alias is missing, unconfirmed or resolves to the same Auth user as another alias.

### What the fixture script creates

The current database schema differs from the original audit's example SQL. The correct objects are:

- `student_profiles` (not `profiles`)
- `team_projects` with `created_by`, `description`, `max_members`, `status`, and `visibility` (not `leader_id`, `summary`, `capacity`, `is_recruiting`, or `is_discoverable`)
- `project_tasks` with `created_by`, `owner_user_id`, `due_at`, `status`, and `priority` (not `tasks`, `owner_id`, or `due_date`)
- `user_notifications.target_path` (not `link`)

The script upserts four test profiles, one recruiting team, five skill requirements, three tasks and two task comments. It also creates one clearly labelled synthetic Explore fixture:
`SYNTHETIC QA FIXTURE — NOT A REAL EVENT`.

That event is marked verified/published **only** to exercise the staging public-discovery policy. Its source and registration links use `example.org`. Never import it into production or describe it as a real competition.

The script intentionally does **not** insert a pending join request or notification. Session B must submit the request through the real UI, which fires the database's `notify_team_join_request` trigger. Leader acceptance/decline calls the existing `respond_to_team_join_request` RPC, which already inserts the applicant's `join_accepted` / `join_rejected` notification. This keeps the walkthrough meaningful.

Task owners are left unassigned in the SQL fixture because the applicant and teammate are not yet active members at seed time. Assign them in the workspace after the corresponding membership has been accepted.

## 2. End-to-end browser playbook

Use a fresh browser profile for each account. Record PASS / FAIL / BLOCKED and save screenshots with test aliases (not personal inbox contents or private account details). Stop on a failed gate.

### Session A — leader

| Step | Action | Pass criteria |
|---|---|---|
| A1 | Open `/signup`, create the leader account | Signup submits; confirmation email arrives in the monitored test inbox |
| A2 | Click the confirmation link | Account is confirmed and the app returns to a signed-in page |
| A3 **[gate]** | Open `/explore` in a fresh profile | A terminal ready/empty state appears within 10 seconds |
| A4 **[gate]** | Open `/dashboard` | Dashboard shell and workspace sidebar are visible |
| A5 | Click every sidebar link | Each page loads; no blank page or 404 |
| A6 | Open `/teams` | Seeded Smart Campus Navigator is under recruiting teams / My teams |
| A6a | Use the Create a team form to create a second, throwaway team | UI-created team appears under My teams; leader membership is active |
| A7 | Open the seeded team's workspace | Team members, skill requirements, task board and Join requests panel load |

### Session B — applicant

| Step | Action | Pass criteria |
|---|---|---|
| B1 | Sign up and confirm the applicant account | Real confirmation email arrives and the account is confirmed |
| B2 | Open `/teams` | Smart Campus Navigator is discoverable |
| B3 | Enter a short introduction and request to join | Button changes to pending; success notice confirms submission; leader notification is created |
| B4 | Reload `/teams` and open **My requests** | Request remains Pending and displays its introduction and sent date |
| B5 | Exercise the duplicate-request path | A second concurrent request for the same team/applicant is rejected by the partial unique index; UI copy is “A join request is already pending for this team.” A normal second click may be disabled because the first request is pending; use a controlled test harness for the concurrent submit, not a manual database insert |
| B6 | Open `/dashboard` after acceptance (Session A continuation below) | Dashboard loads and shows available account/project data |
| B7 | Open `/tasks` after acceptance | Three fixture tasks appear with Done, In progress and To do statuses |
| B8 | On a separate fresh recruiting team, submit a request and withdraw it from **My requests** while pending | Request changes to Withdrawn and no longer appears as pending |
| B9 | Open a recruiting team card | Optional introduction textarea is visible; leader sees the submitted note in Join requests |

### Session A — review applicant request

| Step | Action | Pass criteria |
|---|---|---|
| A8 | Refresh workspace after B3 | One pending request from Diya Applicant is visible with the introduction note |
| A9 **[gate]** | Click Accept | Request leaves the pending list; applicant appears in active team members |
| A10 | Open leader `/notifications` | “New team join request” notification is present |
| A11 | Ask applicant to open `/notifications` | “Your join request was accepted” arrives within 5 seconds of the decision |

Repeat the review with Decline on a separate fresh team/request. Verify the applicant receives “Your join request was not accepted” and the request status displays Declined.

### Session C — teammate

| Step | Action | Pass criteria |
|---|---|---|
| C1 | Sign up and confirm teammate account | Confirmation email arrives |
| C2 | From teammate, request to join Smart Campus Navigator; leader accepts | Active member count increases and teammate appears in the workspace |
| C3 | Open “Prototype AR marker loader” | Both seeded task comments are visible |
| C4 | Add a third comment from the browser | Comment appears in the selected thread and the comment count increases |
| C5 | While the browser remains open, insert a fourth comment from the staging SQL editor | Realtime update appears without refreshing |
| C6 | Look for a team-wide chat/direct-message toolbar | There is no separate team chat. **PASS for documented scope** only when the workspace and Project Guides clearly explain that discussion is task-scoped and the task Discuss controls work |

### Session D — outsider and signed-out visitor

| Step | Action | Pass criteria |
|---|---|---|
| D1 | Sign in as outsider and open `/teams` | Recruiting team is visible, but outsider is not a member |
| D2 | Sign out and open `/dashboard` | URL redirects to `/login?next=%2Fdashboard` (or equivalent encoded path); notice says “Sign in to continue to your Dashboard.” |
| D3 | Repeat signed out for `/teams`, `/tasks`, `/profile`, `/skill-gaps` | Each preserves its own `next` destination and has route-specific sign-in copy |

## 3. Cross-session checks

| Check | Pass criteria | Current status |
|---|---|---|
| Explore cold-load twice | Two fresh-profile runs each reach a terminal state within 10 seconds | Previous main-branch smoke passed; rerun against the final preview |
| Homepage footer | Terms, Privacy, Project Guides and technical-issue link are present | Footer is already rendered by MainLayout |
| Footer/legal route checks | `/terms`, `/privacy`, `/project-guides` return successfully | Existing routes; rerun after deployment |
| Support | Footer link opens the public GitHub issue form | Present, but not a monitored/private support inbox |
| Signup consent | Required consent checkbox links to Terms and Privacy | Existing signup UI; rerun |
| Password reset | Real reset email arrives and link allows a 12+ character reset | Inbox test blocked until test accounts and SMTP are available |
| Confirmation resend | Resend action sends a real confirmation email | Inbox test blocked until test accounts and SMTP are available |
| Password minimum | Signup and reset forms reject fewer than 12 characters | Implemented in PR branch; confirm server-side Auth policy separately |
| Accessibility | NVDA/VoiceOver announces busy, error, request and comment status; keyboard can reach all controls | Manual review not performed |
| Lighthouse mobile | Home and Explore: Performance ≥80, Accessibility ≥90, SEO ≥90 | Must rerun against the final production build |
| Dashboard | Sidebar visible; all items load | Must verify signed-in |
| Privacy / account deletion | Contact, operator identity, jurisdiction, retention and deletion process are published | Owner/legal actions remain |

## 4. Current audit closure matrix

This reflects source/schema checks and the PR branch as of 15 December 2026. **A code change in PR #36 is not live until merged and deployed.**

| Ref | Finding | Status |
|---|---|---|
| D1 | Legacy `/build`, `/guides`, `/team-finder` routes | Redirects exist in source |
| D2 | Confirmation and reset email error copy | Generic user-facing mapping exists; real inbox still required |
| D3 | Explore indefinite spinner | Timeout/retry implementation and prior browser smoke exist; rerun final deployed browser suite |
| D4 | Terms / Privacy routes | Published routes exist |
| D5 / T2 / F3 | Route-specific protected redirects | RequireAuth preserves `next`; PR branch standardises copy for Dashboard, Team Finder, Tasks, Profile and Skill Gap Analysis |
| D6 / F12 | Infrastructure/developer wording | PR branch removes visible setup strings from app states; keep implementation details out of UI |
| D7 | 404 navigation | Updated 404 navigation exists |
| D8 / F7 | Homepage footer | Already rendered by MainLayout; not a current code gap |
| D9 / F17 | Custom cursor | `CursorFollower.tsx` exists but is not mounted by app routes/layout; CSS only hides the native pointer if its class is applied. The component itself gates activation to a fine hover pointer and disables for reduced motion. Browser smoke now asserts no custom cursor class/elements are active on the homepage |
| D10 | “No sample event/member data” developer copy | Exact quoted phrase not present in current source; configuration state now uses student-facing copy in PR branch |
| D11 / F13 | Verification freshness/source metadata | Event cards and details already show source and last-checked information |
| D12 / F14 | Beginner guide CTA | Homepage CTA already links to `/project-guides` |
| D14 / F8 | Strong password policy / OAuth | 12-character client-side minimum in PR branch; Google/GitHub OAuth remains unconfigured |
| D16 | OAuth | Owner must configure provider credentials/redirect URIs and then test a real sign-in |
| D17 | Dashboard sidebar | Component is implemented; signed-in full journey still unverified |
| D18 / F9 | Monitored support contact | Only public GitHub issue link exists; owner must provide a monitored contact |
| T1 / T7 / F2 | Team chat | No general team chat or direct messages. Workspace and guide now explicitly document task-level comments as the collaboration channel |
| T3 / F4 | Join-request introduction | 500-character optional message exists in PR branch, using existing DB column |
| T4 / F5 | Applicant request status and withdrawal | My requests view and pending withdrawal exist in PR branch |
| T5 / F6 | Decision notification | Existing private RPC inserts applicant accept/reject notifications; requires live browser confirmation |
| T6 / F1 | Two-student walkthrough | Not run; requires isolated staging, confirmed accounts and inbox access |
| T8 / F15 / F16 | Task comment affordance and announcements | Discuss button, counts and live comment announcements in PR branch |
| F10 | Account deletion | No self-service deletion or monitored request process; operator/legal decision required |
| F11 | Legal finalisation | Privacy page still states operator identity, contact, retention and deletion details must be finalised |
| F18 | Lighthouse re-run | Not run against latest production |
| F19 | Missing event detail fields | PR branch groups unavailable fields into collapsed summaries |
| F20 | Manual accessibility walkthrough | NVDA/VoiceOver and keyboard-only human review pending |
| F21 | Guides route / sitemap | `/guides` redirects to `/project-guides`; sitemap still needs external crawl verification |

## 5. Public-beta release gate

Public beta remains **HOLD** until every item below is demonstrated on a separate staging project and then on the intended production release:

- [ ] F1: Two-student browser walkthrough recorded with screenshots and notifications.
- [ ] F2: Task-comment-only communication model is visible and understood; no promise of team chat.
- [ ] F3: All protected routes preserve destination and show correct copy.
- [ ] F4–F5: Applicant note, request history and withdrawal pass.
- [ ] F6: Applicant receives accept and decline notifications.
- [ ] F7: Homepage footer legal and guide links work.
- [ ] F8: Google and GitHub OAuth work end-to-end (or product owner explicitly removes OAuth from beta scope).
- [ ] F9: Monitored support contact is published.
- [ ] F10: Account-deletion process is live.
- [ ] F11: Legal identity, jurisdiction, privacy contact, retention and deletion terms are approved.
- [ ] Explore cold load passes twice at ≤10 seconds.
- [ ] Signed-in dashboard sidebar and every item work.
- [ ] Real confirmation and password-reset emails are received.
- [ ] Lighthouse thresholds pass.
- [ ] NVDA/VoiceOver and keyboard-only walkthrough recorded.
- [ ] Signup consent links to Terms and Privacy.
- [ ] No user-facing configuration error exposes database/provider setup instructions.

## 6. Evidence and limitations for this audit

- The current application branch includes implementation work in PR #36; it is not merged into `main`.
- Main branch remains the production release baseline until PR merge and a successful production deployment.
- The previous Vercel preview API attempt was blocked by the account's daily deployment API limit (HTTP 402). Do not use an older preview as evidence for the latest code.
- GitHub Actions on PR #36 commit `1c408d9c8997e33360f27cda65067b67fc1ff02d` passed: application tests, dependency audit, lint/build/TypeScript, browser UI, proxy security, Edge Function checks, fresh database migrations/pgTAP, 25-user collaboration/isolation simulation, and clean shutdown of the isolated CI database.
- The Chromium browser smoke passed homepage/footer/legal links, Project Guides communication scope, Explore cold-load (0.45s on the deterministic CI fixture), stalled Explore timeout (8.41s) and retry, signup validation, password visibility, recovery view, five protected-route redirects, mobile menu/navigation and no horizontal overflow. These are automated CI checks, not human account-based acceptance tests.
- A preview for the exact latest commit is not available. Vercel's deployment API previously returned HTTP 402 for its daily deployment limit; older branch previews do not represent this revision. Production remains on main because PR #36 is open and unmerged.
- No sample accounts, synthetic team, task, comment, notification or synthetic event have been inserted into the production-connected Supabase database. The staging seed SQL is committed but has not been run.
- No real inbox test, two-student walkthrough, OAuth test, manual screen-reader/keyboard test, or fresh production Lighthouse result is claimed.

**Verdict:** Code Nexus remains pre-public-beta. The work in PR #36 closes meaningful code and UX gaps, but external configuration, authenticated end-to-end evidence, legal/support ownership and final deployment verification remain release gates.
