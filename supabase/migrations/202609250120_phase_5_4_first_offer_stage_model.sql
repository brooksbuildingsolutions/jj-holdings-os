create or replace view public.v_acquisition_signal_stage
with (security_invoker = true)
as
select
  ps.id,
  ps.owner_user_id,
  ps.source_feed_id,
  ps.external_id,
  ps.signal_type,
  ps.property_id,
  ps.address_line1,
  ps.municipality,
  ps.county,
  ps.state,
  ps.zip,
  ps.block,
  ps.lot,
  ps.parcel_number,
  ps.case_number,
  ps.sheriff_number,
  ps.event_status,
  ps.event_date,
  ps.amount,
  ps.source_url,
  ps.source_published_at,
  ps.first_seen_at,
  ps.last_seen_at,
  ps.facts,
  ps.review_status,
  ps.material_change,
  case
    when lower(coalesce(ps.event_status,'')) ~ '(sold|completed|bank owned|reo|deed transferred|struck off)' then 'POST_FORECLOSURE'
    when lower(coalesce(ps.signal_type,'')) in ('lis_pendens','foreclosure_complaint','notice_of_intent','mortgage_default','tax_delinquency','tax_sale_certificate','municipal_tax_sale_certificate','vacant_property','vacancy_registration','code_violation','utility_delinquency','water_sewer_delinquency','abandoned_property') then 'FIRST_OFFER'
    when lower(coalesce(ps.facts->>'title','')) ~ '(lis pendens|foreclosure complaint|notice of intent|tax sale certificate|delinquent tax|vacant property|abandoned property|code violation|water.*sewer.*delinquen|utility.*delinquen)' then 'FIRST_OFFER'
    when lower(coalesce(ps.signal_type,'')) in ('sheriff_foreclosure_sale','foreclosure_listing_publication') then 'LATE_PRE_SALE'
    when lower(coalesce(ps.facts->>'title','')) ~ '(sheriff|foreclosure sale|sale date)' then 'LATE_PRE_SALE'
    else 'SUPPORTING'
  end as acquisition_stage,
  case
    when lower(coalesce(ps.event_status,'')) ~ '(sold|completed|bank owned|reo|deed transferred|struck off)' then 'Post-foreclosure / REO'
    when lower(coalesce(ps.signal_type,'')) in ('lis_pendens','foreclosure_complaint','notice_of_intent','mortgage_default','tax_delinquency','tax_sale_certificate','municipal_tax_sale_certificate','vacant_property','vacancy_registration','code_violation','utility_delinquency','water_sewer_delinquency','abandoned_property')
      or lower(coalesce(ps.facts->>'title','')) ~ '(lis pendens|foreclosure complaint|notice of intent|tax sale certificate|delinquent tax|vacant property|abandoned property|code violation|water.*sewer.*delinquen|utility.*delinquen)'
      then 'First-offer window'
    when lower(coalesce(ps.signal_type,'')) in ('sheriff_foreclosure_sale','foreclosure_listing_publication')
      or lower(coalesce(ps.facts->>'title','')) ~ '(sheriff|foreclosure sale|sale date)'
      then 'Late foreclosure / auction window'
    else 'Supporting intelligence'
  end as acquisition_stage_label,
  case
    when lower(coalesce(ps.event_status,'')) ~ '(sold|completed|bank owned|reo|deed transferred|struck off)' then 10
    when lower(coalesce(ps.signal_type,'')) in ('lis_pendens','foreclosure_complaint','notice_of_intent','mortgage_default','tax_delinquency','tax_sale_certificate','municipal_tax_sale_certificate','vacant_property','vacancy_registration','code_violation','utility_delinquency','water_sewer_delinquency','abandoned_property')
      or lower(coalesce(ps.facts->>'title','')) ~ '(lis pendens|foreclosure complaint|notice of intent|tax sale certificate|delinquent tax|vacant property|abandoned property|code violation|water.*sewer.*delinquen|utility.*delinquen)'
      then 100
    when lower(coalesce(ps.signal_type,'')) in ('sheriff_foreclosure_sale','foreclosure_listing_publication')
      or lower(coalesce(ps.facts->>'title','')) ~ '(sheriff|foreclosure sale|sale date)'
      then 35
    else 15
  end as acquisition_priority_weight,
  case
    when lower(coalesce(ps.signal_type,'')) in ('lis_pendens','foreclosure_complaint','notice_of_intent','mortgage_default','tax_delinquency','tax_sale_certificate','municipal_tax_sale_certificate','vacant_property','vacancy_registration','code_violation','utility_delinquency','water_sewer_delinquency','abandoned_property')
      or lower(coalesce(ps.facts->>'title','')) ~ '(lis pendens|foreclosure complaint|notice of intent|tax sale certificate|delinquent tax|vacant property|abandoned property|code violation|water.*sewer.*delinquen|utility.*delinquen)'
      then true else false end as is_first_offer_window,
  case
    when lower(coalesce(ps.event_status,'')) ~ '(sold|completed|bank owned|reo|deed transferred|struck off)' then 'Route to REO/BBS opportunity; do not present as an early acquisition lead.'
    when lower(coalesce(ps.signal_type,'')) in ('lis_pendens','foreclosure_complaint','notice_of_intent','mortgage_default','tax_delinquency','tax_sale_certificate','municipal_tax_sale_certificate','vacant_property','vacancy_registration','code_violation','utility_delinquency','water_sewer_delinquency','abandoned_property')
      or lower(coalesce(ps.facts->>'title','')) ~ '(lis pendens|foreclosure complaint|notice of intent|tax sale certificate|delinquent tax|vacant property|abandoned property|code violation|water.*sewer.*delinquen|utility.*delinquen)'
      then 'Verify property and ownership immediately, enrich contact path, underwrite quickly, and prepare an offer before auction-stage exposure.'
    when lower(coalesce(ps.signal_type,'')) in ('sheriff_foreclosure_sale','foreclosure_listing_publication')
      or lower(coalesce(ps.facts->>'title','')) ~ '(sheriff|foreclosure sale|sale date)'
      then 'Late-stage lead: an owner sale may still be possible before the sheriff sale, but this is not a first-to-know lead.'
    else 'Use as supporting intelligence; do not rank above verified first-offer signals.'
  end as stage_action
from public.public_signals ps;

create or replace view public.v_first_offer_source_readiness
with (security_invoker = true)
as
select
  count(*)::int as municipality_count,
  count(*) filter (where coalesce(msr.tax_sale_source_url, msr.vacant_property_source_url, msr.code_source_url, msr.water_sewer_source_url) is not null)::int as towns_with_any_local_source,
  count(msr.tax_sale_source_url)::int as tax_sale_sources,
  count(msr.vacant_property_source_url)::int as vacancy_sources,
  count(msr.code_source_url)::int as code_sources,
  count(msr.water_sewer_source_url)::int as utility_sources,
  (count(msr.tax_sale_source_url) + count(msr.vacant_property_source_url) + count(msr.code_source_url) + count(msr.water_sewer_source_url))::int as mapped_local_endpoints,
  (count(*) * 4)::int as possible_local_endpoints
from public.municipality_catalog mc
left join public.municipality_source_registry msr on msr.municipality_id = mc.id
where upper(mc.county) in ('MONMOUTH','OCEAN');
