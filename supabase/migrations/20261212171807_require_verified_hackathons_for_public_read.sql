DROP POLICY IF EXISTS hackathons_public_read_published_nonexpired ON public.hackathons;

CREATE POLICY hackathons_public_read_published_nonexpired
ON public.hackathons
FOR SELECT
TO anon, authenticated
USING (
  publication_status = 'published'
  AND is_cancelled IS DISTINCT FROM true
  AND (
    (event_end_at IS NOT NULL AND event_end_at >= now())
    OR (event_end_at IS NULL AND registration_deadline IS NOT NULL AND registration_deadline >= now())
    OR (event_end_at IS NULL AND registration_deadline IS NULL AND event_start_at IS NOT NULL AND event_start_at >= now())
    OR (event_end_at IS NULL AND registration_deadline IS NULL AND event_start_at IS NULL)
  )
  AND (
    (
      event_origin = 'external'
      AND verification_status = 'verified'
      AND registration_url IS NOT NULL
      AND registration_url_verified_at IS NOT NULL
      AND official_event_url IS NOT NULL
    )
    OR
    (
      event_origin = 'hosted'
      AND organizer_profile_id IS NOT NULL
      AND EXISTS (
        SELECT 1
        FROM public.organizer_profiles op
        WHERE op.id = hackathons.organizer_profile_id
          AND op.verification_status = 'verified'
      )
      AND public.hosted_event_ready_for_auto_publish(
        title,
        description,
        mode,
        location,
        official_event_url,
        registration_url,
        registration_host_type,
        registration_deadline,
        event_start_at,
        event_end_at
      )
    )
  )
);
