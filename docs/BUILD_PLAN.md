# CODE NEXUS — Build and Verification Plan

## Product direction locked

CODE NEXUS has two first-class event origins:

- **External:** automated discovery from permitted feeds/APIs and organiser submissions; verified link provenance; beginner explanation, readiness, matching and preparation; registration at the actual event host.
- **Hosted:** a full organiser portal for local and online events, with creation/moderation, Code Nexus registration, teams, announcements, submissions and judging.

Both origins share one public event directory and detail experience. Supabase is the application system of record. Google Apps Script remains a temporary discovery bridge until the Supabase ingestion pipeline is operational and verified.

## Current repository baseline

The active branch is `integration/phase5-code-nexus`. It contains a React + TypeScript + Vite frontend, Supabase migrations and Edge Functions, discovery automation in Google Apps Script, and local validation/tests documented in the repository history.

Do not assume a GitHub commit deploys a Supabase migration, Edge Function, Google Apps Script trigger, storage bucket or public website. Local and hosted environments must be checked separately.

## Step 1 — Product architecture and specification (completed in this change)

- Update architecture to define external vs hosted event origin.
- Clarify organiser website, official event page, registration destination and discovery source as separate links.
- Set Supabase as the single application data owner.
- Specify the beginner journey, matching/skill-gap experience and complete organiser event lifecycle.
- Define role and RLS requirements before building portal screens.

**Acceptance:** product documents agree on the two event types, link policy, system of record and organiser lifecycle.

## Step 2 — Event provenance and organiser foundation (next implementation slice)

- Add explicit event-origin and URL-provenance fields to `hackathons` while retaining legacy columns for a safe migration.
- Add organiser profiles and server-managed organiser memberships.
- Define a verified organiser onboarding/approval path and audit history.
- Add policy tests for external vs hosted events, official links vs discovery links, organiser ownership and privilege escalation.

**Acceptance:** a third-party discovery listing can never be labelled as an official registration link by default; organisers can manage only their own hosted-event drafts after server-side membership checks.

## Step 3 — Hosted event creation and moderation

- Organiser portal: profile, create event, edit draft, preview, submit for review and track moderation.
- Admin/moderator: verify organiser, request edits, approve/reject hosted event and record evidence.
- Event setup: dates/timezone, eligibility, format/location, team size, capacity/waitlist, fee/prizes, schedule, rules and registration questions.

**Acceptance:** organisers cannot self-approve or publish around moderation; public users see only published events.

## Step 4 — Code Nexus registration and teams

- Hosted-event registration with duplicate protection, deadlines, capacity and waitlist.
- Individual/team registration modes and participant registration status.
- Team creation, invites, join requests, membership approval and event team-size rules.
- Participant and organiser dashboards.

**Acceptance:** registration/team flows enforce event configuration under concurrency and RLS; users cannot join or read another event's private participant data.

## Step 5 — Announcements and project submissions

- Event-wide organiser announcements for registrants.
- Team or individual project drafts, repository/demo/deck URLs and restricted attachments.
- Submission deadline enforcement, submission history and organiser review queue.
- Notifications and participant status.

**Acceptance:** only authorised organisers can announce; only eligible participants can submit; private files are inaccessible outside authorised participants/organisers.

## Step 6 — Judging and results

- Judging criteria, weights, max scores and track configuration.
- Judge invitation/assignment and assigned-submission access.
- Criterion-level score entry, bounded scoring, private feedback and audit history.
- Organiser review and explicit results publication.

**Acceptance:** judges cannot see unassigned submissions; participants cannot see private scores/comments before results publish; scoring and result history are auditable.

## Step 7 — Beginner readiness, matching and skill-gap guidance

- Privacy-aware member skill, proficiency, interest, preferred-role and availability profile.
- Explainable event readiness checks and team complementarity.
- Skill coverage vs gaps, eligibility warnings and practical learning checklist.
- Teammate posts, invitations and join approvals.

**Acceptance:** every match includes reasons; missing data is visible and excluded from relevant score denominators; recommendations are advisory and do not invent skill claims.

## Step 8 — External discovery quality and migration

- Correct external event normalization so organiser website, official event page, registration URL and discovery URL are independent fields.
- Preserve provider attribution and source evidence.
- Prefer organiser-confirmed official event/registration destinations; show the third-party host honestly when the organiser uses one.
- Maintain a review queue for ambiguous or conflicting URLs.
- Move active feed ingestion to the Supabase Edge Function pipeline once approved-source egress is configured and tested; keep Google Apps Script read-only during transition.

**Acceptance:** link tests cover organiser-owned destination, official third-party event-host page, aggregator-only listing, unsafe URL and missing registration URL; every published external event has traceable provenance. Coverage is best-effort across permitted sources, never a promise to find literally every hackathon.

## Step 9 — Production readiness

- End-to-end tests, RLS tests, security review, accessibility/mobile QA and performance checks.
- Private storage configuration, backup/export plan, rate limits, abuse reporting, retention/deletion and incident runbook.
- Deploy migrations/functions, configure secrets and scheduled jobs, and verify a live health check.
- Review free-tier limits and monitor actual use.

**Acceptance:** no unresolved critical security issue; core journeys pass in the hosted environment; public claims match verified deployment state.

## Immediate owner action before the next code-test step

Do not run the old Google Apps Script `setupCodeNexus()` flow yet. Its current organizer form is only an event-suggestion intake queue, not the full organiser portal, and its spreadsheet is not the application database. Keep the sheet tab open if convenient, but do not paste/run the old script until the event-link semantics are revised. The next step is the additive Supabase schema and RLS migration, followed by local tests.
