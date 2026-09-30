create or replace function public.calculate_property_estimated_equity()
returns trigger language plpgsql security invoker set search_path=public as $$
begin
  if new.current_value_estimate is not null and new.estimated_mortgage_balance is not null and new.estimated_other_liens is not null then
    new.estimated_equity := new.current_value_estimate - new.estimated_mortgage_balance - new.estimated_other_liens;
    new.estimated_equity_pct := case when new.current_value_estimate > 0 then round((new.estimated_equity / new.current_value_estimate) * 100, 2) else null end;
  else
    new.estimated_equity := null;
    new.estimated_equity_pct := null;
  end if;
  return new;
end $$;

drop trigger if exists property_signal_profile_equity_calc on public.property_signal_profiles;
create trigger property_signal_profile_equity_calc before insert or update of current_value_estimate,estimated_mortgage_balance,estimated_other_liens on public.property_signal_profiles for each row execute function public.calculate_property_estimated_equity();
revoke all on function public.calculate_property_estimated_equity() from anon;
grant execute on function public.calculate_property_estimated_equity() to authenticated;