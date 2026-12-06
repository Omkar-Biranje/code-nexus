# CODE NEXUS — Organiser Portal Blueprint

This blueprint is the implementation contract for the hosted-event portal. It complements `ARCHITECTURE.md` and `PRODUCT_SPEC.md`. It is not a claim that these tables or screens are already deployed.

## A. Event origin and URL fields

Extend the existing `public.hackathons` table additively:

| Field | Meaning |
|---|---|
| `event_origin` | `external` or `hosted` |
| `organizer_profile_id` | Required for hosted events; identifies the owning organiser |
| `created_by` | Authenticated owner who created the event |
| `organizer_website_url` | Organiser organisation website |
| `official_event_url` | Organiser-published event information page |
| `registration_url` | Exact registration destination |
| `discovery_source_url` | Listing/feed page where an external event was found |
| `registration_host_type` | `organizer_domain`, `official_event_platform`, `third_party_listing`, `code_nexus`, `unknown` |
| `registration_host_name` | Human-readable host name, when known |
| `registration_link_verified_at` | Time a moderator/organiser-confirmed destination was checked |
| `capacity` / `waitlist_enabled` | Hosted registration controls |

Keep existing `official_url` and `source_url` until all readers/writers are migrated. Backfill new fields as unverified candidates only. Never assume a legacy URL is the organiser's own website. A one-off source-specific audit is required before any URL can be marked verified.

## B. Organiser identity and membership

### `organizer_profiles`
Organisation or individual host profile: display name, organiser type, website, public description, contact channel, verification state, submitted/verified timestamps and created-by user.

Suggested verification states: `pending`, `verified`, `rejected`, `suspended`.

### `organizer_members`
Join table between organiser profile and `auth.users`: role (`owner`, `admin`, `editor`), membership state, invited-by and timestamps. Membership is granted through a trusted onboarding/RPC path, not by allowing users to insert arbitrary membership rows. A creator can submit an organiser profile for review but cannot mark it verified.

## C. Hosted event lifecycle

A hosted event belongs to one organiser profile. Event publication states should distinguish:
- `draft`: editable by authorised organiser members; private.
- `pending_review`: submitted to platform moderation.
- `published`: public detail page and registration according to dates/settings.
- `rejected`: moderation rejected; organiser sees the reason and can create a corrected submission.
- `archived`: read-only historical event.

The existing publication constraint must be replaced carefully in an additive migration. External event ingestion must not be able to create a hosted event or set an organiser owner.

## D. Registration and teams

### `event_registration_questions`
Event-defined questions with label, field type, options, required flag and display order. Keep question definitions public only when the event is published.

### `event_registrations`
One participant's registration for a hosted event: event ID, participant user ID, optional team ID, status (`registered`, `waitlisted`, `accepted`, `rejected`, `cancelled`, `withdrawn`), answers JSON, registered-at and audit timestamps. Unique active registration per participant/event. Do not store unnecessary government IDs, passwords, payment credentials or sensitive information.

### `event_teams`
Team within an event: event ID, name, description, captain/creator, status and timestamps. Team size is checked against the event configuration.

### `event_team_members`
Team/user relationship: captain/member role, invited/pending/active/rejected/left status, added-by and timestamps. Enforce one active event team per participant when the event's rules require it.

### `team_join_requests`
Participant request to join a team, with pending/accepted/rejected/cancelled state and decision actor/time. Enforce team/event consistency.

Registration capacity and team-size checks must run in a transaction or database RPC with row locking; a client-side count is not safe under simultaneous registrations.

## E. Announcements and notifications

### `event_announcements`
Event, organiser profile, author, title, body, draft/published status, published-at and timestamps. Only active organiser members with an appropriate role may create/publish. Participants can read published announcements only if they are registered/accepted or event settings explicitly make them public.

### `notifications`
User-targeted notification metadata (type, event/team references, read-at, created-at). Create notifications server-side from registration, invitation, announcement and judging workflows. Respect per-user notification preferences and do not expose one user's notifications to another.

## F. Project submissions

### `event_submissions`
Event, optional team, individual submitter when solo entries are allowed, title, abstract, repository URL, demo URL, presentation URL, attachment paths, status (`draft`, `submitted`, `withdrawn`), submitted-at, version and audit timestamps.

Invariants:
- Event must be hosted and published/active for a new submission.
- Submitter must be an active registered participant or active member of the submitted team.
- Team and event IDs must match.
- Only one active submission per allowed team/individual entry unless the organiser explicitly configures multiple submissions.
- Deadline enforcement is server-side. Any authorised deadline exception is audited.
- Files use private storage and scoped signed access, not public buckets.

## G. Judging and results

### `event_judges`
Event/judge relationship with invited/active/revoked state and assigned-by actor. A judge is not automatically an organiser admin.

### `judging_criteria`
Event, title, description, weight, maximum score, display order and active state. Validate positive weights/max score and a deliberate scoring configuration.

### `submission_scores`
Submission, judge, criterion, numeric score, private feedback and timestamps. Unique per submission/judge/criterion. Enforce score range and event/criterion/submission consistency in the database. Judges can write only for events to which they are actively assigned.

### `event_results`
Published ranking/result snapshot with event, submission/team, rank, publication actor/time and optional public note. Participants see results only after explicit publication. Private judge comments and unpublished scores remain restricted.

## H. Required authorization rules

Use RLS on every table plus narrow security-definer helper functions/RPCs where transaction boundaries are needed.

- Public: published event and organiser public fields only.
- Member: own profile, registrations, requests, notifications and own participant data.
- Participant: own registration; published announcements for eligible events; team resources only while an active member.
- Organiser: only events owned by an organiser profile where the user has an active membership; role determines whether they may edit events, manage participants, announce or configure judging.
- Judge: only assigned submissions and their own scores/feedback for active assignments.
- Moderator/admin: explicit protected membership only; privileged actions are audited.

Never accept `organizer_profile_id`, `created_by`, `judge_user_id`, `role`, `published_at` or result publication authority from the browser without server-side authorization. Prevent users from adding themselves to organiser_members or event_judges.

## I. Implementation order

1. Add event-origin and link-provenance columns; add organiser profile/membership foundation and authorization helpers.
2. Add registration questions and hosted-event registrations with transactional capacity/deadline checks.
3. Add teams, memberships and join requests.
4. Add announcements and notification delivery.
5. Add submissions and private storage policies.
6. Add judging criteria, judge assignment, score entry and result publication.
7. Build the portal UI against the stable database/API contracts.
8. Add end-to-end tests for owner isolation, participant isolation, deadline/capacity races, judge scope and unpublished-score confidentiality.

Build one vertical slice at a time. Do not build a decorative portal UI against demo arrays while the corresponding authorization and database workflows are absent.
