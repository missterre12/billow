-- StrukPintar / 영수증 똑똑이 — database schema
-- Run once in the Supabase SQL editor (or `supabase db push`).
-- Anonymous sign-in: every row belongs to auth.uid().

-- Settings per user: language, default currency, secret token for email/SMS auto-import.
create table if not exists public.user_settings (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  lang text not null default 'id' check (lang in ('id', 'ko', 'en')),
  default_currency text not null default 'KRW',
  ingest_token text not null unique default replace(gen_random_uuid()::text, '-', ''),
  created_at timestamptz not null default now()
);

-- User-defined categories (in addition to the built-in ones in the app).
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  kind text not null default 'out' check (kind in ('in', 'out')),
  created_at timestamptz not null default now(),
  unique (user_id, name)
);

create table if not exists public.receipts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  store text,
  purchased_on date,
  total numeric(14, 2),
  currency text not null default 'KRW',
  raw_text text,
  validation jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  occurred_on date not null,
  direction text not null check (direction in ('in', 'out')),
  amount numeric(14, 2) not null check (amount >= 0),
  currency text not null default 'KRW',
  merchant text,
  category text not null default 'other',
  source text not null check (source in ('receipt', 'email', 'sms', 'manual')),
  note text,
  external_id text,                 -- email message id / sms hash, prevents double import
  receipt_id uuid references public.receipts(id) on delete cascade,
  needs_review boolean not null default false,
  review_reasons text[] not null default '{}',
  possible_duplicate_of uuid references public.transactions(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (user_id, external_id)
);

create table if not exists public.items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  receipt_id uuid references public.receipts(id) on delete cascade,
  transaction_id uuid references public.transactions(id) on delete cascade,
  raw_name text not null,
  normalized_name text not null,
  category text not null default 'other',
  unit_price numeric(14, 2),
  quantity numeric not null default 1,
  line_total numeric(14, 2) not null,
  currency text not null default 'KRW',
  store text,
  purchased_on date,
  created_at timestamptz not null default now()
);

-- Browser push subscriptions (one per installed phone/browser).
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

create index if not exists transactions_user_date on public.transactions (user_id, occurred_on desc);
create index if not exists items_user_name on public.items (user_id, normalized_name, purchased_on desc);

alter table public.user_settings enable row level security;
alter table public.categories enable row level security;
alter table public.receipts enable row level security;
alter table public.transactions enable row level security;
alter table public.items enable row level security;
alter table public.push_subscriptions enable row level security;

create policy "own settings" on public.user_settings for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own categories" on public.categories for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own receipts" on public.receipts for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own transactions" on public.transactions for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own items" on public.items for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own push" on public.push_subscriptions for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create or replace view public.price_history with (security_invoker = true) as
select
  normalized_name,
  store,
  purchased_on,
  currency,
  coalesce(unit_price, round(line_total / nullif(quantity, 0), 2)) as unit_price,
  category
from public.items
where normalized_name is not null;

-- Live updates in the app when a transaction arrives from email/SMS.
alter publication supabase_realtime add table public.transactions;
