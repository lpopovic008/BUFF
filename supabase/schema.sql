-- Run this once in the Supabase SQL Editor (dashboard -> SQL Editor -> New
-- query) for this project. There is no tool in this repo's CI/CD that can
-- run migrations against Supabase automatically, so this file is applied by
-- hand, same as the free-tier services elsewhere in this project (Render,
-- the Supabase project itself) needed a one-time dashboard action.
--
-- One row per signed-in user, holding the exact JSON blob
-- src/lib/localStore.ts's exportAllData()/importAllData() already produce
-- and consume — this is a near drop-in replacement for what
-- google-drive-sync.ts used to keep in a hidden Google Drive file, just
-- backed by Postgres and gated by a real account instead of a Drive OAuth
-- token. See docs/architecture.md for why this stays a single jsonb blob
-- instead of normalized tables (nothing today needs cross-user/cross-league
-- queries — if that changes, this table migrates cleanly since it already
-- holds the whole shape).
create table if not exists public.app_data (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.app_data enable row level security;

-- Every policy is scoped to auth.uid() = user_id — a signed-in user can
-- only ever read or write their own row. Nobody, including this app's own
-- publishable key holder, can read another user's data; the anon/public
-- key has no privileges beyond what these policies grant.
create policy "select own row" on public.app_data
  for select using (auth.uid() = user_id);

create policy "insert own row" on public.app_data
  for insert with check (auth.uid() = user_id);

create policy "update own row" on public.app_data
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Suggestions for the app (Settings → Suggest an improvement). Anyone can
-- send one, signed in or not; nobody can read them back through the app —
-- there's no select policy, so only the project owner sees them, in the
-- dashboard (Table Editor → suggestions). Each is held to 2,000 characters
-- (as the form is, see src/lib/support.ts), and a signed-in sender's id is
-- kept with it.
create table if not exists public.suggestions (
  id bigint generated always as identity primary key,
  body text not null check (char_length(body) between 1 and 2000),
  user_id uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.suggestions enable row level security;

create policy "anyone can send a suggestion" on public.suggestions
  for insert to anon, authenticated
  with check (user_id is null or user_id = auth.uid());

-- Commish Pro (see docs/payments.md): one row per signed-in user who has
-- ever subscribed, kept up to date by the billing functions
-- (supabase/functions/billing, billing-webhook) with the service role key —
-- there's no insert or update policy, so nobody can make themselves Pro
-- from the app. A user can read only their own row.
--   provider: how they pay — 'stripe' and 'paypal' renew by themselves;
--     'venmo' is a month at a time, approved by hand; 'comp' is given free.
--   status: 'active'; 'canceling' (cancelled, still Pro until
--     current_period_end); 'past_due' (a renewal failed, the processor
--     retrying); 'canceled'.
--   current_period_end: when what's been paid for runs out (null for comp:
--     never).
create table if not exists public.subscriptions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  provider text not null check (provider in ('stripe', 'paypal', 'venmo', 'comp')),
  status text not null check (status in ('active', 'canceling', 'past_due', 'canceled')),
  current_period_end timestamptz,
  stripe_customer text,
  external_id text,
  updated_at timestamptz not null default now()
);

alter table public.subscriptions enable row level security;

create policy "select own subscription" on public.subscriptions
  for select using (auth.uid() = user_id);

-- A Venmo payment waiting to be matched: the code a user's told to put in
-- their payment's note, until the owner approves it (Settings → Commish Pro).
-- Written and read only by the billing function, with the service role key.
create table if not exists public.venmo_claims (
  code text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  approved_at timestamptz
);

alter table public.venmo_claims enable row level security;
