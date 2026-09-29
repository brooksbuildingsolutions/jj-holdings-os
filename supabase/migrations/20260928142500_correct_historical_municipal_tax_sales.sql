-- Correct municipal sources that were successfully parsed but describe sales that
-- had already occurred before JJ discovered/imported the lists on 2026-09-28.
-- Historical records remain useful research evidence, but must not be ranked as current leads.

update public.public_signals
set event_date = '2026-06-08T12:00:00-04:00'::timestamptz,
    event_status = 'Scheduled tax-sale date passed; current redemption/status not verified',
    updated_at = now()
where signal_type = 'municipal_tax_sale'
  and county = 'Ocean'
  and municipality = 'Point Pleasant Borough';

update public.public_signals
set event_date = '2026-09-15T10:00:00-04:00'::timestamptz,
    source_published_at = '2026-08-24T12:00:00-04:00'::timestamptz,
    event_status = 'Scheduled tax-sale date passed; current redemption/status not verified',
    updated_at = now()
where signal_type = 'municipal_tax_sale'
  and county = 'Monmouth'
  and municipality = 'Long Branch City';

-- The direct Point Pleasant Borough list is a historical June 8, 2026 list.
-- Monitor the official Tax Collector page for a future list instead of repeatedly
-- ingesting that historical PDF as though it were the active source.
update public.municipality_source_registry r
set tax_sale_source_url = 'https://ptboro.com/departments/tax-collector/',
    access_notes = concat_ws(E'\n', nullif(r.access_notes,''), '2026-09-28: Reverted to the official Tax Collector page for ongoing monitoring after the linked 2026 PDF was confirmed to describe the June 8, 2026 historical sale.'),
    last_verified_at = now(),
    updated_at = now()
from public.municipality_catalog c
where c.id = r.municipality_id
  and c.county = 'Ocean'
  and c.municipality = 'Point Pleasant Borough';
