-- Register additional official Ocean + Monmouth research sources.
-- Owner rows are inserted from existing source-feed owners; no generated IDs are hardcoded.

insert into public.source_feeds(owner_user_id,slug,display_name,jurisdiction,source_type,source_url,automation_mode,poll_minutes,enabled,metadata)
select owner_user_id,'ocean_tax_board_records','Ocean County Tax Board Property + Sales Search','Ocean County, NJ','tax_assessment_sales','https://tax.co.ocean.nj.us/','on_demand',null,true,
  jsonb_build_object('priority','high','use','assessment history, SR1A sales, tax-list facts, property characteristics','pii_policy','exclude owner names from automated enrichment')
from (select distinct owner_user_id from public.source_feeds) u
on conflict(owner_user_id,slug) do update set display_name=excluded.display_name,source_url=excluded.source_url,automation_mode=excluded.automation_mode,metadata=excluded.metadata,enabled=true;

insert into public.source_feeds(owner_user_id,slug,display_name,jurisdiction,source_type,source_url,automation_mode,poll_minutes,enabled,metadata)
select owner_user_id,'monmouth_tax_board_records','Monmouth County Consolidated Property / Tax Records','Monmouth County, NJ','tax_assessment_sales','https://oprs.co.monmouth.nj.us/Oprs/GooglewithUC/Default.aspx','on_demand',null,true,
  jsonb_build_object('priority','high','use','property, block/lot, tax-board, tax-map and assessment cross-checks','pii_policy','exclude owner names from automated enrichment')
from (select distinct owner_user_id from public.source_feeds) u
on conflict(owner_user_id,slug) do update set display_name=excluded.display_name,source_url=excluded.source_url,automation_mode=excluded.automation_mode,metadata=excluded.metadata,enabled=true;

update public.source_feeds
set metadata=coalesce(metadata,'{}'::jsonb)||jsonb_build_object('high_value_document_types',jsonb_build_array('LIS PENDENS','MORTGAGE','MORTGAGE MODIFICATION','MUNICIPAL TAX FORECLOSURE','MUNICIPAL TAX SALE CERTIFICATE','TAX SALE CERTIFICATE','DEED','WRIT OF EXECUTION','WARRANT OF SATISFACTION'))
where slug='ocean_clerk_land_records';

update public.source_feeds
set metadata=coalesce(metadata,'{}'::jsonb)||jsonb_build_object('high_value_document_types',jsonb_build_array('Lis Pendens','Mortgage','Mortgage Modification','Tax Sale Certificate','Deed','IRS Lien','Writ / Execution'),'title_search_warning','OPRS is informational; final title verification requires proper title work / county clerk process')
where slug='monmouth_clerk_oprs';
