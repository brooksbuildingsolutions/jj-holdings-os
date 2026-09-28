-- Never let a weaker collector pass erase stronger verified municipal tax-sale facts.
create or replace function public.preserve_verified_municipal_signal_facts()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if old.signal_type = 'municipal_tax_sale' and new.signal_type = 'municipal_tax_sale' then
    if old.event_date is not null and new.event_date is null then
      new.event_date := old.event_date;
    end if;

    if old.source_published_at is not null and new.source_published_at is null then
      new.source_published_at := old.source_published_at;
    end if;

    if nullif(trim(coalesce(old.address_line1,'')), '') is not null
       and nullif(trim(coalesce(new.address_line1,'')), '') is null then
      new.address_line1 := old.address_line1;
    end if;

    if coalesce(old.event_status,'') ~* 'date passed|past scheduled sale|historical tax-sale'
       and (new.event_date is null or new.event_date <= now()) then
      new.event_status := old.event_status;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists preserve_verified_municipal_signal_facts on public.public_signals;
create trigger preserve_verified_municipal_signal_facts
before update on public.public_signals
for each row
execute function public.preserve_verified_municipal_signal_facts();

-- Municipal tax-sale leads require a known sale date that is still ahead.
create or replace view public.v_best_leads_queue
with (security_invoker = true)
as
select *
from public.v_best_leads_queue_base
where (
  lower(coalesce(signal_type,'')) <> 'municipal_tax_sale'
  or (
    event_date is not null
    and event_date >= now()
    and coalesce(event_status,'') !~* 'date passed|past scheduled sale|historical tax-sale'
  )
);

grant select on public.v_best_leads_queue to authenticated;

-- Restore verified historical dates that older extractor passes could weaken.
update public.public_signals
set event_date = '2026-06-08T12:00:00-04:00'::timestamptz,
    event_status = 'Scheduled tax-sale date passed; current redemption/status not verified',
    updated_at = now()
where signal_type = 'municipal_tax_sale'
  and county = 'Ocean'
  and municipality in ('Point Pleasant Borough','POINT PLEASANT BORO');

update public.public_signals
set event_date = '2026-09-15T10:00:00-04:00'::timestamptz,
    source_published_at = '2026-08-24T12:00:00-04:00'::timestamptz,
    event_status = 'Scheduled tax-sale date passed; current redemption/status not verified',
    updated_at = now()
where signal_type = 'municipal_tax_sale'
  and county = 'Monmouth'
  and municipality in ('Long Branch City','LONG BRANCH CITY');
