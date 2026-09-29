-- Replace temporary municipality shards with one rotating extractor job.
-- extract-municipal-signals v2.1 now orders work by last attempted check,
-- so failed parsers cannot starve other monitored municipalities.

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
  'jj-municipal-signal-extractor',
  '1-56/5 * * * *',
  $cron$
  select net.http_post(
    url := 'https://mjbpnjrxzdkkrdofgbtf.supabase.co/functions/v1/extract-municipal-signals',
    headers := jsonb_build_object(
      'Content-Type','application/json',
      'x-jj-cron-secret',(select value from public.system_config where key='cron_secret')
    ),
    body := '{"limit":5}'::jsonb,
    timeout_milliseconds := 120000
  );
  $cron$
);
