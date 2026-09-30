drop trigger if exists property_signal_profile_equity_calc on public.property_signal_profiles;
drop function if exists public.calculate_property_estimated_equity();

alter table public.property_signal_profiles
  alter column estimated_equity set expression as (
    case
      when current_value_estimate is null or estimated_mortgage_balance is null or estimated_other_liens is null then null::numeric
      else current_value_estimate - estimated_mortgage_balance - estimated_other_liens
    end
  ),
  alter column estimated_equity_pct set expression as (
    case
      when current_value_estimate is null or current_value_estimate = 0 or estimated_mortgage_balance is null or estimated_other_liens is null then null::numeric
      else ((current_value_estimate - estimated_mortgage_balance - estimated_other_liens) / current_value_estimate) * 100
    end
  );

analyze public.property_signal_profiles;