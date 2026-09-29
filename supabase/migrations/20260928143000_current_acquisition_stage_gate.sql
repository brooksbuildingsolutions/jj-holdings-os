-- Historical or undated municipal tax-sale lists are useful research, but they are
-- not current first-offer signals. Preserve them while downgrading them to SUPPORTING.

create view public.v_acquisition_signal_stage_current
with (security_invoker = true)
as
select
  id,
  owner_user_id,
  source_feed_id,
  external_id,
  signal_type,
  property_id,
  address_line1,
  municipality,
  county,
  state,
  zip,
  block,
  lot,
  parcel_number,
  case_number,
  sheriff_number,
  event_status,
  event_date,
  amount,
  source_url,
  source_published_at,
  first_seen_at,
  last_seen_at,
  facts,
  review_status,
  material_change,
  case
    when lower(coalesce(signal_type,'')) = 'municipal_tax_sale'
      and (
        event_date is null
        or event_date < now()
        or coalesce(event_status,'') ~* 'date passed|past scheduled sale|historical tax-sale'
      )
      then 'SUPPORTING'
    else acquisition_stage
  end as acquisition_stage,
  case
    when lower(coalesce(signal_type,'')) = 'municipal_tax_sale'
      and (
        event_date is null
        or event_date < now()
        or coalesce(event_status,'') ~* 'date passed|past scheduled sale|historical tax-sale'
      )
      then 'Historical / undated municipal tax-sale research'
    else acquisition_stage_label
  end as acquisition_stage_label,
  case
    when lower(coalesce(signal_type,'')) = 'municipal_tax_sale'
      and (
        event_date is null
        or event_date < now()
        or coalesce(event_status,'') ~* 'date passed|past scheduled sale|historical tax-sale'
      )
      then 15
    else acquisition_priority_weight
  end as acquisition_priority_weight,
  case
    when lower(coalesce(signal_type,'')) = 'municipal_tax_sale'
      and (
        event_date is null
        or event_date < now()
        or coalesce(event_status,'') ~* 'date passed|past scheduled sale|historical tax-sale'
      )
      then false
    else is_first_offer_window
  end as is_first_offer_window,
  case
    when lower(coalesce(signal_type,'')) = 'municipal_tax_sale'
      and (
        event_date is null
        or event_date < now()
        or coalesce(event_status,'') ~* 'date passed|past scheduled sale|historical tax-sale'
      )
      then 'Research only: verify a new/current official tax-sale date and redemption status before acquisition ranking.'
    else stage_action
  end as stage_action
from public.v_acquisition_signal_stage;

grant select on public.v_acquisition_signal_stage_current to authenticated;

alter view public.v_acquisition_signal_stage rename to v_acquisition_signal_stage_base;
alter view public.v_acquisition_signal_stage_current rename to v_acquisition_signal_stage;

grant select on public.v_acquisition_signal_stage to authenticated;
revoke all on public.v_acquisition_signal_stage_base from anon;
revoke all on public.v_acquisition_signal_stage_base from authenticated;
