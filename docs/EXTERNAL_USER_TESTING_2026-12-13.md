# Code Nexus — external user-testing readiness
Last verified: 13 December 2026

## Shareable staging preview

- Preview (stable branch alias): https://code-nexus-git-feature-hosted-event-registrati-5880a1-hackmind1.vercel.app
- The stable branch alias above follows the latest successful deployment for `feature/hosted-event-registration-whatsapp`; check Vercel deployment history for the current commit before each test session.
- Vercel project Preview SSO protection: **disabled**.
- Vercel password protection: **disabled**.
- Vercel trusted-IP restriction: **disabled**.
- Vercel project environment variables `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` point to the staging Supabase project `cdxrypnhpbklqxzjncso`, not production.

### Direct-route HTTP smoke check

The following routes returned HTTP 200 from the Vercel preview's SPA entry point on 13 December 2026:

`/`, `/explore`, `/signup`, `/login`, `/dashboard`, `/profile`, `/teams`, `/skill-gaps`, `/tasks`, `/notifications`, `/compare`, `/organizer`, `/my-registrations`, `/project-guides`, `/admin`, `/hackathons/code-nexus-preview-qa-2026-dec`, `/hackathons/code-nexus-preview-qa-2026-dec/register`.

This HTTP/SPA-route check is supplemented by the Playwright Chromium browser smoke job in CI, which exercises route navigation, Explore search interaction, signup validation, forgot-password/recovery views, protected-route redirects and the mobile navigation. It does not prove delivery to an external inbox or a successful authenticated Supabase session.

## Supabase Auth setup required before sending invitations

Project: https://supabase.com/dashboard/project/cdxrypnhpbklqxzjncso/auth/url-configuration

Configure **Authentication → URL Configuration**:

- Site URL for this preview-testing phase:
  `https://code-nexus-git-feature-hosted-event-registrati-5880a1-hackmind1.vercel.app`
- Add these Allowed Redirect URLs:
  - `https://code-nexus-git-feature-hosted-event-registrati-5880a1-hackmind1.vercel.app/**`
  - `https://code-nexus-*-hackmind1.vercel.app/**`

The application sends signup confirmation links to `/login?confirmed=1` and password reset links to `/login?recovery=1` on the current browser origin. The allowed redirect patterns must cover those callback paths.

**Custom SMTP is also required for external addresses.** Supabase's built-in hosted email service only sends to email addresses belonging to the Supabase organization's team; other addresses fail with `email_address_not_authorized`. Custom SMTP is supported on the Supabase Free plan; no Supabase plan upgrade is required just for SMTP. Follow [`docs/SMTP_SETUP_EXTERNAL_TESTERS_2026-12-13.md`](./SMTP_SETUP_EXTERNAL_TESTERS_2026-12-13.md) for exact Resend and temporary Gmail settings.

- Dashboard: https://supabase.com/dashboard/project/cdxrypnhpbklqxzjncso/auth/smtp
- Keep email confirmation enabled. Do not turn it off as a workaround.
- Store SMTP credentials only in the Supabase dashboard. Never place them in Vite variables, GitHub, source code or chat.

The built-in email sender is best-effort and rate-limited. The first confirmation and password-reset tests must use an inbox you control after custom SMTP is saved.

After changing these settings, perform one real signup with an inbox the tester controls, confirm the message reaches that inbox, complete the redirect, sign in, request a password reset, and complete the recovery flow. Do not use guessed email addresses or share passwords in chat.


### In-app email error guidance

The signup and password-reset screens now distinguish Supabase's `email_address_not_authorized` restriction and hosted email rate-limit responses from ordinary credential errors. The UI explains that no email was delivered for the unauthorized-recipient case and directs the tester to the project owner. This is diagnostic UX only: it does not configure SMTP or bypass email confirmation.

### Password protection setting

Supabase Security Advisor currently reports **Leaked Password Protection disabled** on staging. Review Authentication → Password Security and enable it if the project's Supabase plan supports it. Supabase documents this feature as available on Pro plans and above; do not upgrade or incur charges without the project owner's approval.

## Staging-only hosted-event QA fixture

A clearly labelled test organizer and event have been created in staging:

- Organizer: **Code Nexus Preview QA** (verified staging organizer).
- Event: **Code Nexus Preview QA Event**.
- Event URL: https://code-nexus-git-feature-hosted-event-registrati-5880a1-hackmind1.vercel.app/hackathons/code-nexus-preview-qa-2026-dec
- Registration URL: https://code-nexus-git-feature-hosted-event-registrati-5880a1-hackmind1.vercel.app/hackathons/code-nexus-preview-qa-2026-dec/register
- Capacity: 1 participant.
- Waitlist: enabled.
- Event dates: 20–21 January 2027 (Asia/Kolkata).
- The event description explicitly says it is a staging test fixture, not a real competition or prize event.

The test fixture is published so authenticated students can register. Its event-verification status remains pending; do not describe it as a real or verified external hackathon.

## Verified rollback-only backend tests

The following staging tests used two already-confirmed student identities and rolled back the test transaction:

- Hosted event: first registration became `registered`; second became `waitlisted`; withdrawing the first promoted the second to `registered`; organizer status update to `accepted` succeeded; publishing an announcement succeeded.
- Collaboration: a second student requested to join a team; the leader accepted; the member updated an assigned task and added a comment; targeted notifications were generated.
- Both test transactions were rolled back, leaving no test registrations, team memberships, tasks, comments, or announcements behind.

These results validate the database/RPC path. They do not replace real browser interaction using the test accounts.

## External tester walkthrough

Use two separate people and two email inboxes that they control.

1. Each person opens the preview and signs up with their own email address.
2. Each confirms the email and signs in.
3. Each completes their profile and adds at least two skills; enable profile discoverability only with their consent.
4. Student A creates a team with a required skill.
5. Student B finds the team and submits a join request; Student A accepts or rejects it.
6. The team members create and update a task, assign it to one another, and add a comment.
7. Confirm the right user's in-app notifications update.
8. Open the QA event. The first participant should register; the second should be waitlisted. Withdraw the first registration and confirm waitlist promotion.
9. Have the organizer publish an announcement and verify that registered participants can see it.
10. Repeat the key pages at narrow mobile width and desktop width. Refresh each route directly and test browser back/forward.

Do not ask testers to use the admin page. The existing admin account and organizer membership are for the project owner only.

## Current release boundaries

- **WhatsApp is not live.** Meta WABA/sender credentials, webhook verification/subscription, approved template and real opted-in recipient still need owner setup and a real delivery test. First user testing can proceed without WhatsApp when this limitation is disclosed.
- **Production is not the test environment.** Production Supabase currently has the schema but no student accounts or hackathon catalogue. Keep the preview connected to staging; do not switch production environment variables or merge the feature PR as part of this test round.
- **Real Auth/browser validation remains necessary.** Automated Chromium smoke checks cover application interactions, while real external inbox tests, a signed-in two-person walkthrough and actual mobile-device feedback remain owner/tester tasks. Do not mark signup/reset ready until confirmation and recovery emails are received and used successfully.
