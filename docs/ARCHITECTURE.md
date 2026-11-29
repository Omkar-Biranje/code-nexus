# CODE NEXUS — Architecture and Security

## 1. Product architecture decision

CODE NEXUS supports two event origins in one event directory:

- `external`: events discovered from permitted third-party sources or submitted by organisers. CODE NEXUS owns the discovery, explanation, matching, planning and tracking experience. Registration is completed at the event's verified official destination.
- `hosted`: events created and run inside CODE NEXUS by approved organisers. Registration, teams, announcements, submissions and judging happen on the platform.

Both event types use the same public event detail experience and core event fields. Hosted-only operations are enabled only for hosted events. Do not create two disconnected event directories.

The platform promise is beginner-first: **DISCOVER → UNDERSTAND → CHECK READINESS → FIND TEAMMATES → CLOSE SKILL GAPS → BUILD → REGISTER / SUBMIT → TRACK**.

## 2. Implemented technology baseline

The active implementation branch uses:

- Frontend: React + TypeScript + Vite, Tailwind CSS, React Router and lucide-react.
- Backend / system of record: Supabase PostgreSQL, Auth, Storage and Edge Functions.
- Database changes: version-controlled additive SQL migrations under `supabase/migrations`.
- Discovery prototype: Google Apps Script + Google Sheets, with bounded public feeds and a read-only JSON/JSONP feed.
- Source control: GitHub repository `Omkar-Biranje/code-nexus`.

The repository contains a Supabase schema and ingestion implementation. Local validation and a hosted deployment are separate states: do not describe Supabase migrations, Edge Functions, scheduled jobs, storage buckets or the public website as deployed until each is explicitly deployed and verified.

Google Apps Script is a temporary discovery bridge/prototype. It must not become the owner of user accounts, event registrations, teams, announcements, submissions or judging. The long-term ingestion system writes validated records to Supabase through server-side functions. Keep the Apps Script endpoint read-only and retire it only after the Supabase feed is live and verified.

Do not introduce Bolt Cloud as a second database or silently move the project to a different provider. Supabase is the selected backend for this implementation branch. Keep the domain model portable and use free-tier resources carefully; no unlimited capacity or uptime is promised.

## 3. Event domain and link semantics

Use one canonical `hackathons` record with an explicit `event_origin` value (`external` or `hosted`).

Keep these URL concepts distinct:

- `organizer_website_url`: the organiser organisation's own home page.
- `official_event_url`: the official event information page selected or published by the organiser.
- `registration_url`: the exact place a participant must register.
- `discovery_source_url`: the page/feed record through which the event was discovered.
- `registration_host_type` and `registration_host_name`: whether registration is on the organiser's domain, an event platform, a third-party listing provider, Code Nexus, or unknown.

The existing `official_url` and `source_url` columns are legacy fields. Preserve them during migration and map their meaning carefully; do not silently reinterpret a discovery listing as an official organiser destination.

External event CTA rules:
1. Prefer a verified organiser-published event page and its explicit registration link.
2. A third-party platform can be the genuine official event/registration host when the organiser has chosen to run the event there. Label it, for example, `Official event page hosted on Devpost` or `Registration hosted by Unstop`.
3. If only a discovery listing is known, show `View discovery listing on [source]`; do not label it as the organiser's official page or as a verified registration link.
4. Do not fabricate, guess, scrape around access controls, or auto-promote unverified URLs.
5. Show provenance, verification status and last-checked time. Preserve link history when a moderator changes a destination.

Hosted event CTA rules:
- The internal CODE NEXUS event page is the canonical event page.
- Registration is handled by the Code Nexus registration flow.
- Do not send participants to an unrelated aggregator page for hosted events.

## 4. Core modules

### Public discovery
Landing page, Explore, search, filters, event details, organiser directory, help/how-it-works, report event and legal/accessibility pages. Public users can read only published, non-expired event fields.

### Beginner guidance
Event details must explain, in plain language, what the event is about, who can join, eligibility, event format, time commitment when known, team size, skills, deadlines, prizes and what must be submitted. Unknown facts remain explicitly unknown. Beginner suitability must be grounded in organiser/source evidence, not inferred from a title.

### Member workspace
Authentication, privacy-aware profile, skills and proficiency, interests, preferred roles, availability/timezone, saved events, comparisons, registrations, team invitations, joined teams, projects, tasks, milestones and notifications.

### Matching and skill-gap guidance
Explain matches instead of presenting an unexplained percentage. Show:
- skill coverage: required skills the member/team already covers;
- skill gaps: requirements not yet covered;
- role complementarity: e.g. frontend, backend, AI/data, design, research or pitch;
- stated interests, availability and timezone overlap;
- eligibility conflicts and missing profile information.

Unknown fields are excluded from score denominators and disclosed. Matching is advisory. A skill-gap plan should recommend concrete learning tasks/resources tied to the event requirements; do not claim an AI-generated plan is live until it is actually implemented and tested.

### Organiser portal
Approved organisers get a separate dashboard to:
- create and edit hosted events, save drafts and submit for moderation;
- manage event details, dates, eligibility, rules, schedule, location, team size, registration questions and participant capacity;
- view/export registrations and manage waitlists/status;
- create/manage teams and participant membership where event rules allow;
- publish announcements and notify registered participants;
- view and manage project submissions;
- configure judging criteria, assign judges, record scores and publish results.

An organiser account and each organiser membership require server-verified authorization. A normal user cannot promote themselves to organiser, moderator or judge by changing client data.

### Moderation and operations
Admin/moderator queues cover external event evidence, organiser verification, hosted-event approval, reports, duplicates, changes, source health, ingestion logs and audit history. Privileged actions must be auditable.

## 5. Planned data domains

Existing foundation tables include `hackathons`, `ingestion_sources`, `ingestion_runs`, `discovered_events`, `event_source_history`, `event_verification_logs` and `saved_hackathons`.

Add these domains through additive migrations (exact table names are documented in the product spec and portal blueprint):

- Organisers: `organizer_profiles`, `organizer_members`.
- Registrations and teams: `event_registrations`, `event_teams`, `event_team_members`, `team_join_requests`.
- Communication: `event_announcements`, `notifications`.
- Submissions: `event_submissions`, with private storage for restricted files.
- Judging: `event_judges`, `judging_criteria`, `submission_scores`, and published result records.
- Member readiness: `member_skills`, skill proficiency/evidence, interests, preferred roles and availability.
- Audit and link provenance: explicit event URL fields and append-only verification/link-change history.

External events may use the team/matching workspace, but platform registration, announcements, submission and judging workflows are only available when the organiser runs the event on CODE NEXUS or explicitly configures a supported hosted workflow.

## 6. Security and access control

Enable and test row-level security on every client-exposed table.

- Public/anonymous users read only approved public event and organiser fields.
- Members can manage their own profile, saved items, registrations and membership requests.
- Participants can read private event workspaces only when registered or accepted into the relevant team, according to event settings.
- Team resources require active membership and the appropriate team role.
- Organiser members can operate only on events owned by their organiser profile and only within their membership role.
- Assigned judges can read only their assigned submissions and submit scores within configured criteria.
- Participants cannot read private judge notes/scores before the organiser publishes results.
- Moderation/admin authority is checked from protected database records or trusted server claims, never a client-supplied role field.
- No self-promotion, broad public write policies or service-role keys in browser code.
- Use private storage buckets and scoped signed URLs for non-public submission files. Validate content type, size and authorization server-side.

Use security-definer functions only when necessary, with a fixed search_path, narrow grants and explicit authorization checks. Review policies for cross-event access and role escalation.

## 7. Data integrity and event lifecycle

- UUID primary keys and foreign keys; check constraints for date and team-size ranges.
- Use UTC instants plus an IANA timezone for event-local presentation.
- Keep registration deadline, submission deadline, event start and event end separate.
- Keep ISO currency/country identifiers where known; unknown values are NULL.
- Distinguish event origin from verification and publication state.
- External source discoveries begin as untrusted candidates and are promoted only under the source policy and moderation rules.
- Hosted events follow draft → pending review → published → archived/rejected lifecycle.
- Do not delete historical source evidence when an event is updated or archived.
- Use idempotency keys/unique constraints for ingestion, registrations, team membership and scores.

## 8. Discovery and ingestion architecture

Use only permitted feeds/APIs, RSS/Atom, organiser submissions, public pages where automated access is permitted, and moderator-entered sources. Respect each provider's terms, rate limits, robots directives and authentication rules. Never bypass login, CAPTCHA or paywalls.

Ingestion flow:
1. Fetch an approved endpoint server-side with timeout, response-size, content-type and redirect controls.
2. Preserve the original discovery record and raw evidence.
3. Normalize fields and separately identify organiser, official event, registration and discovery URLs.
4. Validate URL schemes/hosts and reject unsafe destinations.
5. Deduplicate by stable source identity and canonical event identity; do not merge solely on title.
6. Store source provenance and material field/link conflicts.
7. Send low-confidence or ambiguous records to moderation.
8. Publish only records that meet explicit validation/policy rules; refresh freshness and expiry state.

No single source covers every hackathon. Coverage is multi-source and best-effort, not a guarantee that every Indian or international event will be found. Show source attribution, last-checked time and coverage limitations. Add organiser-submitted events and a report/correction workflow to improve coverage.

## 9. External service and secret handling

Never expose Supabase service-role keys, model keys, OAuth refresh tokens or admin secrets to client code. Store server secrets in Supabase Edge Function secrets or Apps Script Script Properties. Do not commit `.env` files. Request the minimum OAuth scopes needed. Do not collect passwords, OTPs, recovery codes or API keys in chat.

## 10. Testing and release gates

Test:
- public vs private RLS access and cross-user/cross-event isolation;
- organiser membership and privilege escalation;
- event lifecycle and URL-role/link-label correctness;
- external aggregator listing vs official organiser page vs official registration host;
- registration limits, duplicate registration, cancellations and waitlists;
- team size, invitations, join requests and race conditions;
- announcement visibility;
- submission ownership, deadlines, file access and versioning;
- judge assignment, score bounds, score confidentiality and result publication;
- ingestion URL safety, provenance, deduplication, source conflicts and expiry;
- timezone boundaries, unknown facts, keyboard navigation, contrast, labels and reduced motion.

A migration passing locally does not mean it is deployed to the hosted Supabase project. A successful GitHub commit does not create cloud resources or install triggers. Verify each environment separately.
