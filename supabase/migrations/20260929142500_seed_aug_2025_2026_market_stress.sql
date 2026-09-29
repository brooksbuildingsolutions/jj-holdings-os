-- Seed the first year-over-year Monmouth/Ocean market baseline.
-- Realtor.com Housing Inventory Core Metrics via FRED.
-- Closed-sale price and closed $/sq ft are intentionally not populated here.

with owners as (
  select distinct owner_user_id from public.properties
  union
  select distinct owner_user_id from public.public_signals
), seed(county, as_of_date, active_inventory, price_reductions, median_days_on_market, median_list_price) as (
  values
    ('Monmouth'::text, date '2025-08-01', 1506, 332, 45::numeric, 799999::numeric),
    ('Monmouth'::text, date '2026-08-01', 1631, 420, 44::numeric, 829000::numeric),
    ('Ocean'::text, date '2025-08-01', 2465, 780, 47::numeric, 549450::numeric),
    ('Ocean'::text, date '2026-08-01', 2734, 856, 49::numeric, 534900::numeric)
)
insert into public.market_stress_snapshots(
  owner_user_id, county, as_of_date, active_inventory, price_reductions,
  median_days_on_market, median_list_price, source_name, source_url, source_note
)
select o.owner_user_id, s.county, s.as_of_date, s.active_inventory, s.price_reductions,
       s.median_days_on_market, s.median_list_price,
       'Realtor.com Housing Inventory Core Metrics via FRED',
       'https://fred.stlouisfed.org/release/tables?eid=1098111&rid=462',
       'Historical county snapshot seeded for JJ market-stress baseline. Closed-sale price and closed $/sq ft intentionally left blank until a verified closed-sales source is connected.'
from owners o cross join seed s
where o.owner_user_id is not null
on conflict (owner_user_id, county, as_of_date) do update set
  active_inventory=excluded.active_inventory,
  price_reductions=excluded.price_reductions,
  median_days_on_market=excluded.median_days_on_market,
  median_list_price=excluded.median_list_price,
  source_name=excluded.source_name,
  source_url=excluded.source_url,
  source_note=excluded.source_note,
  updated_at=now();
