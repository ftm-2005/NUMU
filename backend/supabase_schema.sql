-- NUMU virtual portfolio schema for Supabase (Postgres), one portfolio per account.
-- Run this once in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.
-- It is safe to run again; nothing is dropped.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

-- One row per account. user_id is the Supabase Auth user's id, so deleting
-- an account also deletes its portfolio.
create table if not exists public.portfolios (
    user_id    uuid primary key references auth.users (id) on delete cascade,
    cash       numeric(18, 4) not null default 10000 check (cash >= 0),
    created_at timestamptz    not null default now()
);

-- Shares currently owned. A row is deleted when the quantity reaches zero.
create table if not exists public.holdings (
    user_id  uuid    not null references public.portfolios (user_id) on delete cascade,
    symbol   text    not null,
    quantity integer not null check (quantity > 0),
    primary key (user_id, symbol)
);

-- Append-only trade history.
create table if not exists public.transactions (
    id         bigint generated always as identity primary key,
    user_id    uuid           not null references public.portfolios (user_id) on delete cascade,
    type       text           not null check (type in ('buy', 'sell')),
    symbol     text           not null,
    quantity   integer        not null check (quantity > 0),
    price      numeric(18, 4) not null check (price > 0),
    total      numeric(18, 4) not null,
    data_mode  text           not null default 'manual_snapshot',
    created_at timestamptz    not null default now()
);

create index if not exists transactions_user_created_idx
    on public.transactions (user_id, created_at);

-- ---------------------------------------------------------------------------
-- Security
-- ---------------------------------------------------------------------------
-- Row Level Security is on with no policies, so the publishable/anon key can
-- read and write nothing. Only the backend, which uses the secret key, gets in.

alter table public.portfolios   enable row level security;
alter table public.holdings     enable row level security;
alter table public.transactions enable row level security;

-- ---------------------------------------------------------------------------
-- apply_trade: one buy or sell, done atomically
-- ---------------------------------------------------------------------------
-- The backend looks up the price and passes it in. This function locks the
-- portfolio row, re-checks funds/shares, then updates cash, holdings and the
-- history together, so two trades at the same moment cannot overspend.

create or replace function public.apply_trade(
    p_user_id   uuid,
    p_type      text,
    p_symbol    text,
    p_quantity  integer,
    p_price     numeric,
    p_data_mode text default 'manual_snapshot'
)
returns public.transactions
language plpgsql
set search_path = ''
as $$
declare
    v_symbol text := upper(trim(p_symbol));
    v_total  numeric;
    v_cash   numeric;
    v_owned  integer;
    v_tx     public.transactions;
begin
    if p_type not in ('buy', 'sell') then
        raise exception 'Invalid trade type';
    end if;
    if p_quantity is null or p_quantity <= 0 then
        raise exception 'Quantity must be a positive integer';
    end if;
    if p_price is null or p_price <= 0 then
        raise exception 'Invalid stock price';
    end if;

    v_total := p_price * p_quantity;

    -- Create the portfolio on first use, then lock it for this trade.
    insert into public.portfolios (user_id)
    values (p_user_id)
    on conflict (user_id) do nothing;

    select cash into v_cash
    from public.portfolios
    where user_id = p_user_id
    for update;

    if p_type = 'buy' then
        if v_cash < v_total then
            raise exception 'Insufficient virtual funds';
        end if;

        update public.portfolios
        set cash = cash - v_total
        where user_id = p_user_id;

        insert into public.holdings (user_id, symbol, quantity)
        values (p_user_id, v_symbol, p_quantity)
        on conflict (user_id, symbol)
        do update set quantity = public.holdings.quantity + excluded.quantity;
    else
        select quantity into v_owned
        from public.holdings
        where user_id = p_user_id and symbol = v_symbol;

        if coalesce(v_owned, 0) < p_quantity then
            raise exception 'Not enough shares to sell';
        end if;

        if v_owned = p_quantity then
            delete from public.holdings
            where user_id = p_user_id and symbol = v_symbol;
        else
            update public.holdings
            set quantity = quantity - p_quantity
            where user_id = p_user_id and symbol = v_symbol;
        end if;

        update public.portfolios
        set cash = cash + v_total
        where user_id = p_user_id;
    end if;

    insert into public.transactions (user_id, type, symbol, quantity, price, total, data_mode)
    values (p_user_id, p_type, v_symbol, p_quantity, p_price, v_total, p_data_mode)
    returning * into v_tx;

    return v_tx;
end;
$$;

-- Only the backend's secret key may call it.
revoke execute on function public.apply_trade(uuid, text, text, integer, numeric, text)
    from public, anon, authenticated;
grant execute on function public.apply_trade(uuid, text, text, integer, numeric, text)
    to service_role;

-- ---------------------------------------------------------------------------
-- QSE prices, refreshed once a day by snapshots/update_prices.py
-- ---------------------------------------------------------------------------
-- stock_prices holds the latest close for each company; the app reads it.
-- price_history keeps one close per company per trading day, for charts.
-- Both are server-only, like the tables above.

create table if not exists public.stock_prices (
    symbol         text           primary key,
    company        text           not null,
    price          numeric(18, 4) not null check (price > 0),
    change_percent numeric(9, 4),
    market_cap     text,
    revenue        text,
    source         text           not null,
    price_as_of    date           not null,
    updated_at     timestamptz    not null default now()
);

create table if not exists public.price_history (
    symbol         text           not null,
    trade_date     date           not null,
    close          numeric(18, 4) not null check (close > 0),
    change_percent numeric(9, 4),
    source         text           not null,
    primary key (symbol, trade_date)
);

alter table public.stock_prices  enable row level security;
alter table public.price_history enable row level security;

-- ---------------------------------------------------------------------------
-- Daily challenge: each account picks 3 stocks before a trading day opens
-- ---------------------------------------------------------------------------
-- One row per account per trading day. Picks can change until 09:30 Doha.
-- After the day's closing prices are saved, the backend scores every entry
-- for that day: return = average % change of the 3 picks, and ranked
-- entries are ranked against each other for points.

create table if not exists public.challenge_entries (
    user_id      uuid        not null references auth.users (id) on delete cascade,
    session_date date        not null,
    mode         text        not null check (mode in ('ranked', 'practice')),
    picks        text[]      not null check (cardinality(picks) = 3),
    reasons      jsonb       not null default '{}'::jsonb,
    diversified  boolean     not null default false,
    status       text        not null default 'pending' check (status in ('pending', 'scored', 'void')),
    pick_changes jsonb,
    return_pct   numeric(9, 4),
    rank         integer,
    field_size   integer,
    percentile   numeric(6, 4),
    placement    text,
    points       integer,
    submitted_at timestamptz not null default now(),
    scored_at    timestamptz,
    primary key (user_id, session_date)
);

create index if not exists challenge_entries_session_idx
    on public.challenge_entries (session_date, status);

alter table public.challenge_entries enable row level security;
