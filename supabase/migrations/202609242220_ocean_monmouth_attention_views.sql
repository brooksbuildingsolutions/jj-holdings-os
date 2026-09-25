-- JJ Holdings OS — target-territory attention queue and buy-box views

create or replace view public.target_signal_attention with (security_invoker=true) as
select
  'new:'||ps.id::text as attention_key,
  ps.owner_user_id,ps.id as signal_id,ps.property_id,ps.county,ps.municipality,ps.address_line1,
  ps.signal_type,ps.event_date,ps.event_status,'NEW_SIGNAL'::text as change_type,
  ps.first_seen_at as observed_at,null::jsonb as previous_value,
  jsonb_build_object('event_status',ps.event_status,'event_date',ps.event_date,'address',ps.address_line1) as current_value,
  case when ps.event_date between now() and now()+interval '14 days' then 1 else 2 end::int as urgency
from public.public_signals ps
where lower(coalesce(ps.county,'')) in ('monmouth','ocean') and ps.first_seen_at>=now()-interval '24 hours'
union all
select 'status:'||h.id::text,s.owner_user_id,s.id,s.property_id,s.county,s.municipality,s.address_line1,
  s.signal_type,s.event_date,s.event_status,'STATUS_CHANGED',h.observed_at,
  jsonb_build_object('event_status',h.snapshot->>'event_status'),jsonb_build_object('event_status',s.event_status),0
from public.public_signal_history h join public.public_signals s on s.id=h.signal_id
where lower(coalesce(s.county,'')) in ('monmouth','ocean') and coalesce(h.snapshot->>'event_status','') is distinct from coalesce(s.event_status,'')
union all
select 'date:'||h.id::text,s.owner_user_id,s.id,s.property_id,s.county,s.municipality,s.address_line1,
  s.signal_type,s.event_date,s.event_status,'DATE_CHANGED',h.observed_at,
  jsonb_build_object('event_date',h.snapshot->>'event_date'),jsonb_build_object('event_date',s.event_date),0
from public.public_signal_history h join public.public_signals s on s.id=h.signal_id
where lower(coalesce(s.county,'')) in ('monmouth','ocean') and coalesce(h.snapshot->>'event_date','') is distinct from coalesce(s.event_date::text,'')
union all
select 'address:'||h.id::text,s.owner_user_id,s.id,s.property_id,s.county,s.municipality,s.address_line1,
  s.signal_type,s.event_date,s.event_status,'ADDRESS_CHANGED',h.observed_at,
  jsonb_build_object('address',h.snapshot->>'address_line1'),jsonb_build_object('address',s.address_line1),1
from public.public_signal_history h join public.public_signals s on s.id=h.signal_id
where lower(coalesce(s.county,'')) in ('monmouth','ocean') and coalesce(h.snapshot->>'address_line1','') is distinct from coalesce(s.address_line1,'');

create or replace view public.property_buy_box with (security_invoker=true) as
select
  p.owner_user_id,p.id as property_id,p.address_line1,p.municipality,p.county,
  pi.parcel_facts->>'property_class' as property_class,
  case when lower(coalesce(p.county,'')) not in ('monmouth','ocean') then 'OUTSIDE'
       when pi.parcel_facts->>'property_class'='2' then 'MATCH'
       when nullif(pi.parcel_facts->>'property_class','') is null then 'REVIEW'
       else 'OUTSIDE' end::text as buy_box_status,
  case when lower(coalesce(p.county,'')) not in ('monmouth','ocean') then 0
       when pi.parcel_facts->>'property_class'='2' then 100
       when nullif(pi.parcel_facts->>'property_class','') is null then 50
       when pi.parcel_facts->>'property_class' like '4%' then 10
       when pi.parcel_facts->>'property_class'='1' then 20
       else 30 end::int as asset_fit_score,
  case when lower(coalesce(p.county,'')) not in ('monmouth','ocean') then jsonb_build_array('Outside Monmouth/Ocean primary territory')
       when pi.parcel_facts->>'property_class'='2' then jsonb_build_array('Monmouth/Ocean residential property class 2')
       when nullif(pi.parcel_facts->>'property_class','') is null then jsonb_build_array('Property class not yet verified')
       else jsonb_build_array('In target county but current public property class is not residential class 2') end as buy_box_reasons
from public.properties p
left join public.property_intelligence pi on pi.property_id=p.id and pi.owner_user_id=p.owner_user_id;

create or replace view public.source_detection_latency with (security_invoker=true) as
select sf.owner_user_id,sf.id as source_feed_id,sf.slug,sf.display_name,sf.jurisdiction,
  count(*) filter(where ps.source_published_at is not null) as measured_signals,
  round(avg(extract(epoch from (ps.first_seen_at-ps.source_published_at))/60.0) filter(where ps.source_published_at is not null),2) as average_minutes,
  round(percentile_cont(0.5) within group(order by extract(epoch from (ps.first_seen_at-ps.source_published_at))/60.0) filter(where ps.source_published_at is not null)::numeric,2) as median_minutes
from public.source_feeds sf
left join public.public_signals ps on ps.source_feed_id=sf.id and ps.owner_user_id=sf.owner_user_id
where lower(sf.jurisdiction) like '%monmouth%' or lower(sf.jurisdiction) like '%ocean%'
group by sf.owner_user_id,sf.id,sf.slug,sf.display_name,sf.jurisdiction;
