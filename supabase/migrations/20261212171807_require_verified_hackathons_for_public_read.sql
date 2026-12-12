DROP POLICY IF EXISTS hackathons_public_read_published_nonexpired ON public.hackathons;

CREATE POLICY hackathons_public_read_published_nonexpired
ON public.hackathons
FOR SELECT
TO anon, authenticated
USING (
  publication_status = 'published'
  AND verification_status = 'verified'
  AND registration_url IS NOT NULL
  AND registration_url_verified_at IS NOT NULL
  AND official_event_url IS NOT NULL
  AND is_cancelled IS DISTINCT FROM true
  AND (
    (event_end_at IS NOT NULL AND event_end_at >= now())
    OR (event_end_at IS NULL AND registration_deadline IS NOT NULL AND registration_deadline >= now())
    OR (event_end_at IS NULL AND registration_deadline IS NULL AND event_start_at IS NOT NULL AND event_start_at >= now())
    OR (event_end_at IS NULL AND registration_deadline IS NULL AND event_start_at IS NULL)
  )
);
