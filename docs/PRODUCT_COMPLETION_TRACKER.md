# Code Nexus — Full Product Completion Tracker

Last updated: 5 December 2026

## Product commitment

The 8 December 2026 target is the release target, not a reason to remove the differentiating product capabilities. Team matching, skill-gap analysis, team formation, collaborative task management, live notifications and a WhatsApp bot remain required parts of the product. A feature is complete only when its real data flow, permissions, error/loading states, and tests work. Never present mock/local-only behaviour as a live feature.

## Evidence from the student survey

The 34-response survey reports:
- 55.9% struggle to find a suitable team.
- 50% struggle to find the right skills.
- 64.7% need project ideas and problem-solving guidance.
- 73.5% experience project-progress tracking difficulty at least sometimes.
- 52.9% have missed a hackathon because they discovered it too late.

The survey recommends the connected journey: Discover → Match → Team → Plan → Track. Sample limitations (n=34; 79.4% first-semester students) must be disclosed when citing findings.

## Reference prototype review

Reference: https://github.com/01010011S/CODE-NEXUS-v1.O

The reference UI demonstrates Dashboard, hackathon discovery, saved events, event compare, team management, task tracking, profile, notifications, progress and settings. Its reviewed implementation uses a fixed demo login, mock hackathons, Zustand browser-persisted state, hard-coded demo profiles and local team/task/notification arrays. Its matching helper is a simple weighted calculation. These are useful interaction references, not production-ready implementations. Rebuild the workflows on Supabase Auth/Postgres/RLS/Realtime and real sourced event records. Do not copy its demo credentials, sample users, fake stats, or mock data into production.

## Full feature acceptance scope

### 1. Discover — existing foundation; continue hardening
- Real sourced hackathon listings, provenance, publication/verification states, freshness and expiry.
- Search and filters for skills/domain, mode, location, prize, team size, deadline and eligibility where source data exists.
- Details page with known facts, missing-data indicators, countdown/deadline, bookmark and clearly labelled official event and registration destinations.
- Reminders and saved opportunities.
- Never infer unknown eligibility, dates, prizes or registration URLs.

### 2. Match — required differentiator
- Authenticated student profiles with skills, proficiency/experience level, interests, availability, preferred role, college/branch/semester and links.
- Discoverable profiles with privacy controls and explicit opt-in.
- Matching based on complementary skills, interests, availability, role needs and hackathon eligibility.
- Explainable match breakdown; unknown fields are excluded and remaining weights re-normalized. Do not claim an AI score if it is only a deterministic rule.
- Skill-gap analysis compares the team's required skills with members' evidenced skills, identifies missing/under-covered skills, and suggests roles/resources. Label suggestions as guidance, not verified ability.

### 3. Team — required differentiator
- Create teams linked to a hackathon/project; define team goal, required roles, skills and open positions.
- Discover teams and invite/request to join.
- Accept/reject requests, membership and role management, leave/remove member flows.
- Enforce permissions: leaders manage team membership; members see only their team's private workspace.

### 4. Plan and Track — required differentiator
- Shared project/task board with task title, description, owner, priority, status, due date and comments.
- Create, assign, edit, move, complete and delete tasks with team-scoped authorization.
- Project progress derived from persisted tasks, not hardcoded/demo counters.
- Resource links, milestones and overdue/upcoming task views.
- Realtime updates for team task and membership changes where supported.

### 5. Notifications and WhatsApp — required final integration
- Persisted in-app notifications for invitations, join requests, acceptance, assignments, status changes and approaching deadlines.
- Live updates through Supabase Realtime, with unread state and notification preferences.
- WhatsApp bot for opt-in users: link/verify phone ownership, notification preferences, event/deadline alerts, team invites and task updates.
- Use an approved WhatsApp Business provider/API and server-side secrets; respect consent, templates, rate limits and opt-out. Never claim a WhatsApp message was sent unless the provider confirms it.
- Email/push channels may complement WhatsApp but must be real and explicitly configured.

### 6. Beginner project help
- Beginner-friendly project/coding resources and problem-solving guidance tied to actual skills and event requirements.
- Skill-gap guidance should produce actionable learning steps and reviewed links. Do not invent resources, claim learning completion, or imply generative AI has run when it has not.

### 7. Production readiness
- Auth, RLS and server-side validation for every private record.
- Responsive and accessible UI, loading/empty/error states, input validation and abuse/rate-limit protection.
- Automated tests for matching, skill gaps, team permissions, task workflows and notifications.
- Staging end-to-end tests, production migration review, rollback plan, deployment smoke tests and honest public status.

## Verified status at this update

- Discovery ingestion and enrichment are running in Supabase staging; the Brabble slug-collision regression was fixed and the repeat run completed without record errors.
- Saved-hackathon Dashboard and Compare flows are implemented against real Supabase data; Compare selection remains browser-local.
- GitHub Actions CI on the release branch head is green.
- Render staging static site is deployed at https://code-nexus-staging-preview.onrender.com, with only VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY configured. The successful static build is verified; Render SPA rewrite `/* → /index.html` and deep-route browser tests remain pending.
- The reference prototype's local demo data is not used in Code Nexus production.
- Team matching, student skill profiles, skill-gap analysis, team membership persistence, shared task persistence, realtime notifications and WhatsApp delivery are not yet verified as implemented. Do not label them complete.
- PR #3 remains draft and unmerged. Production remains untouched.
- Dedicated implementation branch created: `feature/team-matching-collaboration`.

## Execution order

1. Finish staging rewrite and browser verification for auth, discovery, saved items and compare.
2. Implement student profile schema/RLS and profile editing; then explainable matching and skill-gap analysis with tests.
3. Implement team creation, discovery, invites/join requests, roles and membership permissions.
4. Implement persisted collaborative tasks, project progress, milestones and realtime in-app notifications.
5. Integrate WhatsApp only after provider account, credentials, phone verification, consent and delivery callbacks are available.
6. Run complete end-to-end and security checks; merge/deploy only after release gates pass.

If an external dependency (for example WhatsApp Business approval/credentials) blocks production delivery, report the exact blocker and leave that integration visibly pending; do not replace it with a fake bot. Keep working on the remaining product and deploy the verified portions rather than silently removing scope.
