-- Run after deploying first48-scheduler. Set the URL to the deployed function.
begin;
select vault.create_secret(
  'https://YOUR_PROJECT_REF.supabase.co/functions/v1/first48-scheduler',
  'first48_scheduler_url'
)
where not exists (select 1 from vault.secrets where name = 'first48_scheduler_url');

select cron.schedule(
  'first48-refresh-feeds', '*/15 * * * *',
  $job$select first48_private.dispatch_scheduler('feeds');$job$
);
select cron.schedule(
  'first48-queue-and-deliver', '2-59/5 * * * *',
  $job$select first48_private.dispatch_scheduler('notifications');$job$
);
commit;
