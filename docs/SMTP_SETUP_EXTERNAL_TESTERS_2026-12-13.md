# Code Nexus staging Auth email setup (custom SMTP)

Date: 13 December 2026

This guide configures email confirmation and password reset for external student testers on the staging preview. It does not change application code, Vercel environment variables, or the production Supabase project.

## Verified environment mapping — 22 December 2026

- **Production:** Supabase project ref `cdxrypnhpbklqxzjncso` (dashboard name `code-nexus-staging`). Do not use this project for tester SMTP, seed data or disposable accounts.
- **Staging / Vercel Preview + Development:** Supabase project ref `iwupkcprejgzqwgazgzf` (dashboard name `code-nexus`). This is the only project this guide is allowed to configure.

The dashboard project names are misleading. Verify the project ref in the dashboard URL before saving any Auth or SMTP setting.

## Which email provider should be used?

Use one of these approaches:

1. **Resend (preferred for a durable transactional-email setup):** use it when the project owner controls a domain or subdomain and can add DNS records. The currently listed Free plan includes 3,000 transactional emails per month and 100 per day; confirm current pricing before use.
2. **A dedicated Gmail account (temporary small-pilot option):** use this when there is no custom domain yet. It uses a Google App Password and sends with that Gmail address as the visible sender. Google describes App Passwords as a less-secure fallback and requires 2-Step Verification. Do not use the owner's everyday personal Gmail account if a separate testing account can be created.

Supabase custom SMTP works on the Free plan; there is no need to upgrade Supabase just to enable SMTP. Supabase's default hosted sender currently allows only organization-team recipients and is rate-limited, so it is not suitable for external testers.

## Option A — Resend (recommended when a domain is available)

1. Create/sign in to a Resend account at https://resend.com/signup.
2. In Resend, open **Domains → Add Domain**. Add a domain/subdomain controlled by the project owner, for example `auth.yourdomain.com`. Do not type this example literally; substitute a domain you own.
3. Resend will show the DNS records required for that domain (DKIM and SPF; DMARC is recommended). Add those exact records at the DNS host for the domain. Do not guess the record values.
4. Return to Resend and click the domain verification action. Continue only when Resend marks sending as verified.
5. In Resend, create an API key with sending permission. Keep it private.
6. Open the Code Nexus **staging** project SMTP page:
   https://supabase.com/dashboard/project/iwupkcprejgzqwgazgzf/auth/smtp
7. Enable **Custom SMTP** and enter:

   | Supabase field | Value |
   |---|---|
   | Sender email | `no-reply@auth.yourdomain.com` (replace with an address on the verified domain) |
   | Sender name | `Code Nexus` |
   | Host | `smtp.resend.com` |
   | Port | `465` (SSL) |
   | Username | `resend` |
   | Password | Your Resend API key |

8. Save. Do not paste the API key into GitHub, Vercel frontend variables, project source, screenshots or chat.

Resend's Free plan is currently listed at $0 with 3,000 emails/month and a 100/day cap. Sending from a verified domain is required for real external-recipient use. The `onboarding@resend.dev` sample sender is for testing examples, not a substitute for your own verified project sender.

## Option B — Gmail SMTP (temporary small-pilot option when there is no custom domain)

Use a separate Gmail account just for Code Nexus test messages if possible.

1. Sign in to the dedicated Gmail account.
2. Enable **2-Step Verification** in Google Account security.
3. Open https://myaccount.google.com/apppasswords and create an App Password for Code Nexus. Google may not show App Passwords for managed school/work accounts, accounts using only security keys, or Advanced Protection accounts.
4. Keep the generated App Password private. Do not send it to me or paste it into GitHub/Vercel.
5. Open the Code Nexus **staging** project SMTP page:
   https://supabase.com/dashboard/project/iwupkcprejgzqwgazgzf/auth/smtp
6. Enable **Custom SMTP** and enter:

   | Supabase field | Value |
   |---|---|
   | Sender email | The same full Gmail address used for SMTP login |
   | Sender name | `Code Nexus` |
   | Host | `smtp.gmail.com` |
   | Port | `465` (SSL) |
   | Username | The full Gmail address |
   | Password | The Google App Password (not the normal Google password) |

7. Save and run the test below. This is a temporary, low-volume test configuration; use a dedicated email provider/domain before a larger external rollout. Revoke the App Password when the temporary setup is no longer needed.

If Google does not offer an App Password for the account, use Option A or another SMTP provider instead. Do not disable 2-Step Verification to work around this.

After enabling custom SMTP in the Supabase Dashboard, the default Auth email rate limit is set to 30 messages per hour. This is normally enough for a small tester pilot; adjust it under Authentication → Rate Limits only when you have a real need and have configured your sender to handle the volume. The built-in sender is currently limited to 2 messages per hour and is not intended for external users. <https://supabase.com/docs/guides/auth/auth-smtp>

## Set the staging Site URL and callback allowlist

Open:
https://supabase.com/dashboard/project/iwupkcprejgzqwgazgzf/auth/url-configuration

Set **Site URL** to the exact origin of the current Vercel **Preview** deployment that uses the staging environment variables. Copy the current deployment URL from Vercel; do not reuse an old PR preview URL and do not use the production alias.

Add this **Allowed Redirect URL**:

```text
https://code-nexus-*-hackmind1.vercel.app/**
```

The wildcard covers Code Nexus Vercel preview deployment hostnames. Keep the Site URL set to one actual, current Preview origin; do not put a placeholder or the production URL in this field.

For local Vite testing, optionally add:

```text
http://localhost:5173/**
```

These patterns are for staging/preview testing. When a real production custom domain is approved and the production Supabase setup is ready, set the production Site URL and allowed redirects separately. Do not point the production Auth URL to this preview.

The app builds signup confirmation redirects to `/login?confirmed=1` and password-reset redirects to `/login?recovery=1` on the current browser origin. The allowlist must cover both paths. Keep email confirmation enabled.

## External inbox test

Use two real email addresses controlled by two testers; never use guessed addresses.

1. Student A opens the staging preview and signs up with their email.
2. Verify the message arrives. Check spam/junk if necessary. Follow the confirmation link.
3. Confirm the browser returns to the Code Nexus preview at `/login?confirmed=1`; sign in.
4. Sign out and use **Forgot password?** with Student A's email.
5. Confirm the reset email arrives and the link returns to `/login?recovery=1`.
6. Set a new password and sign in with it.
7. Repeat signup/confirmation with Student B's separate inbox.
8. Check Supabase Auth logs and the provider's email event logs for rejected, bounced or delivered messages.

Do not call this ready until the actual confirmation and reset emails have arrived in external inboxes and both links have completed successfully. Do not turn email confirmation off as a workaround.

## Troubleshooting

- `email_address_not_authorized`: the provider is not configured or Supabase is still using its default sender. Re-check that Custom SMTP is enabled and saved in the staging project.
- Resend rejects the sender: verify the exact domain/subdomain and use a From address on that verified domain.
- Gmail authentication fails: use the App Password, not the Google account password. Check whether the account permits App Passwords.
- Confirmation/reset link returns to localhost or the wrong deployment: correct the Site URL and add the exact preview redirect pattern above.
- Email accepted but not visible: inspect Resend/Gmail delivery events, spam folder, sender authentication and recipient address.

## Scope boundary

This guide configures staging only. It does not merge PR #20, change production environment variables, apply production database migrations, launch WhatsApp, or grant tester admin/organizer privileges.
