-- NUMU: pinned stock agents, saved per account.
--
-- Run once in Supabase: SQL Editor -> New query -> paste -> Run. Safe to run again.
--
-- Before this, pins lived only in the server's memory, so on Vercel they disappeared
-- whenever the server restarted (often within minutes) and were shared by everyone.

create table if not exists public.stock_agents (
    user_id            uuid        not null references auth.users (id) on delete cascade,
    symbol             text        not null check (symbol ~ '^[A-Z0-9.]{1,12}$'),
    company            text        not null,
    pinned_at          timestamptz not null default now(),
    status             text        not null default 'waiting_for_research',
    last_researched_at timestamptz,
    latest_report      jsonb,
    primary key (user_id, symbol)
);

-- Only NUMU's server (secret key) can read or change pins.
alter table public.stock_agents enable row level security;
revoke all on public.stock_agents from public, anon, authenticated;
grant select, insert, update, delete on public.stock_agents to service_role;
