with owner as (
  select owner_user_id from public.territory_preferences limit 1
), rows(municipality, tax_url, tax_status, note) as (
  values
    ('Allenhurst Borough','https://www.allenhurstnj.org/m/directory','Reference','Official borough directory verified 2026-09-30; identifies the Tax Collector. Use as reference until a stable tax-sale listing endpoint is confirmed.'),
    ('Allentown Borough','https://allentownboronj.com/?SEC=ACB71DD9-CC2F-4DAE-B413-341646711F57','Reference','Official borough tax collection page verified 2026-09-30; tax billing/delinquency reference, no current sale list confirmed on-page.'),
    ('Atlantic Highlands Borough','https://www.ahnj.com/ahnj/Departments/Poli','Reference','Official borough department directory verified 2026-09-30; tax collector reference. Separate tax-sale endpoint remains to be confirmed.'),
    ('Deal Borough','https://dealboroughnj.gov/public-notices/','Candidate','Official borough public notices page verified 2026-09-30; contains a 2026 Notice of Tax Sale.'),
    ('Englishtown Borough','https://www.englishtownnj.com/tax-office','Candidate','Official borough tax office page verified 2026-09-30; describes annual accelerated December tax sale and lien redemption.'),
    ('Interlaken Borough','https://www.interlakenboro.com/tax--finance.html','Reference','Official borough tax/finance page verified 2026-09-30; tax billing and delinquency reference; current sale list not confirmed on-page.'),
    ('Lake Como Borough','https://lakecomonj.org/home/page/12','Reference','Official borough offices page verified 2026-09-30; identifies tax/water-sewer collector and tax research links.'),
    ('Millstone Township','https://millstonenj.gov/departments/tax-collector/','Reference','Official township tax collector page verified 2026-09-30; delinquency reference, current tax-sale listing not confirmed on-page.'),
    ('Monmouth Beach Borough','https://www.monmouthbeach.org/tax-collector/','Candidate','Official borough tax collector page verified 2026-09-30; publishes 2026 tax-sale notice and website.'),
    ('Roosevelt Borough','https://www.rooseveltnj.us/Departments/tax-collector','Candidate','Official borough tax collector page verified 2026-09-30; states annual tax sale is used to enforce unpaid municipal charges.'),
    ('Sea Girt Borough','https://www.seagirt-nj.gov/tax-collector','Reference','Official borough tax collector page verified 2026-09-30; delinquency reference, current sale list not confirmed on-page.'),
    ('Upper Freehold Township','https://uftnj.com/departments/tax-collector/','Reference','Official township tax collector page verified 2026-09-30; delinquency and online-account reference, current sale list not confirmed on-page.'),
    ('Eagleswood Township','https://eagleswoodtwpnj.us/twp-business/','Reference','Official township business/tax office page verified 2026-09-30; tax enforcement/delinquency reference, current sale list not confirmed on-page.'),
    ('Ocean Gate Borough','https://oceangatenjgov.com/tax-%2F-water-%2F-sewer','Candidate','Official borough tax/water/sewer page verified 2026-09-30; publishes tax-sale timing/history and lien-sale details.')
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
