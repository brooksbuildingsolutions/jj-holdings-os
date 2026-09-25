-- Phase 5.2: investor-ready truth, underwriting, rehab scope, and measurable source edge.

alter table public.acquisition_models
  add column if not exists assumed_purchase_price numeric,
  add column if not exists underwriting_status text not null default 'Draft',
  add column if not exists arv_basis text;

alter table public.rehab_estimates
  add column if not exists estimate_status text not null default 'Draft',
  add column if not exists site_inspected boolean not null default false,
  add column if not exists scope_basis text,
  add column if not exists building_sqft numeric;

alter table public.rehab_scope_items
  add column if not exists cost_low numeric not null default 0,
  add column if not exists cost_expected numeric not null default 0,
  add column if not exists cost_heavy numeric not null default 0,
  add column if not exists unit_basis text;

create table if not exists public.competitor_observations (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null default auth.uid(),
  property_id uuid not null references public.properties(id) on delete cascade,
  competitor_name text not null,
  observed_at timestamptz not null,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.competitor_observations enable row level security;
drop policy if exists competitor_observations_select_own on public.competitor_observations;
drop policy if exists competitor_observations_insert_own on public.competitor_observations;
drop policy if exists competitor_observations_update_own on public.competitor_observations;
drop policy if exists competitor_observations_delete_own on public.competitor_observations;
create policy competitor_observations_select_own on public.competitor_observations for select using (owner_user_id=(select auth.uid()));
create policy competitor_observations_insert_own on public.competitor_observations for insert with check (owner_user_id=(select auth.uid()));
create policy competitor_observations_update_own on public.competitor_observations for update using (owner_user_id=(select auth.uid())) with check (owner_user_id=(select auth.uid()));
create policy competitor_observations_delete_own on public.competitor_observations for delete using (owner_user_id=(select auth.uid()));
create index if not exists competitor_observations_property_idx on public.competitor_observations(property_id);

create or replace view public.v_source_edge_summary with (security_invoker=true) as
select ps.owner_user_id,
       sf.id source_feed_id,
       sf.display_name,
       sf.jurisdiction,
       sf.source_type,
       sf.automation_mode,
       sf.poll_minutes,
       count(*) records_seen,
       count(*) filter (where ps.material_change) material_changes,
       count(*) filter (where ps.property_id is not null) linked_records,
       count(*) filter (where ps.source_published_at is not null) latency_samples,
       round((percentile_cont(0.5) within group (order by extract(epoch from (ps.first_seen_at-ps.source_published_at))/60.0) filter (where ps.source_published_at is not null))::numeric,1) median_latency_minutes,
       round((percentile_cont(0.95) within group (order by extract(epoch from (ps.first_seen_at-ps.source_published_at))/60.0) filter (where ps.source_published_at is not null))::numeric,1) p95_latency_minutes,
       sf.last_checked_at,
       sf.last_success_at,
       sf.last_error
from public.public_signals ps
join public.source_feeds sf on sf.id=ps.source_feed_id
group by ps.owner_user_id,sf.id,sf.display_name,sf.jurisdiction,sf.source_type,sf.automation_mode,sf.poll_minutes,sf.last_checked_at,sf.last_success_at,sf.last_error;

create or replace view public.v_investor_deal_snapshot with (security_invoker=true) as
select p.owner_user_id,
       p.id property_id,
       p.address_line1,p.municipality,p.county,p.block,p.lot,p.verification_status,
       pi.opportunity_score operational_priority,
       pi.why_now,pi.next_best_action,pi.missing_information,pi.kill_factors,
       pi.parcel_facts,pi.comp_analysis,pi.environment_facts,pi.flood_facts,
       am.id acquisition_model_id,
       am.assumed_purchase_price,am.arv,am.arv_basis,am.rehab,
       am.closing_costs,am.financing_costs,am.holding_costs,am.taxes,am.insurance,am.sales_costs,am.contingency,am.target_profit,
       am.underwriting_status,am.assumptions_note,
       re.id rehab_estimate_id,re.low_total rehab_low,re.expected_total rehab_expected,re.heavy_total rehab_heavy,
       re.confidence rehab_confidence,re.estimate_status rehab_status,re.site_inspected,re.scope_basis,re.building_sqft,re.notes rehab_notes,
       case when am.arv is not null and am.assumed_purchase_price is not null
            then am.arv-(am.assumed_purchase_price+am.rehab+am.closing_costs+am.financing_costs+am.holding_costs+am.taxes+am.insurance+am.sales_costs+am.contingency) end modeled_profit,
       case when am.arv is not null and am.assumed_purchase_price is not null
                 and (am.assumed_purchase_price+am.rehab+am.closing_costs+am.financing_costs+am.holding_costs+am.taxes+am.insurance+am.sales_costs+am.contingency)>0
            then round(100*(am.arv-(am.assumed_purchase_price+am.rehab+am.closing_costs+am.financing_costs+am.holding_costs+am.taxes+am.insurance+am.sales_costs+am.contingency))/(am.assumed_purchase_price+am.rehab+am.closing_costs+am.financing_costs+am.holding_costs+am.taxes+am.insurance+am.sales_costs+am.contingency),1) end modeled_roi_pct
from public.properties p
left join public.property_intelligence pi on pi.property_id=p.id and pi.owner_user_id=p.owner_user_id
left join public.acquisition_models am on am.property_id=p.id and am.owner_user_id=p.owner_user_id
left join public.rehab_estimates re on re.property_id=p.id and re.owner_user_id=p.owner_user_id;

-- Source-control the live display-safe What Changed view. Keep existing column order for CREATE OR REPLACE compatibility.
create or replace view public.meaningful_property_changes with (security_invoker=true) as
select pet.event_key,pet.owner_user_id,pet.property_id,pet.category,pet.event_type,pet.title,pet.effective_at,pet.observed_at,pet.source_url,pet.source_name,pet.material,pet.confidence,pet.previous_value,pet.current_value,
       coalesce(pet.current_value->>'address',p.address_line1) address_line1,
       p.municipality,p.county,
       coalesce(nullif(pet.previous_value->>'event_status',''),nullif(pet.previous_value->>'address_line1',''),nullif(pet.previous_value->>'event_date',''),'Previous record') previous_display,
       concat_ws(' · ',nullif(pet.current_value->>'status',''),nullif(pet.current_value->>'address',''),nullif(pet.current_value->>'event_date','')) current_display
from public.property_event_timeline pet
left join public.properties p on p.id=pet.property_id
where pet.category='change' and pet.material=true;
