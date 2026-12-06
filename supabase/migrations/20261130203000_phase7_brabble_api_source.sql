-- CODE NEXUS Phase 7: register the documented Brabble API as a disabled source.
-- No event records are seeded. The source stays disabled until its API key is added
-- to Supabase Function secrets and the staging ingestion run has been verified.

begin;

insert into public.ingestion_sources (
  name,
  source_type,
  base_url,
  is_enabled,
  config,
  notes
)
values (
  'Brabble.ai',
  'curated_api',
  'https://brabble.ai/api/listings',
  false,
  jsonb_build_object(
    'adapterType', 'brabble_json',
    'apiUrl', 'https://brabble.ai/api/listings?hub=hackathons',
    'documentationUrl', 'https://brabble.ai/developers',
    'allowedHosts', jsonb_build_array('brabble.ai'),
    'accessVerified', true,
    'termsReviewed', true,
    'trustedCurated', true,
    'pageSize', 200,
    'maxPages', 8,
    'maxRecords', 1500,
    'attributionRequired', true
  ),
  'Documented Brabble.ai hackathons API. Requires a per-account API key; store it only as the Supabase Function secret SOURCE_API_KEY_<SOURCE_UUID_WITH_UNDERSCORES>. Keep Brabble.ai attribution visible, link to the Brabble listing, and send participants to the outbound organiser/platform URL. Refresh according to the documented hourly snapshot and 1,000 requests/day limit. Source remains disabled pending secret setup and staging verification.'
)
on conflict (name) do nothing;

commit;
