-- Billow — per-user and global usage limits for the AI edge functions.
-- Run after 001_init.sql. Only the service role (edge functions) can call consume_quota.

create table if not exists public.usage_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,                       -- scan | ask | parse | ingest | test
  created_at timestamptz not null default now()
);
create index if not exists usage_log_user_kind_time on public.usage_log (user_id, kind, created_at desc);
create index if not exists usage_log_time on public.usage_log (created_at desc);

-- RLS on with no policies: clients can't read or write it directly.
alter table public.usage_log enable row level security;

-- Returns 'ok' (and records the call), 'user_limit' or 'global_limit'.
create or replace function public.consume_quota(
  p_user uuid, p_kind text, p_per_hour int, p_global_per_day int
) returns text
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  -- serialize concurrent calls of the same user+kind so parallel requests can't slip past the limit
  perform pg_advisory_xact_lock(hashtext(p_user::text || p_kind));

  select count(*) into n from public.usage_log
    where user_id = p_user and kind = p_kind and created_at > now() - interval '1 hour';
  if n >= p_per_hour then return 'user_limit'; end if;

  select count(*) into n from public.usage_log where created_at > now() - interval '1 day';
  if n >= p_global_per_day then return 'global_limit'; end if;

  insert into public.usage_log (user_id, kind) values (p_user, p_kind);

  -- housekeeping: occasionally drop old rows
  if random() < 0.02 then
    delete from public.usage_log where created_at < now() - interval '2 days';
  end if;
  return 'ok';
end $$;

revoke all on function public.consume_quota(uuid, text, int, int) from public, anon, authenticated;
grant execute on function public.consume_quota(uuid, text, int, int) to service_role;
