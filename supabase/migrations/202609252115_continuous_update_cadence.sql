-- Keep JJ's monitored source pipeline continuously moving without hammering official sites.
-- Source ingestion remains every 5 minutes; downstream parcel matching and sheriff-detail
-- enrichment are tightened so newly discovered records become usable sooner.

do $$ begin
  if exists(select 1 from cron.job where jobname='jj-public-signal-match') then
    perform cron.unschedule('jj-public-signal-match');
  end if;
  if exists(select 1 from cron.job where jobname='jj-sheriff-detail-enrichment') then
    perform cron.unschedule('jj-sheriff-detail-enrichment');
  end if;
end $$;

select cron.schedule('jj-public-signal-match','*/5 * * * *',$$
  select net.http_post(
    url := 'https://mjbpnjrxzdkkrdofgbtf.supabase.co/functions/v1/match-public-signals',
    headers := jsonb_build_object(
      'Content-Type','application/json',
      'x-jj-cron-secret',(select value from public.system_config where key='cron_secret')
    ),
    body := '{"limit":30}'::jsonb,
    timeout_milliseconds := 120000
  );
$$);

select cron.schedule('jj-sheriff-detail-enrichment','*/5 * * * *',$$
  select net.http_post(
    url := 'https://mjbpnjrxzdkkrdofgbtf.supabase.co/functions/v1/enrich-sheriff-details',
    headers := jsonb_build_object(
      'Content-Type','application/json',
      'x-jj-cron-secret',(select value from public.system_config where key='cron_secret')
    ),
    body := '{"limit":20}'::jsonb,
    timeout_milliseconds := 120000
  );
$$);
