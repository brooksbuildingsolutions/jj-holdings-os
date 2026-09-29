-- Fix authenticated view chaining, municipal-tax-sale queue gating, measured-source latency,
-- and the noisy/misaligned Today change feed discovered during the Sep 29 operator smoke test.

grant select on public.v_acquisition_signal_stage_base to authenticated;
grant select on public.v_best_leads_queue_base to authenticated;

create or replace view public.v_best_leads_queue with (security_invoker=true) as
with base_rows as (
  select *
  from public.v_best_leads_queue_base
  where lower(coalesce(signal_type,'')) <> 'municipal_tax_sale'
),
tax_sale_candidates as (
  select
    p.id as property_id,
    p.address_line1,
    p.municipality,
    p.county,
    p.zip,
    p.block,
    p.lot,
    p.verification_status,
    least(100,
      60
      + case when ps.material_change then 10 else 0 end
      + case when nullif(p.block,'') is not null and nullif(p.lot,'') is not null then 10 else 0 end
      + case when ps.last_seen_at >= now()-interval '30 minutes' then 5 else 0 end
      + case when ps.event_date <= now()+interval '30 days' then 5 else 0 end
      + least(10, greatest(0, (count(*) over (partition by p.id)-1)*5))
    )::int as research_priority_score,
    'FIRST_OFFER'::text as acquisition_stage,
    'Early municipal tax-sale distress signal'::text as stage_label,
    count(*) over (partition by p.id)::bigint as qualifying_signal_count,
    ps.id as signal_id,
    ps.signal_type,
    ps.event_status,
    ps.event_date,
    ps.source_published_at,
    ps.first_seen_at,
    ps.last_seen_at,
    ps.material_change,
    ps.source_url,
    pi.opportunity_score,
    pi.data_confidence,
    pi.why_now,
    'Verify current tax/redemption status, ownership/title, liens and payoff path before outreach or underwriting. This is a tax-lien sale signal, not a sheriff foreclosure sale.'::text as queue_next_action,
    row_number() over (
      partition by p.id
      order by ps.event_date asc nulls last, ps.last_seen_at desc, ps.first_seen_at desc
    ) as rn
  from public.public_signals ps
  join public.properties p on p.id=ps.property_id and p.owner_user_id=ps.owner_user_id
  left join public.property_intelligence pi on pi.property_id=p.id and pi.owner_user_id=p.owner_user_id
  where ps.owner_user_id=auth.uid()
    and p.owner_user_id=auth.uid()
    and upper(coalesce(p.county,'')) in ('MONMOUTH','OCEAN')
    and p.verification_status='Verified'
    and lower(coalesce(ps.signal_type,''))='municipal_tax_sale'
    and coalesce((ps.facts->>'official_source')::boolean,false)=true
    and ps.source_url ~* '^https?://[^/[:space:]]+'
    and ps.last_seen_at >= now()-interval '7 days'
    and ps.event_date >= now()
    and nullif(trim(ps.event_status),'') is not null
    and ps.event_status !~* 'cancel|withdraw|dismiss|on hold|bankrupt|adjourn|redeem|satisf|sold|sale held|closed|completed|settled|bank owned|reo|deed transferred|struck off|no longer present|date passed|past scheduled sale|historical tax-sale'
),
combined as (
  select property_id,address_line1,municipality,county,zip,block,lot,verification_status,
         research_priority_score,acquisition_stage,stage_label,qualifying_signal_count,
         signal_id,signal_type,event_status,event_date,source_published_at,first_seen_at,
         last_seen_at,material_change,source_url,opportunity_score,data_confidence,why_now,
         queue_next_action
  from base_rows
  union all
  select property_id,address_line1,municipality,county,zip,block,lot,verification_status,
         research_priority_score,acquisition_stage,stage_label,qualifying_signal_count,
         signal_id,signal_type,event_status,event_date,source_published_at,first_seen_at,
         last_seen_at,material_change,source_url,opportunity_score,data_confidence,why_now,
         queue_next_action
  from tax_sale_candidates
  where rn=1
)
select *
from combined
order by case when acquisition_stage='FIRST_OFFER' then 1 else 2 end,
         event_date asc nulls last,
         research_priority_score desc,
         last_seen_at desc;

grant select on public.v_best_leads_queue to authenticated;

-- Only polling collectors are allowed to claim detection-speed evidence.
-- Historical/on-demand imports still show records and linkage, but no fake latency moat.
create or replace view public.v_source_edge_summary with (security_invoker=true) as
select ps.owner_user_id,
       sf.id source_feed_id,
       sf.display_name,
       sf.jurisdiction,
       sf.source_type,
       sf.automation_mode,
       sf.poll_minutes,
       count(*) records_seen,
       count(*) filter (where ps.material_change) material_changes,
       count(*) filter (where ps.property_id is not null) linked_records,
       count(*) filter (where ps.source_published_at is not null and sf.automation_mode='poll') latency_samples,
       round((percentile_cont(0.5) within group (order by extract(epoch from (ps.first_seen_at-ps.source_published_at))/60.0)
         filter (where ps.source_published_at is not null and sf.automation_mode='poll'))::numeric,1) median_latency_minutes,
       round((percentile_cont(0.95) within group (order by extract(epoch from (ps.first_seen_at-ps.source_published_at))/60.0)
         filter (where ps.source_published_at is not null and sf.automation_mode='poll'))::numeric,1) p95_latency_minutes,
       sf.last_checked_at,
       sf.last_success_at,
       sf.last_error
from public.public_signals ps
join public.source_feeds sf on sf.id=ps.source_feed_id
group by ps.owner_user_id,sf.id,sf.display_name,sf.jurisdiction,sf.source_type,sf.automation_mode,sf.poll_minutes,sf.last_checked_at,sf.last_success_at,sf.last_error;

grant select on public.v_source_edge_summary to authenticated;

-- Today should show one latest material update per property, and the Effective column
-- should reflect the NEW event date when the public record changed dates.
create or replace view public.meaningful_property_changes with (security_invoker=true) as
with ranked as (
  select pet.*,
         row_number() over (
           partition by pet.owner_user_id, pet.property_id
           order by pet.observed_at desc nulls last, pet.effective_at desc nulls last, pet.event_key desc
         ) as rn
  from public.property_event_timeline pet
  where pet.category='change' and pet.material=true
)
select r.event_key,r.owner_user_id,r.property_id,r.category,r.event_type,r.title,
       case
         when coalesce(r.current_value->>'event_date','') ~ '^\d{4}-\d{2}-\d{2}'
           then (r.current_value->>'event_date')::timestamptz
         else r.effective_at
       end as effective_at,
       r.observed_at,r.source_url,r.source_name,r.material,r.confidence,r.previous_value,r.current_value,
       coalesce(r.current_value->>'address',p.address_line1) address_line1,
       p.municipality,p.county,
       coalesce(nullif(r.previous_value->>'event_status',''),nullif(r.previous_value->>'address_line1',''),nullif(r.previous_value->>'event_date',''),'Previous record') previous_display,
       concat_ws(' · ',nullif(r.current_value->>'status',''),nullif(r.current_value->>'address',''),nullif(r.current_value->>'event_date','')) current_display
from ranked r
left join public.properties p on p.id=r.property_id
where r.rn=1;

grant select on public.meaningful_property_changes to authenticated;
