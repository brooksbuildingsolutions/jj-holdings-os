select cron.schedule(
  'jj-municipal-source-monitor',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := 'https://mjbpnjrxzdkkrdofgbtf.supabase.co/functions/v1/monitor-municipality-sources',
    headers := jsonb_build_object(
      'Content-Type','application/json',
      'x-jj-cron-secret',(select value from public.system_config where key='cron_secret')
    ),
    body := '{"limit":40}'::jsonb,
    timeout_milliseconds := 120000
  );
  $$
);
