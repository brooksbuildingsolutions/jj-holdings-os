-- Prevent failed parsers from starving other monitored municipalities.
select cron.unschedule(jobname)
from cron.job
where jobname in (
  'jj-municipal-signal-extractor',
  'jj-municipal-signal-extractor-a',
  'jj-municipal-signal-extractor-b',
  'jj-municipal-signal-extractor-c',
  'jj-municipal-signal-extractor-d'
);

select cron.schedule(
  'jj-municipal-signal-extractor-a',
  '1-51/10 * * * *',
  $cron$
  select net.http_post(
    url := 'https://mjbpnjrxzdkkrdofgbtf.supabase.co/functions/v1/extract-municipal-signals',
    headers := jsonb_build_object('Content-Type','application/json','x-jj-cron-secret',(select value from public.system_config where key='cron_secret')),
    body := '{"limit":3,"municipalities":["Freehold Township","Howell Township","Long Branch City"]}'::jsonb,
    timeout_milliseconds := 120000
  );
  $cron$
);

select cron.schedule(
  'jj-municipal-signal-extractor-b',
  '3-53/10 * * * *',
  $cron$
  select net.http_post(
    url := 'https://mjbpnjrxzdkkrdofgbtf.supabase.co/functions/v1/extract-municipal-signals',
    headers := jsonb_build_object('Content-Type','application/json','x-jj-cron-secret',(select value from public.system_config where key='cron_secret')),
    body := '{"limit":3,"municipalities":["Manasquan Borough","Middletown Township","Brick Township"]}'::jsonb,
    timeout_milliseconds := 120000
  );
  $cron$
);

select cron.schedule(
  'jj-municipal-signal-extractor-c',
  '5-55/10 * * * *',
  $cron$
  select net.http_post(
    url := 'https://mjbpnjrxzdkkrdofgbtf.supabase.co/functions/v1/extract-municipal-signals',
    headers := jsonb_build_object('Content-Type','application/json','x-jj-cron-secret',(select value from public.system_config where key='cron_secret')),
    body := '{"limit":3,"municipalities":["Jackson Township","Lakewood Township","Point Pleasant Beach Borough"]}'::jsonb,
    timeout_milliseconds := 120000
  );
  $cron$
);

select cron.schedule(
  'jj-municipal-signal-extractor-d',
  '7-57/10 * * * *',
  $cron$
  select net.http_post(
    url := 'https://mjbpnjrxzdkkrdofgbtf.supabase.co/functions/v1/extract-municipal-signals',
    headers := jsonb_build_object('Content-Type','application/json','x-jj-cron-secret',(select value from public.system_config where key='cron_secret')),
    body := '{"limit":2,"municipalities":["Point Pleasant Borough","Toms River Township"]}'::jsonb,
    timeout_milliseconds := 120000
  );
  $cron$
);
