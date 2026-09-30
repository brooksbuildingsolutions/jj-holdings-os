create or replace function public.sync_deal_stage_from_offer_scenario()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  if new.deal_id is null then return new; end if;
  if new.status='Draft' then
    update public.deals set next_action='Finish underwriting, seller-net review and transaction-structure review before presenting this draft offer.',updated_at=now() where id=new.deal_id;
  elsif new.status='Reviewed' then
    update public.deals set stage=case when stage in ('Research','Seller conversation','Underwriting','Due diligence') then 'Offer preparation' else stage end,next_action='Offer economics reviewed. Confirm the seller-facing terms and transaction structure before presenting it.',updated_at=now() where id=new.deal_id;
  elsif new.status='Presented' then
    update public.deals set stage='Offer submitted',next_action='Follow up on the presented offer and record the seller response.',updated_at=now() where id=new.deal_id;
  elsif new.status='Accepted' then
    update public.deals set stage='Under contract',next_action='Confirm executed contract, deposit, title/payoff, closing path and disposition plan.',updated_at=now() where id=new.deal_id;
  end if;
  return new;
end $$;