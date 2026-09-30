create table if not exists public.property_contact_attempts (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  contact_id uuid references public.property_contacts(id) on delete set null,
  attempted_at timestamptz not null default now(),
  method text not null default 'Call' check (method in ('Call','Email','Mail','Door','Other')),
  outcome text not null default 'No answer' check (outcome in ('No answer','Left message','Spoke','Interested','Not interested','Wrong contact','Do not contact','Other')),
  notes text,
  next_followup_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.property_contact_attempts enable row level security;
create policy property_contact_attempts_owner on public.property_contact_attempts for all to authenticated using (owner_user_id = auth.uid()) with check (owner_user_id = auth.uid());
grant select, insert, update, delete on public.property_contact_attempts to authenticated;
create index if not exists property_contact_attempts_property_idx on public.property_contact_attempts(property_id, attempted_at desc);

create table if not exists public.deal_documents (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  deal_id uuid references public.deals(id) on delete cascade,
  category text not null default 'Other' check (category in ('Title','Tax','Foreclosure','Contract','Closing','Rehab','Capital','Photo','Other')),
  label text not null,
  document_url text,
  status text not null default 'Received' check (status in ('Draft','Received','Reviewed','Final')),
  source_org text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.deal_documents enable row level security;
create policy deal_documents_owner on public.deal_documents for all to authenticated using (owner_user_id = auth.uid()) with check (owner_user_id = auth.uid());
grant select, insert, update, delete on public.deal_documents to authenticated;
create index if not exists deal_documents_property_idx on public.deal_documents(property_id, created_at desc);
create index if not exists deal_documents_deal_idx on public.deal_documents(deal_id, created_at desc);