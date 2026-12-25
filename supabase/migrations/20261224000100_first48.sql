create table public.first48_workspaces (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  revision integer not null default 0
);
alter table public.first48_workspaces enable row level security;
revoke all on public.first48_workspaces from anon, authenticated;
grant select, insert, update on public.first48_workspaces to authenticated;
grant all on public.first48_workspaces to service_role;
create policy first48_workspace_read on public.first48_workspaces
  for select to authenticated using (user_id = (select auth.uid()));
create policy first48_workspace_create on public.first48_workspaces
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy first48_workspace_update on public.first48_workspaces
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create table public.first48_feeds (
  company text primary key,
  jobs jsonb not null,
  synced_at timestamptz,
  failed_at timestamptz
);
alter table public.first48_feeds enable row level security;
revoke all on public.first48_feeds from anon, authenticated;
grant select on public.first48_feeds to anon, authenticated;
grant all on public.first48_feeds to service_role;
create policy first48_feed_read on public.first48_feeds for select to anon, authenticated using (true);

create table public.first48_outbox (
  event_key text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  job_id text not null,
  subject text not null,
  body text not null,
  status text not null default 'queued' check (status in ('queued','sending','sent','uncertain','delivered','bounced','skipped')),
  provider_id text,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);
create index first48_outbox_pending_idx on public.first48_outbox (created_at) where status = 'queued';
create index first48_outbox_provider_idx on public.first48_outbox (provider_id) where provider_id is not null;
create index first48_outbox_user_idx on public.first48_outbox (user_id);
alter table public.first48_outbox enable row level security;
revoke all on public.first48_outbox from anon, authenticated;
grant all on public.first48_outbox to service_role;
