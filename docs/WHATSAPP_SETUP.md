# WhatsApp Cloud API setup for Code Nexus

Status: schema and all three Edge Functions are deployed on staging. The WhatsApp webhook command interface is deployed as version 4 with `HACKATHONS`, `SEARCH <keyword>`, `MY EVENTS`, `MY TEAM`, `TASKS` and `DEADLINES`. The dispatcher safely pauses while Meta provider credentials are absent. Phone linking fails closed with HTTP 503 and lists missing configuration variable names (never their values), rather than generating an unusable code when the sender, webhook or template setup is incomplete. No real WhatsApp message has been sent or verified.

## Architecture

1. An authenticated student opens Profile, enters an international E.164 phone number and explicitly opts in.
2. The server stores the consent timestamp and an HMAC-hashed, one-time 8-digit link code (10-minute expiry, five attempts). The code is shown only to the signed-in student.
3. The student sends `LINK 12345678` from that phone to the Code Nexus WhatsApp Business number. The webhook validates Meta's SHA-256 signature, verifies the sender matches the pending phone, and marks the phone verified.
4. Inserts into `user_notifications` are copied to a service-role-only outbox only when WhatsApp is enabled, phone-verified and opted in.
5. A one-minute Supabase cron invokes `whatsapp-dispatch`. The job reads `CODE_NEXUS_PROJECT_URL` and `CODE_NEXUS_CRON_SECRET` from Vault at execution time and does not embed a literal credential. The dispatcher re-checks consent immediately before each send and uses an approved Utility template. Retry/backoff and provider message IDs are stored.
6. Meta status webhooks update the outbox to sent, delivered, read or failed. Provider acceptance is not described as delivery.
7. Inbound commands: `HELP`, `HACKATHONS`, `SEARCH <keyword>`, `MY EVENTS`, `MY TEAM`, `TASKS` and `DEADLINES`. Event search returns only published upcoming events; personal registrations and team/task details are scoped to the verified linked account. `STOP`, `UNSUBSCRIBE` or `CANCEL` immediately disable WhatsApp, clear the stored number and cancel pending messages. `START` does not re-enable consent; the user must opt in again on the website.

The outbox, link codes and webhook receipts have RLS enabled and no anon/authenticated table grants. A database guard prevents client-side changes to WhatsApp phone, consent or verification fields. One active Code Nexus account per WhatsApp number is enforced.

## Required Meta setup

Use a Meta Developer app connected to a WhatsApp Business Account (WABA) and a registered business phone number. A temporary test number is suitable only for controlled testing; a real launch requires the account/phone onboarding and recipient requirements that apply to the business.

Configure the WhatsApp product and obtain:
- WhatsApp Business Account ID (for Meta dashboard subscriptions).
- Phone Number ID (used in the Graph API URL; not the display phone number).
- A system-user/permanent access token with the required WhatsApp Business messaging permissions.
- Meta App Secret (used to validate `X-Hub-Signature-256`).
- A webhook verify token that you create yourself.
- The business display phone number in E.164 format.
- An approved message template.

### Approved template

Create a Utility template with:
- Name: `code_nexus_notification`
- Language: `en_US` (or change the environment setting to the exact approved language code).
- Body: `Code Nexus update: {{1}} — {{2}}. Open Code Nexus to view the details.`

The dispatcher supplies two body parameters: notification title and notification body. The name, language and placeholder order must match the approved template exactly. If Meta rejects the template, the outbox records a failed/retryable result; it does not mark it as delivered.

## Supabase Edge Function secrets

In Supabase Dashboard → Project → Edge Functions → Secrets, add these values to the **staging project** first. Never add them to `.env`, Vite variables, GitHub files or client-side code.

| Secret | Purpose |
| --- | --- |
| `WHATSAPP_ACCESS_TOKEN` | Meta access token |
| `WHATSAPP_PHONE_NUMBER_ID` | Registered sender's Phone Number ID |
| `WHATSAPP_APP_SECRET` | HMAC verification of webhook POST payloads |
| `WHATSAPP_VERIFY_TOKEN` | Random GET webhook verification token |
| `WHATSAPP_LINK_CODE_PEPPER` | Random 32-byte-or-longer secret used to HMAC link codes |
| `WHATSAPP_BUSINESS_DISPLAY_NUMBER` | Public business number shown to students, E.164 |
| `WHATSAPP_API_VERSION` | `v27.0` (override after checking Meta's current supported version) |
| `WHATSAPP_TEMPLATE_NAME` | `code_nexus_notification` |
| `WHATSAPP_TEMPLATE_LANGUAGE` | `en_US` |

The dispatcher accepts the existing `PHASE5B_CRON_SECRET` (or a dedicated `WHATSAPP_DISPATCH_SECRET`) in its `x-cron-secret` header. The scheduled Vault job uses `CODE_NEXUS_CRON_SECRET`; those secret values must match. Do not display, log or send either value in chat.

Generate `WHATSAPP_LINK_CODE_PEPPER` using a cryptographically secure random generator. Do not reuse the Meta access token or App Secret as the pepper.

## Webhook registration in Meta

Set the callback URL to:

`https://cdxrypnhpbklqxzjncso.supabase.co/functions/v1/whatsapp-webhook`

Set the verify token to the exact `WHATSAPP_VERIFY_TOKEN` secret and subscribe the WhatsApp Business Account to the `messages` webhook field (inbound messages and message status events). Meta's GET challenge is checked against the verify token; POST notifications are accepted only when the raw body matches the `X-Hub-Signature-256` HMAC signed with `WHATSAPP_APP_SECRET`.

## Staging verification checklist

- [ ] Store all Meta values as Supabase Edge Function secrets on the staging project. Until every required value is present and valid, the link-code endpoint returns HTTP 503 with the missing variable names and does not create a link code.
- [x] Apply the WhatsApp outbox migration to staging and align its source filename to `20261205182151_whatsapp_notification_pipeline.sql`.
- [x] Deploy the three functions: `whatsapp-link-code` (JWT required), `whatsapp-webhook` (Meta signature verification; bot commands at version 4) and `whatsapp-dispatch` (cron-secret required).
- [x] Confirm the one-minute dispatcher cron is active; it returns a safe paused response while provider credentials are absent.
- [x] Confirm the cron job `code-nexus-whatsapp-outbox-dispatch` is active and the scheduled function accepts the configured cron secret.
- [ ] Complete Meta webhook GET verification and confirm webhook subscription.
- [ ] Submit the Utility template and wait for Meta approval.
- [ ] Test with a consenting test recipient: link phone, receive a team/task/deadline template, confirm provider message ID, then confirm delivered/read webhook state.
- [ ] Test `HELP`, `HACKATHONS`, `SEARCH <keyword>`, `MY EVENTS`, `MY TEAM`, `TASKS`, `DEADLINES` and `STOP`. Confirm MY EVENTS exposes only the linked user's registrations; confirm STOP clears the phone and cancels queued messages; START alone must not re-enable.
- [ ] Confirm an unverified, opted-out or disconnected number never receives an outbox message.
- [ ] Only after staging tests pass, configure a separate production app/number or approved production sender and production secrets.


## Which project to configure first

The Vercel production frontend currently points to the **staging Supabase project** (`cdxrypnhpbklqxzjncso`). Therefore, to make WhatsApp notifications work for the currently deployed Code Nexus app, configure the Meta secrets in **staging** first and keep the Meta webhook callback set to:

`https://cdxrypnhpbklqxzjncso.supabase.co/functions/v1/whatsapp-webhook`

Do not point the single Meta app webhook at production while the frontend still writes registrations/notifications to staging; the production database does not yet contain those users or records. After the Auth/catalogue data migration and Vercel environment cutover are completed, switch the Meta webhook callback and WhatsApp secrets to production.

## Production rollout

Production database project: `iwupkcprejgzqwgazgzf` (`https://iwupkcprejgzqwgazgzf.supabase.co`).

The WhatsApp functions are deployed in production:
- `whatsapp-link-code` — JWT required.
- `whatsapp-webhook` — Meta webhook signature verification; JWT disabled so Meta can reach it.
- `whatsapp-dispatch` — cron-secret verification; JWT disabled because the scheduled server job authenticates with its secret.

Production webhook callback URL:

`https://iwupkcprejgzqwgazgzf.supabase.co/functions/v1/whatsapp-webhook`

Before enabling production sends, complete the Meta Business setup and add the same required WhatsApp secrets listed above to **production** → Project Settings → Edge Functions → Secrets. Do not copy staging values automatically; use the registered production sender and the token/app secret that belong to the Meta app/WABA selected for production.

Also add the two production scheduler values to Supabase Vault:
- `CODE_NEXUS_PROJECT_URL` = `https://iwupkcprejgzqwgazgzf.supabase.co`
- `CODE_NEXUS_CRON_SECRET` = a newly generated high-entropy secret.

Set the matching `PHASE5B_CRON_SECRET` Edge Function secret on production to the same random value. Do not reuse staging's cron secret. Only after these values exist should production refresh, expiry, enrichment and WhatsApp dispatch schedules be installed/enabled.

The Graph API version in the current code is `v27.0`; confirm the supported version for the Meta app before changing `WHATSAPP_API_VERSION`. Meta's current developer references document Cloud API messaging, phone-number IDs and message templates:
- [WhatsApp Business Platform / Cloud API](https://developers.facebook.com/documentation/business-messaging/whatsapp/overview/)
- [WABA phone numbers](https://developers.facebook.com/docs/graph-api/reference/whats-app-business-account/phone_numbers/)
- [WABA message templates](https://developers.facebook.com/docs/graph-api/reference/whats-app-business-account/message_templates/)

**Current production status:** the three Edge Functions and database schema are deployed, but the provider integration is not messaging-live. Production Vault and Edge Function secrets contain no WhatsApp credentials yet; the outbox is empty and no messages have been sent. Do not switch the Vercel app from staging to production until the production data/auth migration is planned and verified.

## Not enabled yet

The WhatsApp database and Edge Function foundation are live on staging, but the integration is not messaging-live until the required Meta secrets, webhook subscription, approved template and real phone-verification test are completed. No outbound WhatsApp notification has been sent or verified yet.

## Official references

- Meta WhatsApp Business Platform overview: https://developers.facebook.com/documentation/business-messaging/whatsapp/overview/
- Meta Cloud API messages endpoint: https://developers.facebook.com/documentation/business-messaging/whatsapp/reference/whatsapp-business-phone-number/messages/
- Meta webhook documentation: https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/
- Meta message templates: https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/
