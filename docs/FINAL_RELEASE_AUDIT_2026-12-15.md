# Code Nexus — Final Release Audit (15 December 2026)

## Current release

- Repository: https://github.com/Omkar-Biranje/code-nexus
- Default branch: `main`
- Canonical production URL: https://code-nexus-nu.vercel.app
- Legacy URL: https://code-nexus-hackmind1.vercel.app (permanent HTTP 308 redirect to the canonical URL)
- Application release commit (UX/accessibility/SEO fixes): `d875c3a1422eafa89d7225e9f481dcb8f1642eca`
- Vercel target: `production`; the latest successful `main` build is promoted automatically. The final documentation/CI update does not change the application bundle.
- Supabase project ref: `cdxrypnhpbklqxzjncso`, region `ap-south-1`, status `ACTIVE_HEALTHY`, display name `code-nexus-staging`.

The registered Vercel production hostname is `code-nexus-nu.vercel.app`. The previous `code-nexus-hackmind1.vercel.app` address was a deployment alias and received Vercel's crawler-safety `X-Robots-Tag: noindex`; it now redirects to the registered production hostname. The canonical host returns HTTP 200 without that header, and the canonical URL is set on route changes.

The deployed website is currently connected to the Supabase project with the staging-labelled display name above. A second project named `code-nexus` exists but is not the active production data store and must not be selected without a deliberate data migration. Treat the current database as shared live/testing data until environment separation is approved and implemented.

## Changes delivered in this release

### UX and functionality

- Added working `/terms` and `/privacy` pages and links in signup and the site footer.
- Added backward-compatible redirects for `/build`, `/guides` and `/team-finder`.
- Simplified the primary navigation; moved Skill Gap Analysis and Project Guides into the Account menu.
- Added Dashboard shortcuts for Teams, Tasks, Profile and Notifications.
- Collapsed Explore's advanced filters and added a 10-second timeout with recoverable error messaging; quiet refresh failures preserve current listings.
- Improved Profile save behaviour by reloading the persisted database row and displaying a saved-profile snapshot.
- Made pending join requests visible on leader Team cards with a request count and a direct review link. The workspace listens for join-request changes via Supabase Realtime.
- Replaced student-facing infrastructure messages with recovery-oriented copy and added a signup confirmation resend entry point.
- Added signup acknowledgement of the Terms and Privacy Notice.
- Removed the custom cursor, added a keyboard skip link and improved heading hierarchy, definition-list semantics and text contrast.

### Security

- Moved 18 privileged `SECURITY DEFINER` implementations into the private schema while retaining the public RPC compatibility functions for signed-in application callers.
- Anonymous users do not have private-schema access or execute permission on the team-approval RPC.
- RLS remains enabled; no blanket policy weakening or RPC revocations were used.
- The Supabase migration history is aligned with migration version `20261215142525`.

### SEO and accessibility

- Added Open Graph/Twitter metadata, canonical tags updated on route navigation, `robots.txt` and `sitemap.xml`.
- Added a permanent redirect from the legacy Vercel deployment alias to the registered production host.
- Keyboard check: skip link is the first tab stop after hydration; page language is `en`; legal links are in the footer; custom cursor is absent.

## Verification evidence

### Build and automated tests

- Application unit tests: **125 passed** across 13 files.
- Discovery automation tests: **7 passed**.
- ESLint: passed.
- TypeScript and Vite production build: passed.
- GitHub CI for PR #29 and PR #30 passed build, application, browser UI, pinned egress and edge/database jobs; optional package-URL automation patch was skipped.
- Database integration: **351 pgTAP tests passed across 19 files**.
- Collaboration load simulation: **25 virtual-user scenarios** passed, including team creation, invitations, join-request approvals, task creation/assignment/status updates, comments, notifications and cross-account isolation. These were automated virtual-user tests, not real students.

### Production browser and smoke testing

- Production smoke script passed: **19 routes**, **3 versioned assets**, HTTPS/HSTS and **3 backend security guards** (invalid WhatsApp verification, unauthenticated phone-link and unauthenticated dispatcher).
- Desktop and 360px mobile Chromium smoke tests passed for Home, Explore, Compare, Terms, Privacy, Signup, Login, legacy routes, robots and sitemap.
- No page-level JavaScript errors were observed in those public-route tests.
- Explore reached its ready state and displayed real published opportunities; the checked session showed 9 of 175 published records. Advanced filters started collapsed and expanded on click.
- Signup's Create Account button remains disabled until the Terms/Privacy acknowledgement is selected.
- The legacy hostname returned 308 to the canonical host; the canonical host returned 200 without an `X-Robots-Tag: noindex` header.

### Lighthouse — canonical production hostname, mobile emulation

| Category | Score |
|---|---:|
| Performance | **95** |
| Accessibility | **100** |
| Best Practices | **100** |
| SEO | **100** |

- First Contentful Paint: 0.9s
- Largest Contentful Paint: 3.0s
- Total Blocking Time: 50ms
- Cumulative Layout Shift: 0

This is a single Lighthouse run on the canonical URL, not a guarantee of identical results on every device/network. A dedicated NVDA/VoiceOver screen-reader pass and moderated student usability session remain outstanding.

## Live database snapshot and ingestion

Read-only snapshot during this audit:

- 29 public tables; RLS enabled on 29/29.
- 595 hackathon records total.
- 178 external events published and verified.
- 21 external events published but awaiting verification; do not label those verified.
- 1 team, 1 active team member, 2 pending join requests, 0 accepted join requests, 0 project tasks and 0 task comments. These existing live rows were not modified during this release.
- Brabble.ai and Hackalendar ingestion sources are enabled.
- In the 24 hours preceding the source audit: Brabble had 46 successful and 4 failed runs; Hackalendar had 50 successful runs. The latest run for each source succeeded. Brabble failures were timeouts and one pagination-snapshot change; continue monitoring source completeness and registration-link quality.
- WhatsApp outbox dispatch cron remains disabled intentionally.

## Supabase advisor status

- Critical findings: **0**.
- Previous 18 authenticated-callable `SECURITY DEFINER` and 6 multiple-permissive-policy warnings are no longer reported after the security hardening/policy consolidation.
- Remaining warning: leaked-password protection is disabled because the Supabase Free plan does not include this capability.
- Informational findings remain for internal RLS-only tables, unindexed foreign keys and unused indexes. These should be reviewed deliberately; do not weaken RLS to silence informational findings.

## Remaining owner / human acceptance gates

The software release and automated checks are deployed, but the service is **not yet fully production-accepted** until these external checks are completed:

1. **Two real students:** complete a browser walkthrough using separate accounts/browsers: signup, profile completion, team creation, join request, leader approval, membership visibility, task creation/assignment/completion, shared progress, comments, notifications and hosted-event registration/waitlist. Use isolated QA data; do not run destructive tests against students' real records. The current database still has 2 pending join requests; they were deliberately left untouched.
2. **Recipient-side email:** test signup confirmation/resend and password reset using real inboxes; confirm delivery in Inbox or Spam and complete each flow. Sender-side Sent-folder evidence is not proof of recipient delivery.
3. **Google Search Console:** the verified property owner must inspect Security & Manual Actions → Security Issues for the canonical production property. A public Safe Browsing result with no available data is not a clean Search Console result.
4. **WhatsApp:** Meta business sender credentials, webhook, approved message template and real opted-in delivery remain unconfigured. Dispatch remains disabled.
5. **Backend separation:** either migrate to a dedicated production Supabase project with validated data/Auth/Storage/Edge/cron/SMTP/backup cutover, or formally approve the current shared backend. Do not simply point Vercel at the empty `code-nexus` project.
6. **Legal owner review:** the Terms and Privacy pages are plain-language product drafts. The service operator must confirm legal identity, jurisdiction, monitored privacy contact, retention schedule and account deletion/access request process before broad public launch.
7. **Human accessibility/usability:** complete a real screen-reader pass and a 5–10 student moderated usability test.

## Release decision

**Status: Deployed and automated release checks passed; human/owner acceptance remains pending.** The production site is live on the canonical domain. The remaining items above require real inboxes, verified-owner access, Meta business setup, backend architecture decisions or real student participants and must not be represented as completed by automated code tests.
