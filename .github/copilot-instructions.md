# Code Nexus — Copilot instructions

## Mission and non-negotiable scope
Build and release the real Code Nexus platform: **Discover → Match → Team → Close Skill Gaps → Plan → Build → Track**. Do not reduce the product to a hackathon directory to meet the 8 December 2026 target. The differentiating features are required:
- Real hackathon discovery, provenance/freshness, correct event and registration destinations, filters, Save/Dashboard/Compare.
- Supabase-backed student profiles and skill records, with explicit opt-in discoverability.
- Explainable teammate matching, skill-gap analysis, team creation/discovery, join requests and invitations.
- Shared persisted project task manager, task comments, ownership, priority, due dates, statuses and progress.
- Persisted in-app notifications and Supabase Realtime.
- WhatsApp connection with verified phone, explicit consent, opt-out, approved templates and provider delivery callbacks.
- Beginner-friendly project/problem-solving resources tied to real skill gaps.

## Existing architecture
- Frontend: React + TypeScript + Vite + React Router + Tailwind CSS + Motion.
- System of record: Supabase Auth, PostgreSQL, RLS, Edge Functions and Realtime.
- Discovery pipeline: source adapters and server-side scheduled ingestion/enrichment.
- Hosting: Render Static Site. Current collaboration preview: https://code-nexus-collaboration-preview.onrender.com.
- Main working branch for collaboration scope: `feature/team-matching-collaboration`.
- Read `CONTEXT.md`, `docs/PRODUCT_SPEC.md`, `docs/ARCHITECTURE.md`, `docs/PRODUCT_COMPLETION_TRACKER.md`, `docs/LAUNCH_PLAN_2026-12-08.md` and `docs/WHATSAPP_SETUP.md` before significant changes.

## Truthfulness and data integrity
- Never add fake hackathons, users, teams, memberships, skills, tasks, notifications, match results or fabricated metrics to production/staging to make a screen look populated.
- Fixtures are permitted only in isolated automated tests. Do not seed demo users or demo activity into shared Supabase.
- If no real record exists, show a clear empty state. Do not silently fall back to localStorage or hard-coded objects.
- Never invent registration URLs, event dates, prizes, eligibility, verification or source provenance. Preserve null/unknown values.
- Keep discovery listings tied to real source records and distinguish source listing, official event page and registration destination.
- Never claim a feature, test, delivery or deployment is complete without checking it. Update the completion tracker with evidence and blockers.

## Matching and skill gaps
- Matching is deterministic/rules-based, not an AI model. Do not relabel it as AI.
- Current factor weights are skill fit 55%, interest fit 20%, availability fit 15%, role fit 10%; inspect code before changing them.
- Missing/unknown dimensions must be excluded and the remaining weights re-normalized. Explicit conflicts remain scoreable.
- Only opted-in/discoverable students may appear in discovery. Exclude existing/invited members where relevant.
- Skill gap output is based on self-reported proficiency versus team requirements; label that honestly and never claim skills are independently verified.
- Add unit tests for changes to score explanations, normalization, privacy and skill coverage.

## Teams, tasks and notifications
- Team/project, membership, invitations, join requests, tasks, comments and notifications must use Supabase as the source of truth.
- Enforce authorization in Postgres RLS and server-side RPC/Edge Function code, not only by hiding buttons.
- Test two different authenticated users for leader/member/applicant/invitee boundaries. Never test cross-user access using a privileged client in a way that bypasses RLS and then call it a pass.
- Progress must derive from persisted task state, not fabricated counters.
- In-app notifications must persist and update through Realtime; a toast alone is not a notification system.
- Treat subscription state/errors and reconnect/fallback paths explicitly.

## WhatsApp safety and integration
- Current staging WhatsApp pipeline is installed but paused because Meta credentials/template/verified sender are missing. No outbound message has been sent.
- Never fake delivery, return a simulated success, or claim sent/delivered without Meta/provider confirmation and a reconciled callback.
- Send only to a verified phone with explicit opt-in. STOP/UNSUBSCRIBE/CANCEL must disable sending; START alone must not silently restore consent.
- Store Meta tokens, App Secret, webhook token, link-code pepper and cron secrets only as Supabase Edge Function secrets/Vault values. Never place them in Vite variables, Git, client code or logs.
- Use approved WhatsApp template names/language exactly and re-check current Meta docs/API version before provider changes.

## Database and deployment safeguards
- Work on staging and the feature branch only unless the user explicitly authorizes a production release.
- **Known migration-history drift exists in staging.** The initial collaboration foundation is absent from recorded migration history although its objects exist, and legacy migration version/name pairs differ. Do not run broad `supabase db push`, repair history blindly, reset a database, or drop/recreate objects. First compare checked-in migration files with `supabase migration list` and actual schema, propose a reversible reconciliation, then verify from a fresh database.
- New migration file names must exactly match their recorded version/name. Use Supabase migration tooling as documented; inspect current Supabase docs before changing functions, auth, RLS or config.
- Every exposed public table needs RLS and least-privilege grants. Review policies for SELECT/INSERT/UPDATE/DELETE separately; UPDATE needs valid SELECT/USING and WITH CHECK constraints.
- Never expose service_role/secret keys or provider credentials to the browser. Frontend uses only the public Supabase URL and publishable/anon key.
- Do not merge PRs, change production secrets, apply production migrations or deploy production without explicit release approval.

## Definition of complete
A feature is complete only when its real data path, UI states, authorization and tests work. Include loading, empty, error and permission-denied states; mobile/desktop layout; keyboard-accessible controls; and regression tests. Report unverified browser flows as pending, not complete.

## Required checks
Run from the repository root:
```bash
npm ci
npm test
npm run lint
npm run build
npm audit
```
Also run the repository CI equivalents for Deno Edge Functions, fresh PostgreSQL migrations/pgTAP and egress-proxy security tests. Check GitHub Actions on the exact commit you intend to deploy; do not infer green status from a parent commit. For every change, report the commands actually run and their outcomes.
