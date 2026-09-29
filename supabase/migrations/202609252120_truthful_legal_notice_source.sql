-- The statewide legal-notices directory is a reference directory, not a verified
-- property-level collector. Do not report it as a healthy automated feed until a
-- collector that actually parses and verifies records exists.

update public.source_feeds
set automation_mode='manual',
    poll_minutes=null,
    last_checked_at=null,
    last_success_at=null,
    last_error=null,
    metadata=coalesce(metadata,'{}'::jsonb)||jsonb_build_object(
      'automation_status','reference-only until a verified collector is implemented'
    )
where slug='nj_statewide_legal_notices';
