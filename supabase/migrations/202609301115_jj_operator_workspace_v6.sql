create table if not exists public.property_contacts (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  contact_role text not null default 'Owner' check (contact_role in ('Owner','Co-owner','Executor','Attorney','Agent','Other')),
  full_name text,
  mailing_address text,
  phone text,
  email text,
  source_url text,
  verification_status text not null default 'Unverified' check (verification_status in ('Unverified','Needs review','Verified')),
  do_not_contact boolean not null default false,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.property_contacts enable row level security;
create policy property_contacts_owner on public.property_contacts for all to authenticated using (owner_user_id = auth.uid()) with check (owner_user_id = auth.uid());
create index if not exists property_contacts_property_idx on public.property_contacts(property_id);
grant select, insert, update, delete on public.property_contacts to authenticated;

create table if not exists public.capital_partners (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  display_name text not null,
  entity_name text,
  contact_name text,
  email text,
  phone text,
  capital_type text not null default 'Debt' check (capital_type in ('Debt','Equity','Joint venture','Cash buyer')),
  amount_min numeric,
  amount_max numeric,
  target_counties text[] not null default array['Monmouth','Ocean']::text[],
  property_types text[] not null default array[]::text[],
  terms_summary text,
  proof_status text not null default 'Unverified' check (proof_status in ('Unverified','Requested','Verified','Expired')),
  proof_verified_at timestamptz,
  active boolean not null default true,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.capital_partners enable row level security;
create policy capital_partners_owner on public.capital_partners for all to authenticated using (owner_user_id = auth.uid()) with check (owner_user_id = auth.uid());
grant select, insert, update, delete on public.capital_partners to authenticated;

create table if not exists public.deal_capital_matches (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  deal_id uuid not null references public.deals(id) on delete cascade,
  capital_partner_id uuid not null references public.capital_partners(id) on delete cascade,
  match_status text not null default 'Prospect' check (match_status in ('Prospect','Contacted','Interested','Committed','Declined')),
  proposed_amount numeric,
  terms_summary text,
  proof_status text not null default 'Unverified' check (proof_status in ('Unverified','Requested','Verified','Expired')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(deal_id, capital_partner_id)
);
alter table public.deal_capital_matches enable row level security;
create policy deal_capital_matches_owner on public.deal_capital_matches for all to authenticated using (owner_user_id = auth.uid()) with check (owner_user_id = auth.uid());
grant select, insert, update, delete on public.deal_capital_matches to authenticated;
create index if not exists deal_capital_matches_deal_idx on public.deal_capital_matches(deal_id);

create table if not exists public.deal_legal_gates (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  deal_id uuid not null unique references public.deals(id) on delete cascade,
  foreclosure_rescue_screened boolean not null default false,
  foreclosure_rescue_applies boolean,
  assignment_strategy boolean not null default false,
  assignment_right_verified boolean not null default false,
  double_close_strategy boolean not null default false,
  funding_path_verified boolean not null default false,
  title_reviewed boolean not null default false,
  attorney_reviewed boolean not null default false,
  closing_path_confirmed boolean not null default false,
  legal_watch_checked_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.deal_legal_gates enable row level security;
create policy deal_legal_gates_owner on public.deal_legal_gates for all to authenticated using (owner_user_id = auth.uid()) with check (owner_user_id = auth.uid());
grant select, insert, update, delete on public.deal_legal_gates to authenticated;
create index if not exists deal_legal_gates_deal_idx on public.deal_legal_gates(deal_id);