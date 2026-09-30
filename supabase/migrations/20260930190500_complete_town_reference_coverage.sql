with owner as (
  select owner_user_id from public.territory_preferences limit 1
), rows(municipality, home_url, tax_url, tax_status, note) as (
  values
    ('Avon-By-The-Sea Borough','http://avonbytheseanj.com',null,'Unmapped','Official borough website confirmed; a stable tax-sale/delinquency endpoint still needs verification.'),
    ('Farmingdale Borough','https://www.farmingdaleborough.org/',null,'Unmapped','Official borough website confirmed; a stable tax-sale/delinquency endpoint still needs verification.'),
    ('Loch Arbour Village','https://www.locharbournj.us/','https://www.locharbournj.us/','Reference','Official village website verified 2026-09-30; includes online tax payment, but no current tax-sale listing was confirmed.'),
    ('Matawan Borough','https://www.matawanborough.com/matawan/','https://www.matawanborough.com/matawan/Departments/Tax%20Collector/','Reference','Official borough Tax Collector path verified from borough navigation; finance page confirms the borough conducts tax sales on delinquent properties.'),
    ('Sea Bright Borough','https://www.seabrightnj.org/','https://www.seabrightnj.org/sbnj/Departments/Tax%20Department/','Reference','Official borough Tax Department page verified 2026-09-30; tax billing/delinquency reference, current tax-sale list not confirmed.'),
    ('Shrewsbury Borough','https://www.shrewsburyboro.com/','https://www.shrewsburyboro.com/snj/Departments/Departments%20Home/Departments%20Home/Finance%20%26%20Tax/','Reference','Official borough finance/tax page verified 2026-09-30; tax collection reference, current tax-sale list not confirmed.'),
    ('Shrewsbury Township','https://townshipofshrewsbury.com/','https://townshipofshrewsbury.com/index.html','Reference','Official NJ township site verified 2026-09-30; publishes current tax-payment notices, but no separate current tax-sale endpoint was confirmed.'),
    ('Union Beach Borough','https://www.unionbeachnj.gov/',null,'Unmapped','Official borough website verified; historical electronic tax-sale authorization found, but no current stable tax-sale endpoint was confirmed.'),
    ('Lakehurst Borough','http://www.lakehurst-nj.gov',null,'Unmapped','Official borough website confirmed by Ocean County government directory; stable current tax-sale endpoint still needs verification.'),
    ('Pine Beach Borough','https://www.pinebeachnj.gov/','https://www.pinebeachnj.gov/taxdepartment','Reference','Official borough Tax Department page verified 2026-09-30; tax/delinquency reference, current sale list not confirmed.'),
    ('Plumsted Township','https://www.plumsted.gov/','https://www.plumsted.gov/1193/Tax-Collector','Candidate','Official township Tax Collector page verified 2026-09-30; states unpaid municipal charges are subject to tax sale beginning November 11.'),
    ('South Toms River Borough','https://www.southtomsriver.org/','https://www.southtomsriver.org/onlinetaxsale','Candidate','Official borough Online Tax Sale page verified 2026-09-30; links the official tax-lien sale site and notice.')
)
insert into public.municipality_source_registry(
  owner_user_id, municipality_id, official_home_url, tax_sale_source_url, tax_sale_status,
  automation_mode, access_notes, last_verified_at, updated_at
)
select o.owner_user_id, c.id, r.home_url, r.tax_url, r.tax_status, 'research', r.note, now(), now()
from rows r
join public.municipality_catalog c on c.municipality=r.municipality
cross join owner o
on conflict (owner_user_id, municipality_id) do update set
  official_home_url=coalesce(excluded.official_home_url, public.municipality_source_registry.official_home_url),
  tax_sale_source_url=coalesce(excluded.tax_sale_source_url, public.municipality_source_registry.tax_sale_source_url),
  tax_sale_status=case when excluded.tax_sale_source_url is not null then excluded.tax_sale_status else public.municipality_source_registry.tax_sale_status end,
  access_notes=case when public.municipality_source_registry.access_notes is null then excluded.access_notes else public.municipality_source_registry.access_notes || E'\n' || excluded.access_notes end,
  last_verified_at=excluded.last_verified_at,
  updated_at=now();

create or replace view public.v_first_offer_source_readiness as
select
  count(*)::integer as municipality_count,
  count(*) filter (where coalesce(msr.official_home_url, msr.tax_sale_source_url, msr.vacant_property_source_url, msr.code_source_url, msr.water_sewer_source_url) is not null)::integer as towns_with_any_local_source,
  count(msr.tax_sale_source_url)::integer as tax_sale_sources,
  count(msr.vacant_property_source_url)::integer as vacancy_sources,
  count(msr.code_source_url)::integer as code_sources,
  count(msr.water_sewer_source_url)::integer as utility_sources,
  (count(msr.tax_sale_source_url) + count(msr.vacant_property_source_url) + count(msr.code_source_url) + count(msr.water_sewer_source_url))::integer as mapped_local_endpoints,
  (count(*) * 4)::integer as possible_local_endpoints
from public.municipality_catalog mc
left join public.municipality_source_registry msr on msr.municipality_id=mc.id
where upper(mc.county)=any(array['MONMOUTH'::text,'OCEAN'::text]);

grant select on public.v_first_offer_source_readiness to authenticated;
