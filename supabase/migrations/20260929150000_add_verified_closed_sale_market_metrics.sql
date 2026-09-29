-- Add verified closed-sale metrics so the market-stress screen is not left half-empty.
-- Current values and YoY changes come directly from Redfin county market pages for Aug 2026.

alter table public.market_stress_snapshots
  add column if not exists median_closed_price_yoy_pct numeric,
  add column if not exists closed_price_per_sqft_yoy_pct numeric,
  add column if not exists closed_sales_source_name text,
  add column if not exists closed_sales_source_url text;

update public.market_stress_snapshots
set median_closed_price=756468,
    closed_price_per_sqft=399,
    median_closed_price_yoy_pct=3.6,
    closed_price_per_sqft_yoy_pct=4.9,
    closed_sales_source_name='Redfin Monmouth County housing market — Aug 2026',
    closed_sales_source_url='https://www.redfin.com/county/1903/NJ/Monmouth-County/housing-market',
    source_note=concat_ws(' ',source_note,'Closed-sale metrics use Redfin calculations based on MLS and/or public records; YoY changes are stored directly rather than back-calculating a prior-period value.'),
    updated_at=now()
where upper(county)='MONMOUTH' and as_of_date=date '2026-08-01';

update public.market_stress_snapshots
set median_closed_price=498332,
    closed_price_per_sqft=302,
    median_closed_price_yoy_pct=2.7,
    closed_price_per_sqft_yoy_pct=2.4,
    closed_sales_source_name='Redfin Ocean County housing market — Aug 2026',
    closed_sales_source_url='https://www.redfin.com/county/1905/NJ/Ocean-County/housing-market',
    source_note=concat_ws(' ',source_note,'Closed-sale metrics use Redfin calculations based on MLS and/or public records; YoY changes are stored directly rather than back-calculating a prior-period value.'),
    updated_at=now()
where upper(county)='OCEAN' and as_of_date=date '2026-08-01';

create or replace view public.v_market_stress_closed_sales with (security_invoker=true) as
select distinct on (owner_user_id, upper(county))
       owner_user_id,
       initcap(lower(county)) as county,
       as_of_date,
       median_closed_price,
       closed_price_per_sqft,
       median_closed_price_yoy_pct,
       closed_price_per_sqft_yoy_pct,
       closed_sales_source_name,
       closed_sales_source_url
from public.market_stress_snapshots
where median_closed_price is not null or closed_price_per_sqft is not null
order by owner_user_id, upper(county), as_of_date desc, updated_at desc;

grant select on public.v_market_stress_closed_sales to authenticated;
