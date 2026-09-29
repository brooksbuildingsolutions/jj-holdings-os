update public.source_feeds sf
set
  automation_mode = 'poll',
  poll_minutes = 5,
  last_checked_at = (
    select max(c.last_checked_at)
    from public.municipality_source_checks c
    join public.municipality_catalog m on m.id = c.municipality_id
    where lower(m.municipality) = 'jackson township'
      and c.category = 'tax_sale'
  ),
  last_success_at = (
    select max(c.last_success_at)
    from public.municipality_source_checks c
    join public.municipality_catalog m on m.id = c.municipality_id
    where lower(m.municipality) = 'jackson township'
      and c.category = 'tax_sale'
  ),
  last_error = null,
  metadata = coalesce(sf.metadata, '{}'::jsonb) || jsonb_build_object(
    'automation_status', 'monitored every 5 minutes; extractor scheduled every 5 minutes',
    'monitor_source', 'municipality_source_checks'
  )
where sf.slug = 'municipal_ocean_jackson_township_tax_sale';
