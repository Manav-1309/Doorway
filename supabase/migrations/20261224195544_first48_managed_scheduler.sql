create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
create extension if not exists supabase_vault with schema vault;

create schema first48_private;
revoke all on schema first48_private from public, anon, authenticated;
grant usage on schema first48_private to service_role;

create table first48_private.scheduler_credentials (
  name text primary key,
  token_digest bytea not null
);
revoke all on first48_private.scheduler_credentials from public, anon, authenticated;
grant select on first48_private.scheduler_credentials to service_role;

create table first48_private.scheduler_requests (
  request_id bigint primary key,
  mode text not null,
  requested_at timestamptz not null default now()
);
revoke all on first48_private.scheduler_requests from public, anon, authenticated;

create function public.first48_check_scheduler_token(candidate text)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select exists (
    select 1 from first48_private.scheduler_credentials
    where name = 'edge'
      and token_digest = pg_catalog.sha256(pg_catalog.convert_to(candidate, 'UTF8'))
  );
$$;
revoke execute on function public.first48_check_scheduler_token(text) from public, anon, authenticated;
grant execute on function public.first48_check_scheduler_token(text) to service_role;

create function first48_private.dispatch_scheduler(mode text)
returns bigint
language plpgsql
security invoker
set search_path = ''
as $$
declare
  request_id bigint;
  scheduler_url text;
  scheduler_token text;
begin
  if mode not in ('feeds', 'notifications') then
    raise exception 'Unrecognized First48 scheduler mode';
  end if;
  select decrypted_secret into strict scheduler_url
    from vault.decrypted_secrets where name = 'first48_scheduler_url';
  select decrypted_secret into strict scheduler_token
    from vault.decrypted_secrets where name = 'first48_scheduler_token';
  request_id := net.http_post(
    url := scheduler_url,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'X-First48-Scheduler', scheduler_token
    ),
    body := jsonb_build_object('mode', mode),
    timeout_milliseconds := 90000
  );
  insert into first48_private.scheduler_requests (request_id, mode) values (request_id, mode);
  delete from first48_private.scheduler_requests where requested_at < now() - interval '7 days';
  return request_id;
end;
$$;
revoke execute on function first48_private.dispatch_scheduler(text) from public, anon, authenticated, service_role;

do $$
declare
  scheduler_token text := gen_random_uuid()::text || gen_random_uuid()::text;
begin
  perform vault.create_secret(scheduler_token, 'first48_scheduler_token');
  insert into first48_private.scheduler_credentials (name, token_digest)
    values ('edge', sha256(convert_to(scheduler_token, 'UTF8')));
end;
$$;
