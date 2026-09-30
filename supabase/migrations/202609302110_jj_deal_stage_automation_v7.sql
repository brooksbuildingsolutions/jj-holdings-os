create or replace function public.sync_deal_stage_from_seller_situation()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  if new.deal_id is null then return new; end if;
  if new.conversation_status in ('Contacted','Conversation started','Follow-up','Qualified') then
    update public.deals
      set stage = case when stage='Research' then 'Seller conversation' else stage end,
          next_action = case
            when new.conversation_status='Qualified' then 'Finish title/payoff and underwriting, then build the target offer in Offer Lab.'
            when new.conversation_status='Follow-up' then 'Complete seller qualification and confirm the seller’s goal, timeline, payoff and decision makers.'
            else 'Learn the seller’s actual goal, timeline, payoff, condition and decision makers.' end,
          updated_at=now()
      where id=new.deal_id;
  elsif new.conversation_status in ('Not interested','Do not contact') then
    update public.deals set next_action='Review whether to pass or hold this lead; do not continue outreach contrary to the recorded seller status.',updated_at=now() where id=new.deal_id;
  end if;
  return new;
end $$;

drop trigger if exists seller_situation_sync_deal_stage on public.seller_situations;
create trigger seller_situation_sync_deal_stage after insert or update of conversation_status,deal_id on public.seller_situations for each row execute function public.sync_deal_stage_from_seller_situation();

create or replace function public.sync_deal_stage_from_offer_scenario()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  if new.deal_id is null then return new; end if;
  if new.status in ('Draft','Reviewed') then
    update public.deals set stage=case when stage in ('Research','Seller conversation','Underwriting','Due diligence') then 'Offer preparation' else stage end,next_action='Review the offer economics, seller net and transaction structure before presenting it.',updated_at=now() where id=new.deal_id;
  elsif new.status='Presented' then
    update public.deals set stage='Offer submitted',next_action='Follow up on the presented offer and record the seller response.',updated_at=now() where id=new.deal_id;
  elsif new.status='Accepted' then
    update public.deals set stage='Under contract',next_action='Confirm executed contract, deposit, title/payoff, closing path and disposition plan.',updated_at=now() where id=new.deal_id;
  end if;
  return new;
end $$;

drop trigger if exists offer_scenario_sync_deal_stage on public.offer_scenarios;
create trigger offer_scenario_sync_deal_stage after insert or update of status,deal_id on public.offer_scenarios for each row execute function public.sync_deal_stage_from_offer_scenario();

create or replace function public.sync_deal_stage_from_disposition()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  if new.status in ('Marketing to buyers','Buyer selected','Assignment signed') then
    update public.deals set stage='Disposition',next_action=case when new.status='Marketing to buyers' then 'Collect and compare verified buyer offers.' when new.status='Buyer selected' then 'Confirm buyer proof, terms, deposit and closing readiness.' else 'Confirm assignment/closing documents, funds and closing date.' end,updated_at=now() where id=new.deal_id;
  elsif new.status='Closing scheduled' then
    update public.deals set stage='Closing',next_action='Clear remaining title/closing conditions and confirm funds for the scheduled closing.',deadline=coalesce(new.buyer_close_date::timestamptz,deadline),updated_at=now() where id=new.deal_id;
  elsif new.status='Closed' then
    update public.deals set stage='Sold / closed',next_action='Record actual results and lessons, then close the deal file when complete.',updated_at=now() where id=new.deal_id;
  elsif new.status='Passed' then
    update public.deals set stage='Hold / passed',next_action='Record why the deal was passed so future screening improves.',updated_at=now() where id=new.deal_id;
  end if;
  return new;
end $$;

drop trigger if exists disposition_sync_deal_stage on public.deal_dispositions;
create trigger disposition_sync_deal_stage after insert or update of status,buyer_close_date on public.deal_dispositions for each row execute function public.sync_deal_stage_from_disposition();

create or replace function public.sync_disposition_from_buyer_offer()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  if new.status='Accepted' then
    insert into public.deal_dispositions(owner_user_id,deal_id,property_id,status,selected_buyer_id,contracted_buyer_price,updated_at)
    values(new.owner_user_id,new.deal_id,new.property_id,'Buyer selected',new.capital_partner_id,new.offer_price,now())
    on conflict(owner_user_id,deal_id) do update set status='Buyer selected',selected_buyer_id=excluded.selected_buyer_id,contracted_buyer_price=excluded.contracted_buyer_price,updated_at=now();
  end if;
  return new;
end $$;

drop trigger if exists buyer_offer_sync_disposition on public.deal_buyer_offers;
create trigger buyer_offer_sync_disposition after insert or update of status on public.deal_buyer_offers for each row execute function public.sync_disposition_from_buyer_offer();