CREATE OR REPLACE FUNCTION public.recompute_property_intelligence(p_property_id uuid)
 RETURNS property_intelligence
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_prop public.properties%rowtype;
  v_signal public.public_signals%rowtype;
  v_intel public.property_intelligence%rowtype;
  v_timing integer := 0;
  v_conf integer := 0;
  v_econ integer := 0;
  v_market integer := 0;
  v_rehab integer := 0;
  v_title integer := 0;
  v_territory integer := 0;
  v_risk integer := 0;
  v_days integer;
  v_score integer;
  v_reasons jsonb := '[]'::jsonb;
  v_risks jsonb := '[]'::jsonb;
  v_missing jsonb := '[]'::jsonb;
  v_kill jsonb := '[]'::jsonb;
  v_next text;
  v_why text;
  v_sales_count integer := 0;
  v_source_count integer := 0;
  v_rehab_row public.rehab_estimates%rowtype;
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  select * into v_prop from public.properties where id=p_property_id and owner_user_id=v_uid;
  if not found then raise exception 'Property not found'; end if;

  v_territory := case when lower(coalesce(v_prop.county,'')) in ('monmouth','ocean') then 100 else 15 end;
  if v_territory=100 then v_reasons:=v_reasons||jsonb_build_array('Inside primary Monmouth/Ocean acquisition territory.');
  else v_missing:=v_missing||jsonb_build_array('Outside primary Monmouth/Ocean acquisition territory.'); end if;

  select * into v_signal from public.public_signals
  where owner_user_id=v_uid and property_id=p_property_id
  order by case when event_date>=now() then 0 else 1 end,event_date nulls last,last_seen_at desc limit 1;
  if found then
    if v_signal.event_date is not null then
      v_days:=ceil(extract(epoch from (v_signal.event_date-now()))/86400.0);
      if v_days between 0 and 3 then v_timing:=100;
      elsif v_days between 4 and 7 then v_timing:=90;
      elsif v_days between 8 and 14 then v_timing:=75;
      elsif v_days between 15 and 30 then v_timing:=55;
      elsif v_days<0 then v_timing:=25; else v_timing:=35; end if;
      v_reasons:=v_reasons||jsonb_build_array(format('Public event date is %s day(s) away.',v_days));
    end if;
    if coalesce(v_signal.event_status,'')~*'on hold|adjourn|cancel|bankrupt' then
      v_timing:=greatest(15,v_timing-35); v_risk:=greatest(v_risk,35);
      v_risks:=v_risks||jsonb_build_array(format('Current public status: %s',v_signal.event_status));
    elsif coalesce(v_signal.event_status,'')~*'scheduled|reinstated' then
      v_timing:=least(100,v_timing+10); v_reasons:=v_reasons||jsonb_build_array(format('Current public status: %s',v_signal.event_status));
    end if;
    if v_signal.sheriff_number is not null or v_signal.case_number is not null then v_conf:=v_conf+20; end if;
    if coalesce((v_signal.facts->>'official_source')::boolean,false) then v_conf:=v_conf+15; end if;
  else v_missing:=v_missing||jsonb_build_array('No linked current foreclosure/public signal.'); end if;

  if v_prop.address_line1 is not null then v_conf:=v_conf+25; end if;
  if v_prop.zip is not null then v_conf:=v_conf+10; end if;
  if v_prop.block is not null and v_prop.lot is not null then v_conf:=v_conf+30; else v_missing:=v_missing||jsonb_build_array('Block/lot not verified.'); end if;
  v_conf:=least(100,v_conf);

  insert into public.property_intelligence(owner_user_id,property_id) values(v_uid,p_property_id)
  on conflict(owner_user_id,property_id) do nothing;
  select * into v_intel from public.property_intelligence where owner_user_id=v_uid and property_id=p_property_id;

  if jsonb_typeof(v_intel.parcel_facts)='object' and v_intel.parcel_facts<>'{}'::jsonb then
    if nullif(v_intel.parcel_facts->>'net_value','') is not null then v_econ:=v_econ+20; else v_missing:=v_missing||jsonb_build_array('Assessment value missing.'); end if;
    if nullif(v_intel.parcel_facts->>'last_year_tax','') is not null then v_econ:=v_econ+15; end if;
    if nullif(v_intel.parcel_facts->>'sale_price','') is not null then v_econ:=v_econ+20; end if;
    if nullif(v_intel.parcel_facts->>'year_built','') is not null then v_econ:=v_econ+10; end if;
    if nullif(v_intel.parcel_facts->>'acreage','') is not null then v_econ:=v_econ+10; end if;
    if nullif(v_intel.parcel_facts->>'building_description','') is not null then v_econ:=v_econ+10; end if;
  else v_missing:=v_missing||jsonb_build_array('Parcel enrichment missing or unresolved.'); end if;

  v_sales_count:=coalesce(jsonb_array_length(coalesce(v_intel.market_facts->'nearby_public_sales','[]'::jsonb)),0);
  if v_sales_count>=15 then v_market:=80; elsif v_sales_count>=8 then v_market:=65; elsif v_sales_count>=3 then v_market:=45; elsif v_sales_count>0 then v_market:=25; else v_market:=0; end if;
  if v_sales_count>0 then v_econ:=least(100,v_econ+15); else v_missing:=v_missing||jsonb_build_array('No usable public-sale candidates loaded.'); end if;

  select count(*) into v_source_count from public.source_records where owner_user_id=v_uid and property_id=p_property_id;
  v_title:=least(60,v_source_count*10);
  if exists(select 1 from public.source_records where owner_user_id=v_uid and property_id=p_property_id and source_type~*'clerk|title|lien|mortgage|deed') then v_title:=least(100,v_title+35); else v_missing:=v_missing||jsonb_build_array('Title/liens/deed chain not yet verified from county clerk/title source.'); end if;

  select * into v_rehab_row from public.rehab_estimates where owner_user_id=v_uid and property_id=p_property_id limit 1;
  if found then v_rehab:=greatest(v_rehab_row.confidence,40); else v_rehab:=case when nullif(v_intel.parcel_facts->>'building_description','') is not null then 25 else 0 end; v_missing:=v_missing||jsonb_build_array('BBS rehab scope/cost estimate not completed.'); end if;

  if coalesce((v_intel.environment_facts->>'nearby_known_contaminated_sites')::int,0)>0 then
    v_risk:=greatest(v_risk,55); v_risks:=v_risks||jsonb_build_array('NJDEP reports known contaminated site(s) near the parcel; exact relevance requires due diligence.');
    v_kill:=v_kill||jsonb_build_array('Environmental condition could materially change costs or feasibility.');
  end if;
  if coalesce(v_intel.flood_facts->>'status','') in ('Queued','Not checked','') then v_missing:=v_missing||jsonb_build_array('Parcel-level FEMA flood determination not completed.'); end if;
  v_kill:=v_kill||jsonb_build_array('Unverified senior liens/payoff could eliminate acquisition economics.','Materially higher rehab than modeled could eliminate target profit.','ARV lower than comp-supported assumptions could eliminate target profit.');

  v_score:=round((v_timing*0.25)+(v_conf*0.20)+(v_econ*0.20)+(v_market*0.15)+(v_rehab*0.10)+(v_title*0.10));
  if v_territory<100 then v_score:=round(v_score*0.55); end if;
  if v_signal.id is null then v_score:=0; end if;

  if v_signal.id is null then v_next:='Research only: verify a current official foreclosure or other active distress record before field visit or outreach.';
  elsif v_intel.parcel_facts='{}'::jsonb then v_next:='Run property enrichment and verify the parcel match.';
  elsif v_title<60 then v_next:='Verify county-clerk/title/liens and current foreclosure status.';
  elsif v_rehab<50 then v_next:='Complete BBS rehab scope and cost range.';
  elsif v_market<50 then v_next:='Build and verify a tighter same-market comp set.';
  else v_next:='Complete acquisition price ladder and verify payoff/title before any offer.'; end if;

  if v_signal.id is not null then
    v_why:=format('%s public record%s%s; property is in %s County.',coalesce(v_signal.event_status,'Active'),case when v_signal.event_date is not null then ' with event date '||to_char(v_signal.event_date at time zone 'America/New_York','Mon DD, YYYY') else '' end,case when v_signal.material_change then '; source changed since prior check' else '' end,coalesce(v_prop.county,'unknown'));
  else v_why:='No linked current foreclosure or distress signal. Parcel verification alone is not an acquisition lead.'; end if;

  update public.property_intelligence set
    status=case when parcel_facts='{}'::jsonb then 'Queued' when v_conf>=70 and v_econ>=45 then 'Ready' else 'Partial' end,
    opportunity_score=v_score,timing_score=v_timing,data_confidence=v_conf,economics_score=v_econ,risk_score=v_risk,
    marketability_score=v_market,rehab_confidence_score=v_rehab,title_confidence_score=v_title,territory_score=v_territory,
    why_now=v_why,next_best_action=v_next,score_reasons=v_reasons,risk_flags=v_risks,
    missing_information=v_missing,kill_factors=v_kill,updated_at=now()
  where owner_user_id=v_uid and property_id=p_property_id returning * into v_intel;

  perform public.refresh_property_consensus(p_property_id);
  select * into v_intel from public.property_intelligence where owner_user_id=v_uid and property_id=p_property_id;
  return v_intel;
end;
$function$


-- Existing scores derived only from parcel completeness are research records.
update public.property_intelligence i
set opportunity_score=0,
    why_now='No linked current foreclosure or distress signal. Parcel verification alone is not an acquisition lead.',
    next_best_action='Research only: verify a current official foreclosure or other active distress record before field visit or outreach.'
where not exists (select 1 from public.public_signals s where s.property_id=i.property_id and s.owner_user_id=i.owner_user_id);

-- Keep change history under the caller's RLS policies.
alter view public.meaningful_property_changes set (security_invoker=true);
