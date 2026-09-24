-- JJ Holdings OS — Phase 2 secure foundation
-- Apply in a NEW Supabase project before entering real property records.
-- This schema intentionally excludes homeowner/contact PII.

create extension if not exists pgcrypto;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create table if not exists public.properties (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  address_line1 text not null,
  municipality text,
  county text,
  state text not null default 'NJ',
  zip text,
  block text,
  lot text,
  qualifier text,
  property_type text,
  verification_status text not null default 'Unverified'
    check (verification_status in ('Unverified','Needs review','Verified')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.deals (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  lead_source text,
  stage text not null default 'Research'
    check (stage in (
      'Research','Underwriting','Due diligence','Offer preparation','Offer submitted',
      'Under contract','Closing','Renovation','Listed','Sold / closed','Hold / passed'
    )),
  status text not null default 'Active',
  next_action text,
  deadline timestamptz,
  risk_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  deal_id uuid references public.deals(id) on delete cascade,
  title text not null,
  priority text not null default 'Normal'
    check (priority in ('Low','Normal','High')),
  status text not null default 'Open'
    check (status in ('Open','In progress','Blocked','Done')),
  due_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.source_records (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  source_type text not null,
  source_org text,
  source_url text,
  reference_number text,
  retrieved_at timestamptz not null default now(),
  effective_date date,
  match_confidence text check (match_confidence in ('Low','Medium','High') or match_confidence is null),
  verification_status text not null default 'Unverified'
    check (verification_status in ('Unverified','Needs review','Verified')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.underwriting_scenarios (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  deal_id uuid not null references public.deals(id) on delete cascade,
  scenario_name text not null default 'Base case',
  estimated_resale_price numeric(14,2),
  proposed_purchase_price numeric(14,2),
  lien_payoff_assumption numeric(14,2),
  taxes_assessments numeric(14,2),
  renovation_budget numeric(14,2),
  contingency numeric(14,2),
  financing_costs numeric(14,2),
  holding_costs numeric(14,2),
  buying_costs numeric(14,2),
  selling_costs numeric(14,2),
  other_costs numeric(14,2),
  target_profit numeric(14,2),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.rehab_projects (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  deal_id uuid not null references public.deals(id) on delete cascade,
  vendor_name text not null default 'Brooks Building Solutions LLC',
  written_scope text,
  base_contract_amount numeric(14,2),
  approved_change_orders numeric(14,2) not null default 0,
  paid_to_date numeric(14,2) not null default 0,
  status text not null default 'Planning'
    check (status in ('Planning','Approved','In progress','Punch list','Complete','On hold')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists properties_owner_idx on public.properties(owner_user_id);
create index if not exists deals_owner_idx on public.deals(owner_user_id);
create index if not exists deals_property_idx on public.deals(property_id);
create index if not exists tasks_owner_idx on public.tasks(owner_user_id);
create index if not exists tasks_deal_idx on public.tasks(deal_id);
create index if not exists source_records_owner_idx on public.source_records(owner_user_id);
create index if not exists source_records_property_idx on public.source_records(property_id);
create index if not exists underwriting_owner_idx on public.underwriting_scenarios(owner_user_id);
create index if not exists rehab_owner_idx on public.rehab_projects(owner_user_id);

alter table public.properties enable row level security;
alter table public.deals enable row level security;
alter table public.tasks enable row level security;
alter table public.source_records enable row level security;
alter table public.underwriting_scenarios enable row level security;
alter table public.rehab_projects enable row level security;

-- Every table is private-by-default: authenticated users can only access rows they own.
create policy "properties_select_own" on public.properties for select to authenticated using (owner_user_id = auth.uid());
create policy "properties_insert_own" on public.properties for insert to authenticated with check (owner_user_id = auth.uid());
create policy "properties_update_own" on public.properties for update to authenticated using (owner_user_id = auth.uid()) with check (owner_user_id = auth.uid());
create policy "properties_delete_own" on public.properties for delete to authenticated using (owner_user_id = auth.uid());

create policy "deals_select_own" on public.deals for select to authenticated using (owner_user_id = auth.uid());
create policy "deals_insert_own" on public.deals for insert to authenticated with check (owner_user_id = auth.uid());
create policy "deals_update_own" on public.deals for update to authenticated using (owner_user_id = auth.uid()) with check (owner_user_id = auth.uid());
create policy "deals_delete_own" on public.deals for delete to authenticated using (owner_user_id = auth.uid());

create policy "tasks_select_own" on public.tasks for select to authenticated using (owner_user_id = auth.uid());
create policy "tasks_insert_own" on public.tasks for insert to authenticated with check (owner_user_id = auth.uid());
create policy "tasks_update_own" on public.tasks for update to authenticated using (owner_user_id = auth.uid()) with check (owner_user_id = auth.uid());
create policy "tasks_delete_own" on public.tasks for delete to authenticated using (owner_user_id = auth.uid());

create policy "sources_select_own" on public.source_records for select to authenticated using (owner_user_id = auth.uid());
create policy "sources_insert_own" on public.source_records for insert to authenticated with check (owner_user_id = auth.uid());
create policy "sources_update_own" on public.source_records for update to authenticated using (owner_user_id = auth.uid()) with check (owner_user_id = auth.uid());
create policy "sources_delete_own" on public.source_records for delete to authenticated using (owner_user_id = auth.uid());

create policy "underwriting_select_own" on public.underwriting_scenarios for select to authenticated using (owner_user_id = auth.uid());
create policy "underwriting_insert_own" on public.underwriting_scenarios for insert to authenticated with check (owner_user_id = auth.uid());
create policy "underwriting_update_own" on public.underwriting_scenarios for update to authenticated using (owner_user_id = auth.uid()) with check (owner_user_id = auth.uid());
create policy "underwriting_delete_own" on public.underwriting_scenarios for delete to authenticated using (owner_user_id = auth.uid());

create policy "rehab_select_own" on public.rehab_projects for select to authenticated using (owner_user_id = auth.uid());
create policy "rehab_insert_own" on public.rehab_projects for insert to authenticated with check (owner_user_id = auth.uid());
create policy "rehab_update_own" on public.rehab_projects for update to authenticated using (owner_user_id = auth.uid()) with check (owner_user_id = auth.uid());
create policy "rehab_delete_own" on public.rehab_projects for delete to authenticated using (owner_user_id = auth.uid());

create trigger properties_set_updated_at before update on public.properties for each row execute function public.set_updated_at();
create trigger deals_set_updated_at before update on public.deals for each row execute function public.set_updated_at();
create trigger tasks_set_updated_at before update on public.tasks for each row execute function public.set_updated_at();
create trigger sources_set_updated_at before update on public.source_records for each row execute function public.set_updated_at();
create trigger underwriting_set_updated_at before update on public.underwriting_scenarios for each row execute function public.set_updated_at();
create trigger rehab_set_updated_at before update on public.rehab_projects for each row execute function public.set_updated_at();

-- Recommended Supabase project settings outside SQL:
-- 1. Disable public sign-up after the owner account is created/invited.
-- 2. Require strong passwords and MFA when available.
-- 3. Keep service-role keys server-side only.
-- 4. Do not add homeowner/contact PII until a separate security/privacy review.
