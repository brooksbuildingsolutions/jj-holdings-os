-- Phase 5.3: additive sheriff-detail intelligence. Keeps summary polling untouched.
create table if not exists public.sheriff_signal_details (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null default auth.uid(),
  public_signal_id uuid not null references public.public_signals(id) on delete cascade,
  detail_source_url text not null,
  case_number text,
  judgment_amount numeric,
  upset_price numeric,
  opening_bid numeric,
  sale_date timestamptz,
  status text,
  adjournment_count integer not null default 0,
  bankruptcy_flag boolean not null default false,
  status_history jsonb not null default '[]'::jsonb,
  public_fields jsonb not null default '{}'::jsonb,
  detail_hash text not null,
  retrieved_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(owner_user_id,public_signal_id)
);
create table if not exists public.sheriff_signal_detail_history (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null,
  public_signal_id uuid not null references public.public_signals(id) on delete cascade,
  snapshot jsonb not null,
  observed_at timestamptz not null default now()
);
alter table public.sheriff_signal_details enable row level security;
alter table public.sheriff_signal_detail_history enable row level security;
drop policy if exists sheriff_signal_details_select_own on public.sheriff_signal_details;
drop policy if exists sheriff_signal_detail_history_select_own on public.sheriff_signal_detail_history;
create policy sheriff_signal_details_select_own on public.sheriff_signal_details for select using (owner_user_id=(select auth.uid()));
create policy sheriff_signal_detail_history_select_own on public.sheriff_signal_detail_history for select using (owner_user_id=(select auth.uid()));
create index if not exists sheriff_signal_details_signal_idx on public.sheriff_signal_details(public_signal_id);
create index if not exists sheriff_signal_detail_history_signal_idx on public.sheriff_signal_detail_history(public_signal_id,observed_at desc);

create or replace function private.capture_sheriff_detail_change() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if old.detail_hash is distinct from new.detail_hash then
    insert into public.sheriff_signal_detail_history(owner_user_id,public_signal_id,snapshot)
    values(old.owner_user_id,old.public_signal_id,to_jsonb(old));
  end if;
  new.updated_at=now();
  return new;
end;
$$;
drop trigger if exists sheriff_detail_capture_change on public.sheriff_signal_details;
create trigger sheriff_detail_capture_change before update on public.sheriff_signal_details for each row execute function private.capture_sheriff_detail_change();
