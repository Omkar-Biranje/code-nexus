# Code Nexus hosted-event registration

## Registration modes

Code Nexus supports two distinct modes. Imported hackathons keep their organiser's official registration URL and open it in a new tab. A listing is not a Code Nexus registration, and saving/bookmarking an imported event is not evidence that a student registered externally.

Events created by a verified organiser in the Organizer portal use a first-party Code Nexus registration page. The portal creates a hosted event draft with its own Code Nexus URL. The database only publishes a hosted event when the organiser identity is verified and the event has complete, valid dates, mode, location (where applicable), and HTTPS event/registration URLs. Registration RPCs independently enforce hosted origin, published status, verified organiser, registration window, capacity, and participant-profile completion.

## Participant flow

1. The student signs in and completes a Code Nexus student profile.
2. The student opens a published hosted event and submits an individual registration.
3. The student explicitly consents to sharing their name, college and branch with that event's organiser.
4. An optional team name can group individuals, but each participant must register separately.
5. Capacity limits can place applicants on a waitlist. Withdrawals, organiser rejections/cancellations and newly available capacity promote the next waitlisted participant.
6. Students can view or withdraw their applications under **My registrations**.

Organisers can view the participant list, accept/reject/cancel applications, and publish announcements for registered/accepted participants. A restricted database function returns only the consented name, college and branch fields; it does not expose the full student profile.

## Notifications

Registration receipt, waitlist status, organiser decisions, waitlist promotion, event cancellation/date/location/deadline changes, organiser announcements, a 24-hour registration-deadline reminder, and a 24-hour event-start reminder create in-app notifications. Hosted-event reminders are scheduled every 30 minutes and deduplicated per registration/reminder type. The existing WhatsApp outbox queues the supported notification types only when the student's WhatsApp number is verified, WhatsApp notifications are enabled, the user has explicitly opted in, and the user has not opted out.

The WhatsApp dispatcher remains paused until the Meta WhatsApp Business integration is configured. Follow [WHATSAPP_SETUP.md](./WHATSAPP_SETUP.md) to configure the Meta app, sender phone number, webhook, app secret, verification token, dispatch secret, and approved template. Store credentials only in Supabase Edge Function secrets and Vault as documented; never place them in source code or chat. Meta must approve the template before outbound notifications can be sent. STOP/UNSUBSCRIBE opt-out behavior remains enforced by the webhook.

## Current limits

- External registrations are not imported automatically; Code Nexus cannot notify a third-party event's registrants unless the organiser provides a permitted integration/import and each recipient has opted in.
- This first version manages individual registrations, with an optional team label. It does not yet create group registration invitations, collect event fees, issue certificates, handle judging/submissions, or sync registration states with external providers.
- Meta credentials, sender verification, and approved templates are external prerequisites. Without them, in-app notifications work and WhatsApp entries can be queued, but no WhatsApp message is actually sent.
- The hosted-event schema exists in both staging and production Supabase. Staging contains the active testing catalogue and the Code Nexus Preview QA event; production currently has no Auth users, hackathon catalogue rows or registrations. Production ingestion, data migration and frontend cutover are separate release steps and are not part of the staging user-testing release.
