# Figma Make prototype adoption — 13 December 2026

## Decision

Keep the current Code Nexus React/Vite application, routes, Supabase integration, authentication, matching algorithm and persisted collaboration workflows. The Figma Make prototype is a reference for presentation and interaction patterns, not a replacement application.

## What was reused selectively

- Explainable match analysis: Team Finder now offers an expandable breakdown of the existing, database-backed skill, interest, availability and role signals. It uses the existing normalized match result and omits unavailable signals rather than inventing scores.
- Submission readiness: the collaborative workspace now renders a circular progress indicator from persisted tasks marked done. It remains task completion, not a fabricated overall readiness score.
- Email failure feedback: signup and password recovery show actionable guidance for the Supabase built-in sender restriction and email-rate-limit errors.

## What was deliberately not copied

The prototype contains fixed sample match percentages, fabricated hackathon/team examples, local-only invite and task state, and a demo-only auth form. Those are useful for demonstrating the concept but would misrepresent real Code Nexus data and backend state. The current implementation retains Supabase-backed teams, invitations, skill gaps, tasks, comments, event registration and notifications.

## Verification boundary

The code changes are limited to the existing live components and auth error messaging. They do not change database schema, matching weights, route structure, Supabase project selection, Vercel production settings, or PR merge status. External email delivery still requires project-owner custom SMTP configuration and real inbox testing.
