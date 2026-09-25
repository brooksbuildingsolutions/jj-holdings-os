-- JJ Holdings OS — Ocean + Monmouth acquisition moat
-- Mirrors the live Supabase migration applied on 2026-09-24.

alter table public.property_intelligence
  add column if not exists marketability_score integer not null default 0 check (marketability_score between 0 and 100),
  add column if not exists rehab_confidence_score integer not null default 0 check (rehab_confidence_score between 0 and 100),
  add column if not exists title_confidence_score integer not null default 0 check (title_confidence_score between 0 and 100),
  add column if not exists territory_score integer not null default 0 check (territory_score between 0 and 100),
  add column if not exists missing_information jsonb not null default '[]'::jsonb,
  add column if not exists kill_factors jsonb not null default '[]'::jsonb,
  add column if not exists source_consensus jsonb not null default '{}'::jsonb,
  add column if not exists comp_analysis jsonb not null default '{}'::jsonb,
  add column if not exists freshness jsonb not null default '{}'::jsonb;

create table if not exists public.territory_preferences (
  owner_user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  state text not null default 'NJ',
  primary_counties text[] not null default array['Monmouth','Ocean']::text[],
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.territory_preferences enable row level security;
drop policy if exists territory_select_own on public.territory_preferences;
drop policy if exists territory_insert_own on public.territory_preferences;
drop policy if exists territory_update_own on public.territory_preferences;
create policy territory_select_own on public.territory_preferences for select to authenticated using (owner_user_id=(select auth.uid()));
create policy territory_insert_own on public.territory_preferences for insert to authenticated with check (owner_user_id=(select auth.uid()));
create policy territory_update_own on public.territory_preferences for update to authenticated using (owner_user_id=(select auth.uid())) with check (owner_user_id=(select auth.uid()));
drop trigger if exists territory_set_updated_at on public.territory_preferences;
create trigger territory_set_updated_at before update on public.territory_preferences for each row execute function public.set_updated_at();

create table if not exists public.rehab_estimates (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  deal_id uuid references public.deals(id) on delete set null,
  scope jsonb not null default '{}'::jsonb,
  low_total numeric(14,2) not null default 0,
  expected_total numeric(14,2) not null default 0,
  heavy_total numeric(14,2) not null default 0,
  materials_basis text not null default 'Lowe''s observed price book',
  labor_basis text not null default 'BBS operator assumptions',
  confidence integer not null default 0 check (confidence between 0 and 100),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(owner_user_id,property_id)
);
create index if not exists rehab_estimates_owner_idx on public.rehab_estimates(owner_user_id);
create index if not exists rehab_estimates_property_idx on public.rehab_estimates(property_id);
create index if not exists rehab_estimates_deal_idx on public.rehab_estimates(deal_id);
alter table public.rehab_estimates enable row level security;
drop policy if exists rehab_estimates_select_own on public.rehab_estimates;
drop policy if exists rehab_estimates_insert_own on public.rehab_estimates;
drop policy if exists rehab_estimates_update_own on public.rehab_estimates;
drop policy if exists rehab_estimates_delete_own on public.rehab_estimates;
create policy rehab_estimates_select_own on public.rehab_estimates for select to authenticated using(owner_user_id=(select auth.uid()));
create policy rehab_estimates_insert_own on public.rehab_estimates for insert to authenticated with check(owner_user_id=(select auth.uid()));
create policy rehab_estimates_update_own on public.rehab_estimates for update to authenticated using(owner_user_id=(select auth.uid())) with check(owner_user_id=(select auth.uid()));
create policy rehab_estimates_delete_own on public.rehab_estimates for delete to authenticated using(owner_user_id=(select auth.uid()));
drop trigger if exists rehab_estimates_set_updated_at on public.rehab_estimates;
create trigger rehab_estimates_set_updated_at before update on public.rehab_estimates for each row execute function public.set_updated_at();

create table if not exists public.acquisition_models (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  deal_id uuid references public.deals(id) on delete set null,
  arv numeric(14,2),
  rehab numeric(14,2) not null default 0,
  closing_costs numeric(14,2) not null default 0,
  financing_costs numeric(14,2) not null default 0,
  holding_costs numeric(14,2) not null default 0,
  taxes numeric(14,2) not null default 0,
  insurance numeric(14,2) not null default 0,
  sales_costs numeric(14,2) not null default 0,
  contingency numeric(14,2) not null default 0,
  target_profit numeric(14,2) not null default 0,
  price_ladder jsonb not null default '{}'::jsonb,
  assumptions_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(owner_user_id,property_id)
);
create index if not exists acquisition_models_owner_idx on public.acquisition_models(owner_user_id);
create index if not exists acquisition_models_property_idx on public.acquisition_models(property_id);
create index if not exists acquisition_models_deal_idx on public.acquisition_models(deal_id);
alter table public.acquisition_models enable row level security;
drop policy if exists acquisition_models_select_own on public.acquisition_models;
drop policy if exists acquisition_models_insert_own on public.acquisition_models;
drop policy if exists acquisition_models_update_own on public.acquisition_models;
drop policy if exists acquisition_models_delete_own on public.acquisition_models;
create policy acquisition_models_select_own on public.acquisition_models for select to authenticated using(owner_user_id=(select auth.uid()));
create policy acquisition_models_insert_own on public.acquisition_models for insert to authenticated with check(owner_user_id=(select auth.uid()));
create policy acquisition_models_update_own on public.acquisition_models for update to authenticated using(owner_user_id=(select auth.uid())) with check(owner_user_id=(select auth.uid()));
create policy acquisition_models_delete_own on public.acquisition_models for delete to authenticated using(owner_user_id=(select auth.uid()));
drop trigger if exists acquisition_models_set_updated_at on public.acquisition_models;
create trigger acquisition_models_set_updated_at before update on public.acquisition_models for each row execute function public.set_updated_at();

create or replace function public.calculate_acquisition_ladder(
  p_arv numeric,
  p_rehab numeric default 0,
  p_closing numeric default 0,
  p_financing numeric default 0,
  p_holding numeric default 0,
  p_taxes numeric default 0,
  p_insurance numeric default 0,
  p_sales numeric default 0,
  p_contingency numeric default 0,
  p_target_profit numeric default 0
) returns jsonb language sql immutable set search_path=public as $$
  with x as (
    select greatest(coalesce(p_arv,0),0)::numeric arv,
      (coalesce(p_rehab,0)+coalesce(p_closing,0)+coalesce(p_financing,0)+coalesce(p_holding,0)+coalesce(p_taxes,0)+coalesce(p_insurance,0)+coalesce(p_sales,0)+coalesce(p_contingency,0)+coalesce(p_target_profit,0))::numeric costs
  ), y as (select arv,greatest(arv-costs,0) target_max from x)
  select jsonb_build_object(
    'formula','ARV minus explicit costs and target profit; stronger tiers add 5%/10% ARV safety buffers and thin tier removes 5% buffer',
    'exceptional_max',greatest(target_max-(arv*0.10),0),
    'strong_max',greatest(target_max-(arv*0.05),0),
    'acceptable_max',target_max,
    'thin_max',greatest(target_max+(arv*0.05),0)
  ) from y;
$$;

create or replace view public.property_event_timeline with (security_invoker=true) as
select
  'signal:'||ps.id::text event_key, ps.owner_user_id, ps.property_id,
  'foreclosure'::text category, ps.signal_type::text event_type,
  concat_ws(' — ',replace(ps.signal_type,'_',' '),nullif(ps.event_status,''))::text title,
  ps.event_date effective_at, ps.first_seen_at observed_at, ps.source_url,
  sf.display_name source_name, ps.material_change material,
  case when coalesce((ps.facts->>'official_source')::boolean,false) then 'High' else 'Medium' end::text confidence,
  null::jsonb previous_value,
  jsonb_build_object('status',ps.event_status,'event_date',ps.event_date,'address',ps.address_line1,'sheriff_number',ps.sheriff_number,'case_number',ps.case_number) current_value
from public.public_signals ps left join public.source_feeds sf on sf.id=ps.source_feed_id
where ps.property_id is not null
union all
select
  'history:'||h.id::text,s.owner_user_id,s.property_id,'change','public_record_change','Public record changed',
  s.event_date,h.observed_at,s.source_url,sf.display_name,true,'High',h.snapshot,
  jsonb_build_object('status',s.event_status,'event_date',s.event_date,'address',s.address_line1,'sheriff_number',s.sheriff_number,'case_number',s.case_number)
from public.public_signal_history h
join public.public_signals s on s.id=h.signal_id
left join public.source_feeds sf on sf.id=s.source_feed_id
where s.property_id is not null and (
  coalesce(h.snapshot->>'event_status','') is distinct from coalesce(s.event_status,'') or
  coalesce(h.snapshot->>'event_date','') is distinct from coalesce(s.event_date::text,'') or
  coalesce(h.snapshot->>'address_line1','') is distinct from coalesce(s.address_line1,''))
union all
select
  'source:'||sr.id::text,sr.owner_user_id,sr.property_id,'evidence',sr.source_type,
  concat_ws(' — ',coalesce(sr.source_org,'Public source'),sr.source_type),
  sr.effective_date::timestamptz,sr.retrieved_at,sr.source_url,sr.source_org,false,
  coalesce(sr.match_confidence,'Medium'),null::jsonb,
  jsonb_build_object('reference_number',sr.reference_number,'verification_status',sr.verification_status,'notes',sr.notes)
from public.source_records sr;

create or replace view public.meaningful_property_changes with (security_invoker=true) as
select * from public.property_event_timeline where category='change' and material=true;

create or replace view public.target_public_signals with (security_invoker=true) as
select * from public.public_signals
where upper(coalesce(state,'NJ'))='NJ' and lower(coalesce(county,'')) in ('monmouth','ocean');

create index if not exists property_intelligence_property_idx on public.property_intelligence(property_id);
create index if not exists public_signals_property_idx on public.public_signals(property_id);
create index if not exists public_signal_history_owner_idx on public.public_signal_history(owner_user_id);

-- The deployed live migration also replaces recompute_property_intelligence and adds
-- refresh_property_consensus. Keep their production definitions synchronized from the
-- live Supabase project before changing scoring logic.
