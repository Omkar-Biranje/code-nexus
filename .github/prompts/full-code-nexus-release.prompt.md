---
name: Full Code Nexus release execution
description: Implement and verify all remaining Code Nexus launch requirements without dropping matching, skill gaps, teams, tasks, Realtime or WhatsApp.
agent: Code Nexus Implementation Lead
---

Work on the existing `feature/team-matching-collaboration` branch. First read `.github/copilot-instructions.md`, `docs/PRODUCT_COMPLETION_TRACKER.md`, `docs/LAUNCH_PLAN_2026-12-08.md`, `docs/ARCHITECTURE.md` and `docs/WHATSAPP_SETUP.md`.

Goal: make the real Code Nexus product release-ready for 8 December 2026. Do not replace features with mock UI and do not remove differentiators to save time.

Use the custom Security Reviewer and Release QA agents in parallel for independent read-only audits when agent delegation is available. Continue implementation after their findings. If delegation is unavailable, perform the checks yourself in separate stages.

## Work order
1. Inspect the exact branch, current CI and current staging schema/migration history. Do not assume documentation is current.
2. Fix reproducible defects in discovery, profile/opt-in, explainable matching, skill-gap analysis, team creation/join/invitations, task assignment/status/comments/progress, persisted notifications and Realtime.
3. Inspect the actual routes, header/navigation and responsive states. No dead links or fake counters. Every required feature should be reachable from the UI.
4. Reconcile the known Supabase migration-history drift safely. Do not run broad `supabase db push` or reset staging. Compare local migration filenames, recorded versions and existing objects; write a reversible, reviewable plan and tests before making any history change.
5. Configure/verify Render SPA fallback `/* → /index.html` and run route-refresh checks.
6. Perform two-account E2E using separate real test users with consent. Do not create fake student/team/task records in shared staging. Report blockers if accounts are unavailable.
7. Complete WhatsApp provider integration only when Meta WABA, registered sender/Phone Number ID, App Secret, access token, webhook verify token, link-code pepper, approved Utility template and a real consented recipient are available. Validate provider callback state. Do not simulate delivery.
8. Run all required application, Deno, database/pgTAP and proxy security checks; inspect npm audit and resolve actual vulnerabilities.
9. Update the product completion tracker and launch plan with exact commit SHA, tests, deployment IDs and remaining blockers.

## Release safeguards
- Staging only until a separate explicit production-release approval.
- Never expose service-role, Meta or cron secrets in client env, logs or Git.
- No fake data, fabricated registration links, fabricated CI results or inaccurate completion claims.
- Do not merge pull requests or deploy production as part of this prompt.
- Keep commits small and coherent; inspect diffs before committing.
- Finish with a concise evidence table: feature, implementation path, automated test, live verification, status, blocker/owner.
