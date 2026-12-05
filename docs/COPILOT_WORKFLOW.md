# Use GitHub Copilot effectively on Code Nexus

These repository instructions and agents are designed for VS Code GitHub Copilot Agent mode. They do not connect to or spend the account's Copilot quota automatically; you start the agent from VS Code.

## Recommended workflow

1. Open the repository root in VS Code and checkout `feature/team-matching-collaboration`.
2. Pull the latest branch before starting. Keep the local `package-lock.json` security changes; inspect and commit them deliberately if still uncommitted.
3. Open Copilot Chat, select Agent mode, and choose **Code Nexus Implementation Lead**.
4. Run the prompt **Full Code Nexus release execution** from the prompt picker. Keep the task scoped to the current branch.
5. Ask **Supabase Security Reviewer** and **Code Nexus Release QA** for independent audits. Let the implementation agent repair concrete findings, then rerun QA on the resulting exact commit.
6. Review every diff and every migration. Ask Copilot to explain any data-access, RLS, SECURITY DEFINER, Realtime or WhatsApp-consent change before accepting it.
7. Run the repo release checks and inspect the exact GitHub Actions run. Use a two-account browser walkthrough for actual cross-user behavior; unit tests alone do not prove it.
8. After code is verified, configure Render's SPA rewrite and test direct-route refreshes. Production release remains a separate reviewed step.

## Required product features

Do not mark Code Nexus complete after discovery alone. The required product flow is:
- Discover real hackathons, filters, accurate organiser/registration links, freshness and verification.
- Match opted-in students with explainable skill/role/interest/availability fit.
- Analyse team skill gaps from actual member skill records.
- Form teams, invite members, handle join requests and manage roles.
- Plan and track shared tasks with owners, priorities, due dates, comments and progress.
- Deliver persisted live in-app notifications and deadline reminders.
- Add WhatsApp only with verified phone, explicit opt-in, approved Meta template and confirmed provider callbacks.
- Provide beginner-friendly project and learning guidance.

## Commands

```bash
npm ci
npm test
npm run lint
npm run build
npm audit
```

Also check Deno Edge Function type/tests, fresh database migrations/pgTAP, proxy security tests and GitHub Actions. Read `docs/PRODUCT_COMPLETION_TRACKER.md` for verified state and blockers.

## Safety boundaries

- Do not add fake events, users, profiles, teams, tasks, notifications or statistics to shared staging or production.
- Do not use localStorage as a substitute for server persistence on collaborative features.
- Do not label deterministic match scoring as an AI model.
- Do not claim WhatsApp messages were sent unless Meta accepted and a provider delivery callback confirms the state.
- Supabase production, production hosting and PR merges require explicit release approval.
- Staging migration history has known drift. Do not run broad `supabase db push`, database reset or destructive reconciliation.
