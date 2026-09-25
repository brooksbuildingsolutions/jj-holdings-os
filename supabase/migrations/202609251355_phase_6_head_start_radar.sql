create table if not exists public.property_signal_profiles (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  last_deed_date date,
  last_deed_price numeric(14,2),
  current_value_estimate numeric(14,2),
  current_value_basis text,
  estimated_mortgage_balance numeric(14,2),
  mortgage_balance_basis text,
  estimated_other_liens numeric(14,2),
  other_liens_basis text,
  estimated_equity numeric(14,2) generated always as (
    case when current_value_estimate is null then null
         else current_value_estimate - coalesce(estimated_mortgage_balance,0) - coalesce(estimated_other_liens,0)
    end
  ) stored,
  estimated_equity_pct numeric(7,2) generated always as (
    case when current_value_estimate is null or current_value_estimate = 0 then null
         else ((current_value_estimate - coalesce(estimated_mortgage_balance,0) - coalesce(estimated_other_liens,0)) / current_value_estimate) * 100
    end
  ) stored,
  latest_mortgage_recorded_at date,
  latest_refinance_recorded_at date,
  tax_delinquency_status text not null default 'Unknown',
  vacancy_status text not null default 'Unknown',
  code_status text not null default 'Unknown',
  title_review_status text not null default 'Not reviewed',
  data_confidence integer not null default 0 check (data_confidence between 0 and 100),
  source_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(owner_user_id,property_id)
);

create index if not exists property_signal_profiles_owner_idx on public.property_signal_profiles(owner_user_id);
create index if not exists property_signal_profiles_property_idx on public.property_signal_profiles(property_id);

alter table public.property_signal_profiles enable row level security;
drop policy if exists property_signal_profiles_own on public.property_signal_profiles;
create policy property_signal_profiles_own on public.property_signal_profiles
for all to authenticated
using(owner_user_id=(select auth.uid()))
with check(owner_user_id=(select auth.uid()));

grant select,insert,update,delete on public.property_signal_profiles to authenticated;

create or replace view public.v_head_start_radar
with (security_invoker=true) as
with signal_rollup as (
  select property_id,
    max(coalesce(event_date,source_published_at,first_seen_at)) as latest_signal_at,
    count(*) filter (where lower(coalesce(signal_type,'') || ' ' || coalesce(event_status,'')) ~ '(foreclosure|lis pendens|sheriff)') as foreclosure_signals,
    count(*) filter (where lower(coalesce(signal_type,'') || ' ' || coalesce(event_status,'')) ~ '(tax sale|tax delin|municipal lien)') as tax_signals,
    count(*) filter (where lower(coalesce(signal_type,'') || ' ' || coalesce(event_status,'')) ~ '(vacan|occupancy|abandon)') as vacancy_signals,
    count(*) filter (where lower(coalesce(signal_type,'') || ' ' || coalesce(event_status,'')) ~ '(code|violation|water|sewer|utility)') as municipal_signals
  from public.public_signals
  where owner_user_id=(select auth.uid()) and property_id is not null
  group by property_id
), verified_sources as (
  select property_id,
    count(*) filter (where verification_status='Verified') as verified_source_count
  from public.source_records
  where owner_user_id=(select auth.uid())
  group by property_id
)
select p.id as property_id,p.address_line1,p.municipality,p.county,
  sp.last_deed_date,sp.last_deed_price,sp.current_value_estimate,
  sp.estimated_mortgage_balance,sp.estimated_other_liens,sp.estimated_equity,sp.estimated_equity_pct,
  case when sp.last_deed_date is null then null else extract(year from age(current_date,sp.last_deed_date))::int end as ownership_years,
  sp.tax_delinquency_status,sp.vacancy_status,sp.code_status,sp.title_review_status,sp.data_confidence,
  coalesce(sr.foreclosure_signals,0) as foreclosure_signals,
  coalesce(sr.tax_signals,0) as tax_signals,
  coalesce(sr.vacancy_signals,0) as vacancy_signals,
  coalesce(sr.municipal_signals,0) as municipal_signals,
  sr.latest_signal_at,
  coalesce(vs.verified_source_count,0) as verified_source_count,
  least(100,
    case
      when sp.estimated_equity_pct is null then 0
      when sp.estimated_equity_pct >= 60 then 35
      when sp.estimated_equity_pct >= 45 then 30
      when sp.estimated_equity_pct >= 30 then 22
      when sp.estimated_equity_pct >= 15 then 12
      when sp.estimated_equity_pct > 0 then 5 else 0 end
    + case
      when sp.last_deed_date is null then 0
      when age(current_date,sp.last_deed_date) >= interval '25 years' then 20
      when age(current_date,sp.last_deed_date) >= interval '15 years' then 17
      when age(current_date,sp.last_deed_date) >= interval '10 years' then 13
      when age(current_date,sp.last_deed_date) >= interval '5 years' then 7 else 2 end
    + least(20,
        case when coalesce(sr.foreclosure_signals,0)>0 then 12 else 0 end
      + case when coalesce(sr.tax_signals,0)>0 then 4 else 0 end
      + case when coalesce(sr.vacancy_signals,0)>0 then 2 else 0 end
      + case when coalesce(sr.municipal_signals,0)>0 then 2 else 0 end)
    + case
      when sr.latest_signal_at is null then 0
      when sr.latest_signal_at >= now()-interval '7 days' then 10
      when sr.latest_signal_at >= now()-interval '30 days' then 8
      when sr.latest_signal_at >= now()-interval '90 days' then 5
      when sr.latest_signal_at >= now()-interval '180 days' then 3 else 1 end
    + least(5,coalesce(vs.verified_source_count,0))
    + case when sp.title_review_status in ('Clear','Reviewed') then 5 else 0 end
    + case when sp.data_confidence >= 80 then 5 when sp.data_confidence >= 60 then 3 else 0 end
  )::int as head_start_score,
  case
    when sp.estimated_equity_pct is null then 'VERIFY EQUITY FIRST'
    when (
      case when sp.estimated_equity_pct>=60 then 35 when sp.estimated_equity_pct>=45 then 30 when sp.estimated_equity_pct>=30 then 22 when sp.estimated_equity_pct>=15 then 12 when sp.estimated_equity_pct>0 then 5 else 0 end
      + case when sp.last_deed_date is not null and age(current_date,sp.last_deed_date)>=interval '15 years' then 17 else 0 end
      + case when coalesce(sr.foreclosure_signals,0)>0 then 12 else 0 end
    ) >= 64 then 'PRIORITY RESEARCH'
    when sp.estimated_equity_pct>=30 then 'STRONG WATCH'
    else 'WATCH' end as head_start_status
from public.properties p
left join public.property_signal_profiles sp on sp.property_id=p.id and sp.owner_user_id=(select auth.uid())
left join signal_rollup sr on sr.property_id=p.id
left join verified_sources vs on vs.property_id=p.id
where p.owner_user_id=(select auth.uid());

grant select on public.v_head_start_radar to authenticated;