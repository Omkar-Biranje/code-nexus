-- jsonb_populate_record(NULL::hackathons, payload) produces NULL for fields omitted
-- from the payload, even when the table column has a DEFAULT. Keep the required
-- waitlist flag safe for older ingestion workers and every other insert path.
ALTER TABLE public.hackathons
  ALTER COLUMN registration_waitlist_enabled SET DEFAULT false;

CREATE OR REPLACE FUNCTION public.default_hackathon_registration_waitlist_enabled()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $function$
BEGIN
  IF NEW.registration_waitlist_enabled IS NULL THEN
    NEW.registration_waitlist_enabled := false;
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_hackathons_registration_waitlist_default
  ON public.hackathons;

CREATE TRIGGER trg_hackathons_registration_waitlist_default
BEFORE INSERT ON public.hackathons
FOR EACH ROW
EXECUTE FUNCTION public.default_hackathon_registration_waitlist_enabled();

COMMENT ON FUNCTION public.default_hackathon_registration_waitlist_enabled()
IS 'Supplies the required false default when composite-row ingestion explicitly inserts NULL for an omitted waitlist flag.';
