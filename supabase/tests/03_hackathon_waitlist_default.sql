BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = extensions, public;

SELECT no_plan();

CREATE TEMP TABLE _waitlist_default_result (
  id uuid NOT NULL,
  enabled boolean
) ON COMMIT DROP;

WITH payload AS (
  SELECT jsonb_populate_record(
    NULL::public.hackathons,
    jsonb_build_object(
      'id', gen_random_uuid(),
      'title', 'pgTAP waitlist default ' || gen_random_uuid()::text,
      'verification_status', 'pending',
      'publication_status', 'draft',
      'created_at', now(),
      'last_updated_at', now(),
      'event_origin', 'external',
      'registration_host_type', 'unknown'
    )
  ) AS row_value
),
inserted AS (
  INSERT INTO public.hackathons
  SELECT (payload.row_value).*
  FROM payload
  RETURNING id, registration_waitlist_enabled
)
INSERT INTO pg_temp._waitlist_default_result (id, enabled)
SELECT id, registration_waitlist_enabled
FROM inserted;

SELECT is(
  (SELECT enabled FROM pg_temp._waitlist_default_result LIMIT 1),
  false,
  'composite-row ingestion defaults an omitted waitlist flag to false'
);

DELETE FROM public.hackathons
WHERE id IN (SELECT id FROM pg_temp._waitlist_default_result);

SELECT * FROM finish();
ROLLBACK;
