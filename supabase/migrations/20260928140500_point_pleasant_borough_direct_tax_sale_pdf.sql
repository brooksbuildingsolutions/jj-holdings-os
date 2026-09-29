-- Point Pleasant Borough publishes its 2026 official tax-sale list as a PDF.
-- Prefer that property-level source over the general Tax Collector page.
update public.municipality_source_registry r
set tax_sale_source_url = 'https://ptboro.com/wp-content/uploads/2026/05/2026-Tax-Sale-List.pdf',
    access_notes = concat_ws(E'\n', nullif(r.access_notes,''), '2026-09-28: Direct official 2026 tax-sale PDF selected for property-level block/lot extraction; owner names are not stored.'),
    last_verified_at = now(),
    updated_at = now()
from public.municipality_catalog c
where c.id = r.municipality_id
  and c.county = 'Ocean'
  and c.municipality = 'Point Pleasant Borough';
