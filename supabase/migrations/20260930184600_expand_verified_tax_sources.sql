with owner as (
  select owner_user_id from public.territory_preferences limit 1
), rows(municipality, tax_url, tax_status, note) as (
  values
    ('Bradley Beach Borough','https://www.bradleybeachnj.gov/tax-collector/','Candidate','Official borough tax collector page verified 2026-09-30; publishes active tax-sale listings/notices.'),
    ('Brielle Borough','https://briellenj.gov/217/Tax-Collector','Reference','Official borough tax collector page verified 2026-09-30; delinquency/collection endpoint, but no specific current tax-sale listing was confirmed on-page.'),
    ('Colts Neck Township','https://coltsneck.org/departments/tax-collector/','Candidate','Official township tax collector page verified 2026-09-30; publishes tax-sale notices.'),
    ('Freehold Borough','https://freeholdboroughnj.gov/departments/finance/tax','Candidate','Official borough tax collector page verified 2026-09-30; states office handles the annual tax sale.'),
    ('Spring Lake Heights Borough','https://springlakehts.com/departments/tax-utility-collector/','Candidate','Official borough tax/utility page verified 2026-09-30; publishes annual tax-sale information and 2026 notice.'),
    ('Spring Lake Borough','https://www.springlakeboro.org/departments/tax','Candidate','Official borough tax page verified 2026-09-30; states unpaid prior-year charges are subject to tax sale.'),
    ('Little Egg Harbor Township','https://www.leht.com/tax-collector/','Candidate','Official township tax collector page verified 2026-09-30; explains accelerated tax-sale timing and delinquency process.'),
    ('Long Beach Township','https://www.longbeachtownship.com/tax-collectors-office/','Reference','Official township tax collector page verified 2026-09-30; useful delinquency endpoint, but current tax-sale listing was not confirmed on-page.'),
    ('Barnegat Light Borough','https://barnegatlight.org/departments/tax-collector-watersewer-collector/','Reference','Official borough tax/water-sewer collector page verified 2026-09-30; useful delinquency/utility endpoint, but current tax-sale listing was not confirmed on-page.'),
    ('Tuckerton Borough','https://tuckertonborough.com/government/departments/tax-and-utility-collections/','Candidate','Official borough tax/utility collection page verified 2026-09-30; publishes lien-sale/tax-sale listing information.')
)
insert into public.municipality_source_registry(
  owner_user_id, municipality_id, tax_sale_source_url, tax_sale_status,
  automation_mode, access_notes, last_verified_at, updated_at
)
select o.owner_user_id, c.id, r.tax_url, r.tax_status, 'research', r.note, now(), now()
from rows r
join public.municipality_catalog c on c.municipality=r.municipality
cross join owner o
on conflict (owner_user_id, municipality_id) do update set
  tax_sale_source_url=excluded.tax_sale_source_url,
  tax_sale_status=excluded.tax_sale_status,
  access_notes=case when public.municipality_source_registry.access_notes is null then excluded.access_notes else public.municipality_source_registry.access_notes || E'\n' || excluded.access_notes end,
  last_verified_at=excluded.last_verified_at,
  updated_at=now();
