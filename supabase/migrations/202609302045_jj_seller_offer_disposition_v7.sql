create table if not exists public.seller_situations (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  deal_id uuid references public.deals(id) on delete set null,
  conversation_status text not null default 'Not contacted' check (conversation_status in ('Not contacted','Contacted','Conversation started','Qualified','Follow-up','Not interested','Do not contact')),
  seller_goal text,
  desired_close_date date,
  occupancy_status text not null default 'Unknown' check (occupancy_status in ('Unknown','Owner occupied','Tenant occupied','Vacant','Partially occupied')),
  property_condition text,
  seller_stated_price numeric,
  seller_net_goal numeric,
  seller_stated_payoff numeric,
  seller_stated_other_liens numeric,
  delinquency_amount numeric,
  decision_makers text,
  move_out_needs text,
  tenant_notes text,
  repair_notes text,
  situation_notes text,
  conversation_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(owner_user_id, property_id)
);
alter table public.seller_situations enable row level security;
drop policy if exists seller_situations_owner on public.seller_situations;
create policy seller_situations_owner on public.seller_situations for all to authenticated using (owner_user_id=auth.uid()) with check (owner_user_id=auth.uid());
grant select,insert,update,delete on public.seller_situations to authenticated;
create index if not exists seller_situations_property_idx on public.seller_situations(property_id);
create index if not exists seller_situations_deal_idx on public.seller_situations(deal_id);

create table if not exists public.offer_scenarios (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  deal_id uuid references public.deals(id) on delete cascade,
  scenario_name text not null default 'Target',
  status text not null default 'Draft' check (status in ('Draft','Reviewed','Presented','Accepted','Rejected','Expired')),
  purchase_price numeric,
  estimated_market_value numeric,
  arv numeric,
  rehab numeric,
  estimated_payoff numeric,
  estimated_other_liens numeric,
  seller_closing_costs numeric not null default 0,
  seller_net_estimate numeric,
  investor_max_price numeric,
  desired_assignment_fee numeric not null default 0,
  end_buyer_price numeric,
  jj_gross_spread_estimate numeric,
  value_basis text,
  payoff_basis text,
  notes text,
  presented_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.offer_scenarios enable row level security;
drop policy if exists offer_scenarios_owner on public.offer_scenarios;
create policy offer_scenarios_owner on public.offer_scenarios for all to authenticated using (owner_user_id=auth.uid()) with check (owner_user_id=auth.uid());
grant select,insert,update,delete on public.offer_scenarios to authenticated;
create index if not exists offer_scenarios_property_idx on public.offer_scenarios(property_id,created_at desc);
create index if not exists offer_scenarios_deal_idx on public.offer_scenarios(deal_id,created_at desc);

create table if not exists public.deal_dispositions (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  deal_id uuid not null references public.deals(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  exit_strategy text not null default 'Undecided' check (exit_strategy in ('Undecided','Assignment','Double close','JJ acquisition','Investor JV','Retail listing / referral','Pass / terminate')),
  status text not null default 'Planning' check (status in ('Planning','Marketing to buyers','Buyer selected','Assignment signed','Closing scheduled','Closed','Passed')),
  asking_price_to_buyer numeric,
  selected_buyer_id uuid references public.capital_partners(id) on delete set null,
  contracted_buyer_price numeric,
  assignment_fee numeric,
  earnest_money numeric,
  buyer_inspection_deadline date,
  buyer_close_date date,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(owner_user_id,deal_id)
);
alter table public.deal_dispositions enable row level security;
drop policy if exists deal_dispositions_owner on public.deal_dispositions;
create policy deal_dispositions_owner on public.deal_dispositions for all to authenticated using (owner_user_id=auth.uid()) with check (owner_user_id=auth.uid());
grant select,insert,update,delete on public.deal_dispositions to authenticated;
create index if not exists deal_dispositions_property_idx on public.deal_dispositions(property_id);

create table if not exists public.deal_buyer_offers (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  deal_id uuid not null references public.deals(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  capital_partner_id uuid references public.capital_partners(id) on delete set null,
  buyer_name text,
  offer_price numeric not null,
  status text not null default 'Received' check (status in ('Received','Countered','Accepted','Rejected','Withdrawn')),
  proof_status text not null default 'Unverified' check (proof_status in ('Unverified','Requested','Verified','Expired')),
  closing_days integer,
  contingencies text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.deal_buyer_offers enable row level security;
drop policy if exists deal_buyer_offers_owner on public.deal_buyer_offers;
create policy deal_buyer_offers_owner on public.deal_buyer_offers for all to authenticated using (owner_user_id=auth.uid()) with check (owner_user_id=auth.uid());
grant select,insert,update,delete on public.deal_buyer_offers to authenticated;
create index if not exists deal_buyer_offers_deal_idx on public.deal_buyer_offers(deal_id,created_at desc);

create table if not exists public.deal_actuals (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  deal_id uuid not null references public.deals(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  actual_contract_price numeric,
  actual_assignment_fee numeric,
  actual_purchase_price numeric,
  actual_rehab numeric,
  actual_sale_price numeric,
  actual_holding_days integer,
  actual_profit numeric,
  closed_at date,
  lessons text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(owner_user_id,deal_id)
);
alter table public.deal_actuals enable row level security;
drop policy if exists deal_actuals_owner on public.deal_actuals;
create policy deal_actuals_owner on public.deal_actuals for all to authenticated using (owner_user_id=auth.uid()) with check (owner_user_id=auth.uid());
grant select,insert,update,delete on public.deal_actuals to authenticated;
create index if not exists deal_actuals_property_idx on public.deal_actuals(property_id);