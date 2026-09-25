-- Phase 5.4: official 86-municipality coverage matrix for Monmouth + Ocean.
-- Directory seeds are county-official. Individual tax/vacancy/code/utility endpoints remain Unmapped until verified.
create table if not exists public.municipality_catalog (
  id uuid primary key default gen_random_uuid(),
  county text not null check(county in ('Monmouth','Ocean')),
  municipality text not null,
  county_directory_url text not null,
  created_at timestamptz not null default now(),
  unique(county,municipality)
);
create table if not exists public.municipality_source_registry (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null default auth.uid(),
  municipality_id uuid not null references public.municipality_catalog(id) on delete cascade,
  official_home_url text,
  tax_sale_source_url text,
  vacant_property_source_url text,
  code_source_url text,
  water_sewer_source_url text,
  tax_sale_status text not null default 'Unmapped',
  vacant_property_status text not null default 'Unmapped',
  code_status text not null default 'Unmapped',
  water_sewer_status text not null default 'Unmapped',
  automation_mode text not null default 'research',
  access_notes text,
  last_verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(owner_user_id,municipality_id)
);
create table if not exists public.opra_requests (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null default auth.uid(),
  municipality_id uuid not null references public.municipality_catalog(id) on delete cascade,
  request_type text not null,
  submitted_at date,
  due_at date,
  status text not null default 'Draft',
  response_received_at date,
  response_reference text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.municipality_catalog enable row level security;
alter table public.municipality_source_registry enable row level security;
alter table public.opra_requests enable row level security;
drop policy if exists municipality_catalog_read on public.municipality_catalog;
create policy municipality_catalog_read on public.municipality_catalog for select to authenticated using(true);
drop policy if exists municipality_source_registry_own on public.municipality_source_registry;
create policy municipality_source_registry_own on public.municipality_source_registry for all using(owner_user_id=(select auth.uid())) with check(owner_user_id=(select auth.uid()));
drop policy if exists opra_requests_own on public.opra_requests;
create policy opra_requests_own on public.opra_requests for all using(owner_user_id=(select auth.uid())) with check(owner_user_id=(select auth.uid()));

insert into public.municipality_catalog(county,municipality,county_directory_url)
select 'Monmouth',x,'https://www.co.monmouth.nj.us/page.aspx?ID=46' from unnest(array[
'Aberdeen Township','Allenhurst Borough','Allentown Borough','Asbury Park City','Atlantic Highlands Borough','Avon-By-The-Sea Borough','Belmar Borough','Bradley Beach Borough','Brielle Borough','Colts Neck Township','Deal Borough','Eatontown Borough','Englishtown Borough','Fair Haven Borough','Farmingdale Borough','Freehold Borough','Freehold Township','Hazlet Township','Highlands Borough','Holmdel Township','Howell Township','Interlaken Borough','Keansburg Borough','Keyport Borough','Lake Como Borough','Little Silver Borough','Loch Arbour Village','Long Branch City','Manalapan Township','Manasquan Borough','Marlboro Township','Matawan Borough','Middletown Township','Millstone Township','Monmouth Beach Borough','Neptune City Borough','Neptune Township','Ocean Township','Oceanport Borough','Red Bank Borough','Roosevelt Borough','Rumson Borough','Sea Bright Borough','Sea Girt Borough','Shrewsbury Borough','Shrewsbury Township','Spring Lake Borough','Spring Lake Heights Borough','Tinton Falls Borough','Union Beach Borough','Upper Freehold Township','Wall Township','West Long Branch Borough']::text[]) x
on conflict(county,municipality) do update set county_directory_url=excluded.county_directory_url;

insert into public.municipality_catalog(county,municipality,county_directory_url)
select 'Ocean',x,'https://www.co.ocean.nj.us/WebContentFiles/Towns.pdf' from unnest(array[
'Barnegat Township','Barnegat Light Borough','Bay Head Borough','Beach Haven Borough','Beachwood Borough','Berkeley Township','Brick Township','Eagleswood Township','Harvey Cedars Borough','Island Heights Borough','Jackson Township','Lacey Township','Lakehurst Borough','Lakewood Township','Lavallette Borough','Little Egg Harbor Township','Long Beach Township','Manchester Township','Mantoloking Borough','Ocean Gate Borough','Ocean Township','Pine Beach Borough','Plumsted Township','Point Pleasant Borough','Point Pleasant Beach Borough','Seaside Heights Borough','Seaside Park Borough','Ship Bottom Borough','South Toms River Borough','Stafford Township','Surf City Borough','Toms River Township','Tuckerton Borough']::text[]) x
on conflict(county,municipality) do update set county_directory_url=excluded.county_directory_url;

create or replace view public.v_municipality_early_signal_coverage with (security_invoker=true) as
select c.id municipality_id,c.county,c.municipality,c.county_directory_url,
       r.official_home_url,r.tax_sale_source_url,r.vacant_property_source_url,r.code_source_url,r.water_sewer_source_url,
       coalesce(r.tax_sale_status,'Unmapped') tax_sale_status,
       coalesce(r.vacant_property_status,'Unmapped') vacant_property_status,
       coalesce(r.code_status,'Unmapped') code_status,
       coalesce(r.water_sewer_status,'Unmapped') water_sewer_status,
       coalesce(r.automation_mode,'research') automation_mode,r.last_verified_at,
       ((r.tax_sale_source_url is not null)::int+(r.vacant_property_source_url is not null)::int+(r.code_source_url is not null)::int+(r.water_sewer_source_url is not null)::int) mapped_source_count
from public.municipality_catalog c
left join public.municipality_source_registry r on r.municipality_id=c.id and r.owner_user_id=(select auth.uid());
