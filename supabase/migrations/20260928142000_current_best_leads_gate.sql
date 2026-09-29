-- Make the operator-facing Best Leads queue refuse historical municipal tax-sale records.
-- Keep the original evidence-gated queue as an internal base view so every existing
-- client that reads v_best_leads_queue automatically gets the stricter current-event gate.

create or replace view public.v_best_leads_queue_current
with (security_invoker = true)
as
select *
from public.v_best_leads_queue
where not (
  lower(coalesce(signal_type,'')) = 'municipal_tax_sale'
  and event_date is not null
  and event_date < now()
)
and coalesce(event_status,'') !~* 'date passed|past scheduled sale|historical tax-sale';

grant select on public.v_best_leads_queue_current to authenticated;

alter view public.v_best_leads_queue rename to v_best_leads_queue_base;
alter view public.v_best_leads_queue_current rename to v_best_leads_queue;

grant select on public.v_best_leads_queue to authenticated;
revoke all on public.v_best_leads_queue_base from anon;
revoke all on public.v_best_leads_queue_base from authenticated;
