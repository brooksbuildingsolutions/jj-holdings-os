-- The operator-stage view is for current acquisition timing, not historical research.
-- Historical/undated municipal tax-sale rows stay in public_signals and source-edge history
-- but are removed from this active view so the UI does not approach its row cap with stale records.

create or replace view public.v_acquisition_signal_stage with (security_invoker=true) as
select id,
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
       acquisition_stage,
       acquisition_stage_label,
       acquisition_priority_weight,
       is_first_offer_window,
       stage_action
from public.v_acquisition_signal_stage_base
where not (
  lower(coalesce(signal_type,''))='municipal_tax_sale'
  and (
    event_date is null
    or event_date < now()
    or coalesce(event_status,'') ~* 'date passed|past scheduled sale|historical tax-sale|no longer present'
  )
);

grant select on public.v_acquisition_signal_stage to authenticated;
