create table if not exists public.municipality_source_checks (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null,
  municipality_id uuid not null references public.municipality_catalog(id) on delete cascade,
  category text not null check (category in ('tax_sale','vacant_property','code','water_sewer')),
  source_url text not null,
  content_hash text,
  http_status integer,
  last_checked_at timestamptz,
  last_success_at timestamptz,
  last_changed_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(owner_user_id, municipality_id, category)
);

create table if not exists public.municipality_source_changes (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null,
  municipality_id uuid not null references public.municipality_catalog(id) on delete cascade,
  category text not null,
  source_url text not null,
  prior_hash text,
  new_hash text not null,
  detected_at timestamptz not null default now()
);

alter table public.municipality_source_checks enable row level security;
alter table public.municipality_source_changes enable row level security;

drop policy if exists municipality_source_checks_select_own on public.municipality_source_checks;
create policy municipality_source_checks_select_own on public.municipality_source_checks for select to authenticated using (owner_user_id = auth.uid());

drop policy if exists municipality_source_changes_select_own on public.municipality_source_changes;
create policy municipality_source_changes_select_own on public.municipality_source_changes for select to authenticated using (owner_user_id = auth.uid());

grant select on public.municipality_source_checks to authenticated;
grant select on public.municipality_source_changes to authenticated;

create index if not exists municipality_source_checks_last_checked_idx on public.municipality_source_checks(last_checked_at);
create index if not exists municipality_source_changes_detected_idx on public.municipality_source_changes(detected_at desc);
