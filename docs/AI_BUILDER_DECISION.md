> **Historical decision — superseded on 2026-11-29.** This document records the earlier Bolt.new Free + Bolt Cloud evaluation from 2026-11-17. It is retained as project history, not the current implementation decision. The active repository now contains a React/Vite frontend and a Supabase PostgreSQL/Auth/Storage/Edge Functions backend. Follow the current architecture, product specification and build plan for the active stack. Do not create a second Bolt Cloud database or activate a paid service based on this historical document.

# CODE NEXUS — AI Builder and Free-Plan Decision

Decision date: 2026-11-17  
Status: Superseded by the implementation decision recorded on 2026-11-29.

## Historical decision

At the time of this review, Bolt.new Free was selected as a browser-based AI builder, Bolt Cloud was considered for the initial database/auth/storage/server functions/hosting, and GitHub was selected as the code source of truth.

This decision was made when the owner preferred a browser-based builder, had exhausted the free builder quota, and wanted to avoid paid plans. It was a dated MVP evaluation, not a permanent architecture commitment.

## Historical comparison

### Bolt.new Free
The 2026-11-17 review recorded the free plan as including:
- $0 Free plan.
- Public and private projects.
- Daily and monthly token allowances.
- Website hosting with Bolt branding.
- A monthly web-request cap.
- File-upload limits.
- Built-in database/auth/storage/server functions through Bolt Cloud.
- Paid-plan features for some integrations and custom domains.

The specific plan limits below were captured on 2026-11-17 and may have changed. They are retained for historical traceability only and must not be relied on as current pricing/plan advice.

### Base44 Free
The 2026-11-17 review compared the free message/integration allowances and the availability of GitHub integration. Those numbers and terms are historical only.

### Supabase Free
The 2026-11-17 review captured database, storage, MAU, egress, inactivity pause and backup limitations. Those values are historical only and should be rechecked against the official pricing page before deployment.

## Current implementation decision — 2026-11-29

The active CODE NEXUS implementation branch uses **React + TypeScript + Vite** for the frontend and **Supabase PostgreSQL, Auth, Storage and Edge Functions** as the application backend/system of record. The repository includes Supabase migrations, database tests and Edge Function code.

Google Apps Script remains a temporary discovery prototype/bridge only. It is not a second application database and does not implement the organiser portal.

This current decision follows the actual code and migrations in the repository. It does not mean that the hosted Supabase project has been deployed or that production egress, source integrations, storage buckets or scheduled jobs are configured. Verify each environment separately.

The project remains free-first. Do not activate paid plans or billing without explicit owner approval. Keep provider secrets out of the frontend and source control. Review the current official free-tier quotas and terms before production deployment.

## Current source references

- CODE NEXUS architecture: docs/ARCHITECTURE.md
- Product specification: docs/PRODUCT_SPEC.md
- Build and verification plan: docs/BUILD_PLAN.md
- Hosted organiser portal data model: docs/ORGANIZER_PORTAL_BLUEPRINT.md
- Supabase migrations: supabase/migrations/
- Supabase tests: supabase/tests/
