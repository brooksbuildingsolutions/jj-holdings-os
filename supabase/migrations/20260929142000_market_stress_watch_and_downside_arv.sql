-- JJ Holdings OS — market-stress watch + downside ARV stress testing.
-- Purpose: watch Monmouth/Ocean distress and market weakening together without
-- treating a filing, sheriff-sale record, or stale comp as a deal recommendation.

create table if not exists public.market_stress_snapshots (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  county text not null check (upper(county) in ('MONMOUTH','OCEAN')),
  as_of_date date not null,
  active_inventory integer check (active_inventory is null or active_inventory >= 0),
  price_reductions integer check (price_reductions is null or price_reductions >= 0),
  median_days_on_market numeric check (median_days_on_market is null or median_days_on_market >= 0),
  median_closed_price numeric check (median_closed_price is null or median_closed_price >= 0),
  closed_price_per_sqft numeric check (closed_price_per_sqft is null or closed_price_per_sqft >= 0),
  median_list_price numeric check (median_list_price is null or median_list_price >= 0),
  source_name text,
  source_url text,
  source_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(owner_user_id, county, as_of_date)
);

create index if not exists market_stress_snapshots_owner_county_date_idx
  on public.market_stress_snapshots(owner_user_id, county, as_of_date desc);

alter table public.market_stress_snapshots enable row level security;
drop policy if exists market_stress_snapshots_select_own on public.market_stress_snapshots;
drop policy if exists market_stress_snapshots_insert_own on public.market_stress_snapshots;
drop policy if exists market_stress_snapshots_update_own on public.market_stress_snapshots;
drop policy if exists market_stress_snapshots_delete_own on public.market_stress_snapshots;
create policy market_stress_snapshots_select_own on public.market_stress_snapshots for select to authenticated using (owner_user_id=(select auth.uid()));
create policy market_stress_snapshots_insert_own on public.market_stress_snapshots for insert to authenticated with check (owner_user_id=(select auth.uid()));
create policy market_stress_snapshots_update_own on public.market_stress_snapshots for update to authenticated using (owner_user_id=(select auth.uid())) with check (owner_user_id=(select auth.uid()));
create policy market_stress_snapshots_delete_own on public.market_stress_snapshots for delete to authenticated using (owner_user_id=(select auth.uid()));

drop trigger if exists market_stress_snapshots_set_updated_at on public.market_stress_snapshots;
create trigger market_stress_snapshots_set_updated_at before update on public.market_stress_snapshots
for each row execute function public.set_updated_at();

create or replace view public.v_market_stress_dashboard with (security_invoker=true) as
with owners as (
  select distinct owner_user_id from public.public_signals
  union
  select distinct owner_user_id from public.market_stress_snapshots
),
county_grid as (
  select o.owner_user_id, c.county
  from owners o
  cross join (values ('Monmouth'::text),('Ocean'::text)) c(county)
),
ranked_snapshots as (
  select m.*,
         row_number() over (partition by m.owner_user_id, upper(m.county) order by m.as_of_date desc, m.updated_at desc) rn
  from public.market_stress_snapshots m
),
snapshots as (
  select owner_user_id,
         initcap(lower(county)) county,
         max(as_of_date) filter (where rn=1) current_as_of_date,
         max(as_of_date) filter (where rn=2) previous_as_of_date,
         max(active_inventory) filter (where rn=1) active_inventory,
         max(active_inventory) filter (where rn=2) previous_active_inventory,
         max(price_reductions) filter (where rn=1) price_reductions,
         max(price_reductions) filter (where rn=2) previous_price_reductions,
         max(median_days_on_market) filter (where rn=1) median_days_on_market,
         max(median_days_on_market) filter (where rn=2) previous_median_days_on_market,
         max(median_closed_price) filter (where rn=1) median_closed_price,
         max(median_closed_price) filter (where rn=2) previous_median_closed_price,
         max(closed_price_per_sqft) filter (where rn=1) closed_price_per_sqft,
         max(closed_price_per_sqft) filter (where rn=2) previous_closed_price_per_sqft,
         max(median_list_price) filter (where rn=1) median_list_price,
         max(median_list_price) filter (where rn=2) previous_median_list_price,
         max(source_name) filter (where rn=1) source_name,
         max(source_url) filter (where rn=1) source_url,
         max(source_note) filter (where rn=1) source_note,
         count(*) filter (where rn<=2) snapshot_count
  from ranked_snapshots
  group by owner_user_id, initcap(lower(county))
),
signals as (
  select owner_user_id,
         initcap(lower(county)) county,
         count(*) filter (
           where first_seen_at >= now()-interval '30 days'
             and (lower(signal_type) like '%lis_pendens%' or lower(signal_type) like '%lis pendens%')
         ) as lis_pendens_captured_30d,
         count(*) filter (
           where first_seen_at >= now()-interval '30 days'
             and lower(signal_type) in ('foreclosure_start','foreclosure_filing','foreclosure_complaint','foreclosure_listing_publication')
         ) as foreclosure_start_signals_30d,
         count(*) filter (
           where lower(signal_type)='sheriff_foreclosure_sale'
             and event_date >= now()
             and coalesce(event_status,'') !~* 'cancel|adjourn|hold|bankrupt|stayed'
         ) as sheriff_sale_pipeline,
         count(*) filter (
           where lower(signal_type)='sheriff_foreclosure_sale'
             and first_seen_at >= now()-interval '30 days'
         ) as new_sheriff_signals_30d,
         count(*) filter (
           where lower(signal_type)='sheriff_foreclosure_sale'
             and first_seen_at >= now()-interval '60 days'
             and first_seen_at < now()-interval '30 days'
         ) as previous_new_sheriff_signals_30d,
         min(first_seen_at) as earliest_signal_seen_at
  from public.public_signals
  where upper(coalesce(county,'')) in ('MONMOUTH','OCEAN')
  group by owner_user_id, initcap(lower(county))
),
feed_coverage as (
  select owner_user_id,
         case when jurisdiction ilike '%Monmouth%' then 'Monmouth' when jurisdiction ilike '%Ocean%' then 'Ocean' end county,
         bool_or(enabled and automation_mode in ('poll','bulk') and last_success_at >= now()-interval '7 days' and source_type in ('land_records','court_dockets')) as lis_pendens_feed_live,
         bool_or(enabled and automation_mode in ('poll','bulk') and last_success_at >= now()-interval '7 days' and source_type in ('public_notices','foreclosure')) as foreclosure_notice_feed_live,
         bool_or(enabled and automation_mode='poll' and last_success_at >= now()-interval '7 days' and source_type in ('foreclosure_sales','foreclosure')) as sheriff_feed_live
  from public.source_feeds
  where jurisdiction ilike '%Monmouth%' or jurisdiction ilike '%Ocean%'
  group by owner_user_id, case when jurisdiction ilike '%Monmouth%' then 'Monmouth' when jurisdiction ilike '%Ocean%' then 'Ocean' end
)
select g.owner_user_id,
       g.county,
       s.current_as_of_date,
       s.active_inventory,
       s.previous_active_inventory,
       case when s.active_inventory is not null and s.previous_active_inventory>0 then round(100.0*(s.active_inventory-s.previous_active_inventory)/s.previous_active_inventory,1) end active_inventory_change_pct,
       s.price_reductions,
       s.previous_price_reductions,
       case when s.price_reductions is not null and s.previous_price_reductions>0 then round(100.0*(s.price_reductions-s.previous_price_reductions)/s.previous_price_reductions,1) end price_reductions_change_pct,
       s.median_days_on_market,
       s.previous_median_days_on_market,
       case when s.median_days_on_market is not null and s.previous_median_days_on_market>0 then round(100.0*(s.median_days_on_market-s.previous_median_days_on_market)/s.previous_median_days_on_market,1) end median_days_on_market_change_pct,
       s.median_closed_price,
       s.previous_median_closed_price,
       case when s.median_closed_price is not null and s.previous_median_closed_price>0 then round(100.0*(s.median_closed_price-s.previous_median_closed_price)/s.previous_median_closed_price,1) end median_closed_price_change_pct,
       s.closed_price_per_sqft,
       s.previous_closed_price_per_sqft,
       case when s.closed_price_per_sqft is not null and s.previous_closed_price_per_sqft>0 then round(100.0*(s.closed_price_per_sqft-s.previous_closed_price_per_sqft)/s.previous_closed_price_per_sqft,1) end closed_price_per_sqft_change_pct,
       s.median_list_price,
       s.previous_median_list_price,
       coalesce(sig.lis_pendens_captured_30d,0) lis_pendens_captured_30d,
       coalesce(sig.foreclosure_start_signals_30d,0) foreclosure_start_signals_30d,
       coalesce(sig.sheriff_sale_pipeline,0) sheriff_sale_pipeline,
       coalesce(sig.new_sheriff_signals_30d,0) new_sheriff_signals_30d,
       coalesce(sig.previous_new_sheriff_signals_30d,0) previous_new_sheriff_signals_30d,
       sig.earliest_signal_seen_at,
       (coalesce(fc.lis_pendens_feed_live,false) or coalesce(fc.foreclosure_notice_feed_live,false)) early_foreclosure_feed_live,
       coalesce(fc.sheriff_feed_live,false) sheriff_feed_live,
       s.source_name,
       s.source_url,
       s.source_note,
       coalesce(s.snapshot_count,0) snapshot_count,
       case
         when coalesce(s.snapshot_count,0)<2 then 'BUILDING_BASELINE'
         when (s.active_inventory is null and s.price_reductions is null and s.median_days_on_market is null and s.median_closed_price is null) then 'MARKET_DATA_MISSING'
         else 'TREND_READY'
       end trend_status,
       s.previous_as_of_date,
       case when s.median_list_price is not null and s.previous_median_list_price>0 then round(100.0*(s.median_list_price-s.previous_median_list_price)/s.previous_median_list_price,1) end median_list_price_change_pct,
       coalesce(fc.lis_pendens_feed_live,false) lis_pendens_feed_live,
       coalesce(fc.foreclosure_notice_feed_live,false) foreclosure_notice_feed_live
from county_grid g
left join snapshots s on s.owner_user_id=g.owner_user_id and s.county=g.county
left join signals sig on sig.owner_user_id=g.owner_user_id and sig.county=g.county
left join feed_coverage fc on fc.owner_user_id=g.owner_user_id and fc.county=g.county;

create or replace view public.v_property_downside_arv with (security_invoker=true) as
select p.owner_user_id,
       p.id property_id,
       p.address_line1,
       p.municipality,
       p.county,
       am.id acquisition_model_id,
       am.arv current_arv,
       am.arv_basis,
       am.underwriting_status,
       case when am.arv is not null and am.arv>0 then round(am.arv*0.90) end downside_arv_10,
       case when am.arv is not null and am.arv>0 then round(am.arv*0.85) end downside_arv_15,
       case when am.arv is not null and am.arv>0 then round(am.arv*0.80) end downside_arv_20,
       case
         when am.id is null or am.arv is null or am.arv<=0 then 'ARV_MISSING'
         when coalesce(am.arv_basis,'')='' then 'ARV_BASIS_MISSING'
         when coalesce(am.underwriting_status,'Draft')='Draft' then 'DRAFT'
         else 'READY'
       end stress_test_status
from public.properties p
left join lateral (
  select a.*
  from public.acquisition_models a
  where a.owner_user_id=p.owner_user_id and a.property_id=p.id
  order by a.updated_at desc, a.created_at desc
  limit 1
) am on true;
