DO $migration$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'hackathons'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.hackathons;
  END IF;
END
$migration$;
