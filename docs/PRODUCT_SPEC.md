# CODE NEXUS — Product Specification

## 1. Product promise

CODE NEXUS helps beginners and experienced builders discover hackathons, understand what participation requires, build a compatible team, close skill gaps, prepare a project and complete registration/submission.

**Journey:** DISCOVER → UNDERSTAND → CHECK READINESS → FIND TEAMMATES → CLOSE SKILL GAPS → PLAN → BUILD → REGISTER / SUBMIT → TRACK.

There are two event types in one directory:

1. **External hackathons:** found through permitted feeds/APIs, organiser submissions or reviewed sources. CODE NEXUS provides discovery, beginner guidance, readiness, team matching and preparation, then links to the actual official registration destination.
2. **CODE NEXUS-hosted hackathons:** created by approved local or online organisers and managed end-to-end on CODE NEXUS, including registration, teams, announcements, submissions and judging.

## 2. Roles

- Visitor: browse published public events and event guidance.
- Member/participant: profile, saved events, readiness, teammate matching, registrations, teams and submissions.
- Organiser owner/admin/editor: create and manage events belonging to an approved organiser profile, according to granted membership permissions.
- Judge: view assigned submissions and score against approved criteria.
- Moderator: review event submissions, evidence, source conflicts, organiser verification and reports.
- Administrator: manage privileged roles, source integrations, platform configuration and audit records.

A user can hold more than one role, but every privileged action must be authorized server-side. Signup never grants organiser, judge, moderator or admin access automatically.

## 3. Public website and navigation

Responsive landing page, Explore, event detail, How it works, organiser directory, report event, About, Contact, Privacy, Terms, Accessibility and not-found/error pages.

Primary navigation should distinguish participant and organiser tasks without making the product confusing:
- Explore hackathons
- Find teammates
- My workspace
- Host a hackathon

Include SEO metadata, canonical URLs, sitemap and robots configuration. Show loading, empty, error, offline and permission states. No inert controls or fake production metrics.

## 4. Event model and link policy

Every event has an internal CODE NEXUS detail page and an explicit origin: `external` or `hosted`.

Store these destinations separately:
- **Organiser website:** the organisation's own website.
- **Official event page:** the event information page published/selected by its organiser.
- **Registration URL:** the exact page/form where a participant registers.
- **Discovery source URL:** the listing/feed page that helped CODE NEXUS discover the event.
- **Registration host:** organiser domain, official event platform, third-party listing provider, CODE NEXUS, or unknown.

The legacy `official_url` and `source_url` columns must be migrated carefully; do not infer their precise meaning without examining the source record.

External CTA labels must be accurate:
- When the organiser has an event page on a third-party platform, label it as the official event/registration page hosted on that platform.
- When only an aggregator/discovery listing is available, label the link as a discovery listing, not an official organiser link or verified registration destination.
- Never invent a URL or silently promote an aggregator listing into a registration URL.
- Preserve source attribution, verification status and last-checked time.

For CODE NEXUS-hosted events, the Code Nexus event page and Code Nexus registration form are canonical. Do not send participants to an unrelated listing website.

## 5. External hackathon discovery

Search, filters, sorting, pagination and shareable filter state. Filters:
- skills, interests, themes, tracks, technologies and difficulty where explicitly stated;
- online/offline/hybrid, country, city, venue and remote eligibility;
- registration, submission and event dates;
- team size and participation mode;
- age, student status, education level, branch/discipline, institution and residency where stated;
- entry fee and currency; prize amount and currency;
- organiser, event origin, source, freshness and verification status.

Event details must preserve official source, discovery source, organiser website, official event page and registration destination as distinct values.

No crawler can guarantee every hackathon worldwide. Use multiple permitted sources, source attribution, freshness indicators, organiser submissions and a report/correction route. Never bypass access controls or source terms.

## 6. Beginner-first event detail

Use simple language to answer:
- What is this event about?
- Who can participate? What eligibility rules apply?
- Is it online, in person or hybrid?
- What is the team-size requirement?
- What skills or tools are explicitly required or recommended?
- What dates and deadlines matter?
- Is there a fee or prize?
- What must participants build and submit?
- Where does registration happen?

Show a beginner-friendly label only when supported by organiser/source evidence. Otherwise display `Beginner suitability not confirmed`. Unknown facts are shown as unknown, not guessed.

Provide a clear action for each event origin:
- External: `View official event page`, `Register on [host]` or `View discovery listing`, depending on which destination is verified.
- Hosted: `Register on CODE NEXUS`.

## 7. Organiser portal — full event lifecycle

An approved organiser can create hosted events through a guided portal.

### Event creation and publishing
- Organiser profile, identity/website and verification status.
- Event title, short summary, full description, theme/tracks and poster/banner.
- Online/offline/hybrid mode, country, city/venue or meeting instructions.
- Registration open/close dates, event start/end and submission deadline, each with timezone.
- Eligibility, branches/years/age/residency rules, required experience and beginner guidance.
- Team-size minimum/maximum, participation type, capacity and waitlist setting.
- Entry fee/currency, prizes, schedule, rules, judging plan and contact channel.
- Custom registration questions with field type, required status and privacy purpose.
- Draft preview, submit for moderation, edit request/review history, publish, pause registration and archive.

Hosted event lifecycle: draft → pending review → published → registration open/closed → event active → submissions closed → judging → results published → archived. Moderation may request edits or reject a submission. Organisers cannot approve their own organiser verification or bypass platform moderation.

### Registration management
- A participant registers on the CODE NEXUS event page.
- Support individual registration and team registration according to event settings.
- Validate eligibility questions, capacity and deadline server-side.
- Prevent duplicate active registrations and handle cancellation, waitlist, acceptance and rejection.
- Participant can view registration status and permitted event updates.
- Organisers can search/filter registrations and export only authorised fields.
- Collect only data required to run the event; document retention and deletion.

### Teams
- Participants can create a team or request to join one.
- Team size must respect the event's configured limits.
- Team owner/captain can invite members, accept/reject join requests and manage team details.
- Event settings decide whether members can join after registration closes.
- Prevent a participant from joining conflicting teams where the event requires one team per participant.
- Team membership changes are auditable.

### Announcements
- Organisers can publish event-wide announcements to registered participants.
- Support announcement title/body, publish time and optional pinned status.
- Notifications are generated from server-side events and respect user preferences.
- Only authorised organiser members can create/edit announcements; edits are auditable.

### Project submissions
- Teams (or individuals where allowed) can create a draft submission.
- Capture project title, abstract/description, repository URL, demo URL, presentation/deck URL and permitted file attachments.
- Allow draft saving and submission updates until the configured deadline.
- Record who submitted and when; prevent post-deadline changes unless an authorised organiser reopens the submission.
- Use private storage and signed links for restricted files.
- Organisers can track missing and received submissions.

### Judging and results
- Organisers define judging criteria, descriptions, weights and maximum scores.
- Organisers assign approved judge accounts to submissions or tracks.
- Judges see only assigned submissions and relevant criteria.
- Store criterion-level scores and private judge feedback with bounds enforced server-side.
- Prevent duplicate/conflicting scores unless a deliberate revision workflow is enabled.
- Organisers review results and explicitly publish them.
- Participants see results only after publication; private judge notes remain private.
- Maintain a score/audit history for corrections.

## 8. Member profile, readiness and dashboard

Onboarding can collect country, timezone, education/branch, skills, proficiency, interests, preferred roles, experience, availability and collaboration preferences. Explain why each field improves recommendations and provide privacy controls.

Dashboard includes saved events, comparisons, registrations, teammate requests, invitations, teams, projects, tasks, announcements, notifications and submission status.

## 9. Matching and skill-gap analysis

Member can ask to find teammates for a selected event or post an open team request.

Match factors and explanations:
- **Skill coverage:** required skills already covered by the member/team.
- **Skill gaps:** required skills not yet covered or proficiency below the stated level.
- **Role complementarity:** frontend, backend, AI/data, design, research, hardware, pitch and other relevant roles.
- **Interests and event theme fit.**
- **Availability and timezone overlap.**
- **Experience preference and collaboration format.**
- **Eligibility checks**, with any conflict shown clearly.

No opaque match percentage without a reason breakdown. Unknown profile/event facts are excluded from the score denominator and disclosed. Avoid implying that a lower score means a person is unsuitable. Matching is advisory; users decide who joins.

Skill-gap guidance should return an actionable checklist: skill to learn, why it matters for this event, suggested level, estimated effort when supported, and reviewed learning resources. Do not create fake AI recommendations or claim training is complete. A static rules-based version can be implemented before any AI integration.

## 10. Team workspace

Private team workspace with role-based membership, project overview, milestones, task board, comments, repository/demo links, files and event-specific submission checklist. Enforce active membership for every read/write. Provide leave/remove/report/block flows and prevent unauthorised access to private team work.

## 11. Admin and moderation

Queues for:
- external event evidence, URL role/link conflicts, duplicates and stale events;
- organiser profile verification and organiser membership;
- hosted-event approval, policy review and requested edits;
- reports, event corrections, cancellations and archive requests;
- ingestion sources, runs, source health and extraction failures.

Log privileged actions and preserve the evidence that supported the decision.

## 12. Data and privacy requirements

Unknown values remain NULL. Preserve UTC instants and event timezone. Distinguish event origin, verification state and publication state. Use UUID keys, foreign keys, constraints, indexes and idempotency rules.

Apply row-level security on every client-exposed private table. Role checks run on the server/database. No service-role key in client code. Storage permissions follow event/team membership. Registration exports and organiser access are scoped to the organiser's own events. Minimise personal data and provide a retention/deletion process.

## 13. Analytics and future business model

Analytics derive from real database rows and show their time window. Do not show demo counts as production metrics. Potential future revenue hypotheses include organiser tools, sponsored listings and partnerships; these are not commitments and require separate owner approval and legal/payment review.

## 14. Design direction

Premium calm global SaaS aesthetic: off-white surfaces, restrained blue/indigo, soft greys, strong typography, whitespace, mobile-first responsive layouts, 44px touch targets, keyboard accessibility, visible focus, WCAG AA-minded contrast, subtle motion and reduced-motion support. Avoid heavy 3D effects that slow the beginner journey.

## 15. Quality gates

Test link labels/targets for each link type; public/private event reads; organiser ownership; registration capacity/deadlines; duplicate registration; team size and membership; announcement access; submission deadlines and file access; judge assignment/score bounds/confidentiality; RLS isolation; ingestion provenance; timezone boundaries; keyboard navigation and mobile layouts.

Every feature must have loading, empty, error, success and permission states where relevant. No fake live data, broken links or inert buttons.
