# Code Nexus — Launch plan for Tuesday, 8 December 2026

**Deadline:** Tuesday, 8 December 2026  
**Timezone:** Asia/Kolkata (IST)  
**Release target:** a verified, usable student platform—not a clickable mockup.  
**Scope rule:** discovery, teammate matching, skill-gap analysis, team formation, task management and in-app notifications remain in scope. WhatsApp delivery remains in scope as an integration target, subject to provider access, verification and consent requirements.

## 1. Product promise

Code Nexus connects the student journey:

**DISCOVER → UNDERSTAND → MATCH → TEAM → CLOSE SKILL GAPS → PLAN → BUILD → TRACK**

The 34-response survey reports 52.9% late hackathon discovery, 55.9% difficulty finding a suitable team, 50% difficulty finding the right skills, 64.7% need project ideas/problem-solving guidance and 73.5% report project-progress tracking difficulty at least sometimes. The sample is small and 79.4% first-semester students, so these are directional findings—not proof of universal adoption.

## 2. Required feature acceptance scope

### Discover
- Real sourced listings, provenance, verification/freshness state, accurate official event and registration destinations.
- Search and filters for skills/domain, mode, location, prize, team size, deadline and eligibility where source data exists.
- Details page with known facts, missing-data indicators, deadlines, save/compare and reminders.
- Never invent unknown facts, registration URLs or verification.

### Match and skill-gap analysis
- Real authenticated student profiles with skills, proficiency, interests, preferred roles, availability, education/branch/semester and optional links.
- Explicit opt-in discoverability and privacy controls.
- Explainable, deterministic matching using complementary skills, role fit, interests, availability and event eligibility; unknown dimensions are excluded and remaining weights re-normalized.
- Skill-gap report compares team required skills with actual member skills, identifies missing/under-covered skills and recommends actionable learning resources/roles. Clearly label suggestions as guidance, not proof of skill.

### Team formation
- Create team/project tied to a hackathon; define objective, required skills/roles and open positions.
- Discover teams, invite students and accept join requests.
- Accept/reject/cancel requests, assign roles, leave/remove member flows.
- Team leader/member permissions and strict team-scoped private workspace access.

### Project task manager
- Persisted team project task board: title, description, owner, priority, status, due date, comments and ordering.
- Create, assign, edit, move, complete and delete tasks.
- Progress and overdue/upcoming views derived from real tasks, not sample counters.
- Milestones and project resource links; task changes available to authorized teammates.

### Live notifications and WhatsApp
- Persisted in-app notifications for invites, join requests, accept/reject, task assignment/status changes and event deadlines.
- Supabase Realtime unread updates; notification preferences and read/unread management.
- WhatsApp connection for opt-in users with phone verification, consent/opt-out, template/rate-limit handling and delivery callback reconciliation.
- WhatsApp uses an approved Business API/provider and server-side secrets only. Do not claim delivery without provider confirmation.

### Beginner project guidance
- Curated/reviewed learning resources linked to skill gaps and event themes.
- Beginner-first explanations, actionable steps and optional mentoring extension later.
- Do not fabricate resource links or pretend AI has run when it hasn't.

### Release quality
- Supabase Auth, RLS and server-side validation on every private record.
- Mobile/desktop responsive, keyboard accessible and proper loading/empty/error/permission states.
- Automated unit, integration and RLS isolation tests.
- Staging smoke/E2E tests; production migration, rollback and deployment gates.
- No production secrets in frontend variables or Git.

## 3. Reference prototype

Reference UI: https://github.com/01010011S/CODE-NEXUS-v1.O

Use its navigation and interaction ideas: dashboard, discover/save/compare, team management, progress, task board, profile and notifications. Its reviewed version relies on mock event/user data and browser-persisted local state for core workflows. That is not acceptable for Code Nexus production; replace it with shared Supabase records and enforce permissions.

## 4. Current verified state — 5 December 2026

- Discovery ingestion/enrichment are deployed to Supabase staging; Brabble duplicate/slug-collision fixes passed a repeat run (425 discovered, 364 updated, 0 failures).
- Saved-hackathon Dashboard and Compare are implemented against live Supabase rows; Compare selection itself remains local to the browser.
- PR #3 on `automation/brabble-source-adapter` is still draft/unmerged. CI on latest release branch commit was green.
- Render staging static site is live at https://code-nexus-staging-preview.onrender.com using only the two public Supabase frontend variables. Configure Dashboard rewrite `/* → /index.html` (Rewrite) and directly test /explore, /dashboard and /compare.
- Student/team/task/notifications tables do not yet exist on staging. A first additive schema migration is under review on `feature/team-matching-collaboration`; it has not been applied.
- Team Finder and Project Workspace are currently placeholders; do not claim those routes are functional.
- No WhatsApp Business provider credentials, verified sender or phone-consent flow has been configured. Do not deploy a fake bot or store unverified phone details as verified.
- Production database and frontend have not been deployed. Keep production separate until release gates pass.

## 5. Execution sequence

### 5 Dec — Foundation and quality
1. Keep discovery healthy, preserve Brabble slug/idempotency fix and green CI.
2. Finish reviewing profile/skill/team/task/notification schema and RLS.
3. Add matching and skill-gap pure functions with tests.
4. Ensure new feature branch has CI coverage and keep the current staging baseline stable.

### 6 Dec — Profiles, matching and team formation
1. Apply reviewed additive schema to staging.
2. Profile create/edit and skills/proficiency persistence.
3. Explainable matching and skill-gap analysis.
4. Team discovery/create, required skills, invites/join requests and permission tests.
5. Realtime channel policy and private team data isolation.

### 7 Dec — Task board, notification workflow, release candidate
1. Shared task board backed by the new tables; task assignment/comments/status/due dates.
2. Persisted in-app notifications and live unread updates.
3. WhatsApp provider research/setup only if provider, sender verification, credentials and opt-in process exist.
4. Mobile/accessibility QA, migrations/RLS tests, production release review and rollback plan.

### 8 Dec — Deploy and verify
1. Deploy only passing release commits to staging/production.
2. Test real signup/login, Explore, Save, Compare, profile, match, team create/join, task assignment and notification flows.
3. Validate WhatsApp only if a real provider confirms it.
4. Capture the actual working demo. Unfinished integrations must be clearly described rather than hidden behind a fake simulation.

## 6. Non-negotiable definition of done

A feature is done only if its persistent data flow, access control, UI states and automated checks pass. The team and task workspace must be usable by more than one authenticated account; browser-local state is not shared collaboration. Match percentages must include explanations and be labelled rules-based unless a real model exists. WhatsApp must be opt-in and provider-confirmed.

If external provider approval blocks WhatsApp, report that blocker precisely while keeping the in-app notification system live. Do not postpone or pretend; finish every independent feature and deploy each verified increment.

## 7. Demo journey

Home → Explore/filter → event detail → signup/login → complete profile/skills → find compatible teammates → inspect match reasons and skill gaps → create/join team → assign project tasks → see realtime in-app notifications → show WhatsApp only if provider delivery is actually enabled.
