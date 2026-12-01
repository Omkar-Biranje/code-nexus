-- Restore genuine event-page descriptions that had explicit extraction evidence
-- before the metadata overview was backfilled. Do not restore low-value one-line taglines.
update public.hackathons h
set description = e.extracted_fields ->> 'description',
    description_source = 'enriched_page',
    last_updated_at = now()
from public.hackathon_enrichment e
where e.hackathon_id = h.id
  and h.source_name = 'Brabble.ai'
  and h.description like 'Metadata overview:%'
  and e.field_sources ? 'description'
  and length(trim(coalesce(e.extracted_fields ->> 'description', ''))) >= 100
  and e.field_sources -> 'description' ->> 'url' is not null
  and e.field_sources -> 'description' ->> 'method' is not null
  and (e.extracted_fields ->> 'description') !~* '(via (unstop|devpost|hack2skill|brabble)|register before the deadline|free to browse|no account required|cookie policy|privacy policy|terms of service)';
