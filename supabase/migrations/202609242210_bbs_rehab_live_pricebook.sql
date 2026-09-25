-- JJ Holdings OS — BBS rehab estimator linked to current material prices

create table if not exists public.rehab_scope_items (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  rehab_estimate_id uuid not null references public.rehab_estimates(id) on delete cascade,
  category text not null,
  description text,
  material_item_id uuid references public.material_items(id) on delete set null,
  quantity_low numeric(14,3) not null default 0,
  quantity_expected numeric(14,3) not null default 0,
  quantity_heavy numeric(14,3) not null default 0,
  waste_pct numeric(7,3) not null default 10 check (waste_pct between 0 and 100),
  labor_unit_cost numeric(14,2) not null default 0,
  subcontract_low numeric(14,2) not null default 0,
  subcontract_expected numeric(14,2) not null default 0,
  subcontract_heavy numeric(14,2) not null default 0,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists rehab_scope_items_owner_idx on public.rehab_scope_items(owner_user_id);
create index if not exists rehab_scope_items_estimate_idx on public.rehab_scope_items(rehab_estimate_id);
create index if not exists rehab_scope_items_material_idx on public.rehab_scope_items(material_item_id);
alter table public.rehab_scope_items enable row level security;
drop policy if exists rehab_scope_items_select_own on public.rehab_scope_items;
drop policy if exists rehab_scope_items_insert_own on public.rehab_scope_items;
drop policy if exists rehab_scope_items_update_own on public.rehab_scope_items;
drop policy if exists rehab_scope_items_delete_own on public.rehab_scope_items;
create policy rehab_scope_items_select_own on public.rehab_scope_items for select to authenticated using(owner_user_id=(select auth.uid()));
create policy rehab_scope_items_insert_own on public.rehab_scope_items for insert to authenticated with check(owner_user_id=(select auth.uid()));
create policy rehab_scope_items_update_own on public.rehab_scope_items for update to authenticated using(owner_user_id=(select auth.uid())) with check(owner_user_id=(select auth.uid()));
create policy rehab_scope_items_delete_own on public.rehab_scope_items for delete to authenticated using(owner_user_id=(select auth.uid()));
drop trigger if exists rehab_scope_items_set_updated_at on public.rehab_scope_items;
create trigger rehab_scope_items_set_updated_at before update on public.rehab_scope_items for each row execute function public.set_updated_at();

create or replace view public.rehab_scope_costs with (security_invoker=true) as
select
  rsi.id,rsi.owner_user_id,rsi.rehab_estimate_id,rsi.category,rsi.description,rsi.material_item_id,
  mi.product_name,mi.unit as material_unit,
  cp.observed_price as current_material_unit_price,
  cp.observed_at as material_price_observed_at,
  cp.source_url as material_price_source_url,
  rsi.quantity_low,rsi.quantity_expected,rsi.quantity_heavy,rsi.waste_pct,rsi.labor_unit_cost,
  rsi.subcontract_low,rsi.subcontract_expected,rsi.subcontract_heavy,
  round((rsi.quantity_low*coalesce(cp.observed_price,0)*(1+rsi.waste_pct/100.0))+(rsi.quantity_low*rsi.labor_unit_cost)+rsi.subcontract_low,2) low_total,
  round((rsi.quantity_expected*coalesce(cp.observed_price,0)*(1+rsi.waste_pct/100.0))+(rsi.quantity_expected*rsi.labor_unit_cost)+rsi.subcontract_expected,2) expected_total,
  round((rsi.quantity_heavy*coalesce(cp.observed_price,0)*(1+rsi.waste_pct/100.0))+(rsi.quantity_heavy*rsi.labor_unit_cost)+rsi.subcontract_heavy,2) heavy_total,
  case when rsi.material_item_id is null then 'NO MATERIAL LINK'
       when cp.observed_price is null then 'PRICE MISSING'
       when cp.observed_at < now()-interval '72 hours' then 'PRICE STALE'
       else 'CURRENT' end price_status
from public.rehab_scope_items rsi
left join public.material_items mi on mi.id=rsi.material_item_id and mi.owner_user_id=rsi.owner_user_id
left join public.current_material_prices cp on cp.id=rsi.material_item_id and cp.owner_user_id=rsi.owner_user_id;

create or replace function public.recompute_rehab_estimate(p_rehab_estimate_id uuid)
returns public.rehab_estimates
language plpgsql security invoker set search_path=public as $$
declare
  v_uid uuid:=auth.uid();
  v_est public.rehab_estimates%rowtype;
  v_total integer:=0;
  v_priced integer:=0;
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  select * into v_est from public.rehab_estimates where id=p_rehab_estimate_id and owner_user_id=v_uid;
  if not found then raise exception 'Rehab estimate not found'; end if;
  select count(*),count(*) filter(where price_status='CURRENT' or material_item_id is null)
    into v_total,v_priced from public.rehab_scope_costs
    where rehab_estimate_id=p_rehab_estimate_id and owner_user_id=v_uid;
  update public.rehab_estimates set
    low_total=coalesce((select sum(low_total) from public.rehab_scope_costs where rehab_estimate_id=p_rehab_estimate_id and owner_user_id=v_uid),0),
    expected_total=coalesce((select sum(expected_total) from public.rehab_scope_costs where rehab_estimate_id=p_rehab_estimate_id and owner_user_id=v_uid),0),
    heavy_total=coalesce((select sum(heavy_total) from public.rehab_scope_costs where rehab_estimate_id=p_rehab_estimate_id and owner_user_id=v_uid),0),
    confidence=case when v_total=0 then 0 else least(100,round((v_priced::numeric/v_total::numeric)*100))::int end,
    materials_basis='Current Lowe''s observed price book when a material item is linked; manual labor/subcontract assumptions otherwise',
    updated_at=now()
  where id=p_rehab_estimate_id and owner_user_id=v_uid returning * into v_est;
  perform public.recompute_property_intelligence(v_est.property_id);
  return v_est;
end;
$$;
