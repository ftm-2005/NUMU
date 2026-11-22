-- NUMU community: real leaderboard, real leagues, and chat (channels + direct messages).
-- Run this once in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.
-- It is safe to run again; nothing is dropped. Run supabase_schema.sql first.
--
-- Like the rest of the schema, Row Level Security is on with no policies, so only
-- the backend (secret key) can read or write. The functions below are callable by
-- the backend only.

-- ---------------------------------------------------------------------------
-- Progress and the leaderboard
-- ---------------------------------------------------------------------------
-- One row per account. The app saves the player's whole progress (lessons,
-- events with points, badges...) so it follows them to any device, plus a few
-- numbers the leaderboard needs. Weekly and season points are worked out from
-- the saved events, so "this week" is always current.

create table if not exists public.player_stats (
    user_id     uuid        primary key references auth.users (id) on delete cascade,
    name        text        not null check (char_length(name) between 1 and 40),
    xp          integer     not null default 0 check (xp >= 0),
    lessons     integer     not null default 0 check (lessons >= 0),
    streak      integer     not null default 0 check (streak >= 0),
    level       text        not null default '',
    progress    jsonb       not null default '{}'::jsonb,
    last_seen   timestamptz not null default now(),
    created_at  timestamptz not null default now(),
    updated_at  timestamptz not null default now()
);

alter table public.player_stats enable row level security;

-- Sum of event points, all time or since a moment.
create or replace function public.numu_event_points(p_progress jsonb, p_since timestamptz default null)
returns integer
language sql
immutable
as $$
    select coalesce(sum(greatest(0, least(1000, (e ->> 'points')::numeric)))::integer, 0)
    from jsonb_array_elements(coalesce(p_progress -> 'events', '[]'::jsonb)) as e
    where jsonb_typeof(e -> 'points') = 'number'
      and (p_since is null or (e ->> 'at')::timestamptz >= p_since);
$$;

-- ---------------------------------------------------------------------------
-- Leagues (friends compete with an invite code)
-- ---------------------------------------------------------------------------

create table if not exists public.leagues (
    id         uuid        primary key default gen_random_uuid(),
    name       text        not null check (char_length(name) between 2 and 32),
    code       text        not null unique check (code ~ '^[A-Z2-9]{6}$'),
    created_by uuid        references auth.users (id) on delete set null,
    created_at timestamptz not null default now()
);

create table if not exists public.league_members (
    league_id uuid        not null references public.leagues (id) on delete cascade,
    user_id   uuid        not null references auth.users (id) on delete cascade,
    joined_at timestamptz not null default now(),
    primary key (league_id, user_id)
);

create index if not exists league_members_user_idx on public.league_members (user_id);

alter table public.leagues        enable row level security;
alter table public.league_members enable row level security;

-- Ranked table: everyone, or one league's members.
create or replace function public.numu_leaderboard(p_period text default 'week', p_league uuid default null)
returns table (
    user_id   uuid,
    name      text,
    xp        integer,
    lessons   integer,
    streak    integer,
    level     text,
    points    integer,
    last_seen timestamptz
)
language sql
stable
as $$
    select s.user_id, s.name, s.xp, s.lessons, s.streak, s.level,
           case when p_period = 'season'
                then public.numu_event_points(s.progress)
                else public.numu_event_points(s.progress, now() - interval '7 days')
           end as points,
           s.last_seen
    from public.player_stats s
    where p_league is null
       or exists (select 1 from public.league_members m
                  where m.league_id = p_league and m.user_id = s.user_id)
    order by points desc, s.xp desc, s.created_at
    limit 200;
$$;

-- ---------------------------------------------------------------------------
-- Community: channels, direct messages, messages, reactions
-- ---------------------------------------------------------------------------
-- kind = 'public': anyone can see and join. kind = 'dm': exactly two members,
-- dm_key = the two user ids sorted and joined, so each pair has one DM.

create table if not exists public.channels (
    id              uuid        primary key default gen_random_uuid(),
    kind            text        not null check (kind in ('public', 'dm')),
    slug            text        unique check (slug ~ '^[a-z0-9-]{2,32}$'),
    name            text        not null check (char_length(name) between 2 and 32),
    description     text        not null default '' check (char_length(description) <= 140),
    icon            text        not null default 'hash' check (char_length(icon) <= 24),
    dm_key          text        unique,
    created_by      uuid        references auth.users (id) on delete set null,
    created_at      timestamptz not null default now(),
    last_message_at timestamptz,
    check ((kind = 'dm') = (dm_key is not null))
);

create table if not exists public.channel_members (
    channel_id   uuid        not null references public.channels (id) on delete cascade,
    user_id      uuid        not null references auth.users (id) on delete cascade,
    joined_at    timestamptz not null default now(),
    last_read_id bigint      not null default 0,
    primary key (channel_id, user_id)
);

create index if not exists channel_members_user_idx on public.channel_members (user_id);

create table if not exists public.messages (
    id         bigint      generated always as identity primary key,
    channel_id uuid        not null references public.channels (id) on delete cascade,
    user_id    uuid        references auth.users (id) on delete set null,
    body       text        not null check (char_length(body) between 1 and 2000),
    reply_to   bigint      references public.messages (id) on delete set null,
    created_at timestamptz not null default now(),
    edited_at  timestamptz,
    deleted_at timestamptz
);

create index if not exists messages_channel_idx on public.messages (channel_id, id desc);

create table if not exists public.message_reactions (
    message_id bigint      not null references public.messages (id) on delete cascade,
    user_id    uuid        not null references auth.users (id) on delete cascade,
    emoji      text        not null check (char_length(emoji) between 1 and 16),
    created_at timestamptz not null default now(),
    primary key (message_id, user_id, emoji)
);

alter table public.channels          enable row level security;
alter table public.channel_members   enable row level security;
alter table public.messages          enable row level security;
alter table public.message_reactions enable row level security;

-- Keep channels.last_message_at current so the sidebar can sort by activity.
create or replace function public.numu_touch_channel()
returns trigger
language plpgsql
as $$
begin
    update public.channels set last_message_at = new.created_at where id = new.channel_id;
    return new;
end;
$$;

drop trigger if exists messages_touch_channel on public.messages;
create trigger messages_touch_channel after insert on public.messages
    for each row execute function public.numu_touch_channel();

-- Starter channels.
insert into public.channels (kind, slug, name, description, icon) values
    ('public', 'general',       'general',       'Say hi and chat about anything NUMU.',              'hash'),
    ('public', 'market-talk',   'market-talk',   'Qatar stocks, news and your Pick 3 reasoning.',    'chart'),
    ('public', 'learning-help', 'learning-help', 'Stuck on a lesson or a term? Ask here.',           'book'),
    ('public', 'escape-room',   'escape-room',   'Escape room times, tips (no spoilers!).',          'unlock'),
    ('public', 'ideas',         'ideas',         'What should NUMU build next?',                     'sparkles')
on conflict (slug) do nothing;

-- Everything the sidebar needs for one user, in one call: public channels
-- (joined or not) and their DMs, with member counts, unread counts and the
-- last message.
create or replace function public.numu_community_overview(p_user uuid)
returns table (
    id              uuid,
    kind            text,
    slug            text,
    name            text,
    description     text,
    icon            text,
    joined          boolean,
    members         integer,
    unread          integer,
    last_message_at timestamptz,
    last_body       text,
    last_author     text,
    other_user      uuid,
    other_name      text,
    other_seen      timestamptz
)
language sql
stable
as $$
    select c.id, c.kind, c.slug, c.name, c.description, c.icon,
           (me.user_id is not null) as joined,
           (select count(*)::integer from public.channel_members cm where cm.channel_id = c.id) as members,
           case when me.user_id is null then 0 else
               (select count(*)::integer from public.messages m
                where m.channel_id = c.id and m.id > me.last_read_id
                  and m.deleted_at is null and m.user_id is distinct from p_user)
           end as unread,
           c.last_message_at,
           lm.body, lm.author,
           o.user_id, o.name, o.last_seen
    from public.channels c
    left join public.channel_members me on me.channel_id = c.id and me.user_id = p_user
    left join lateral (
        select case when m.deleted_at is null then left(m.body, 120) else '' end as body,
               coalesce(s.name, 'Someone') as author
        from public.messages m
        left join public.player_stats s on s.user_id = m.user_id
        where m.channel_id = c.id
        order by m.id desc limit 1
    ) lm on true
    left join lateral (
        select s.user_id, s.name, s.last_seen
        from public.channel_members om
        join public.player_stats s on s.user_id = om.user_id
        where c.kind = 'dm' and om.channel_id = c.id and om.user_id <> p_user
        limit 1
    ) o on true
    where c.kind = 'public' or me.user_id is not null
    order by c.kind desc, c.last_message_at desc nulls last, c.created_at;
$$;

-- Find or create the DM between two people. Returns the channel id.
create or replace function public.numu_open_dm(p_user uuid, p_other uuid)
returns uuid
language plpgsql
as $$
declare
    v_key text := least(p_user::text, p_other::text) || ':' || greatest(p_user::text, p_other::text);
    v_id  uuid;
begin
    if p_user = p_other then
        raise exception 'You cannot message yourself' using errcode = 'P0001';
    end if;

    select id into v_id from public.channels where dm_key = v_key;

    if v_id is null then
        insert into public.channels (kind, name, dm_key, created_by)
        values ('dm', 'direct', v_key, p_user)
        on conflict (dm_key) do nothing
        returning id into v_id;

        if v_id is null then
            select id into v_id from public.channels where dm_key = v_key;
        end if;
    end if;

    insert into public.channel_members (channel_id, user_id)
    values (v_id, p_user), (v_id, p_other)
    on conflict do nothing;

    return v_id;
end;
$$;

-- Only the backend may call these.
revoke execute on function public.numu_event_points(jsonb, timestamptz)   from public, anon, authenticated;
revoke execute on function public.numu_leaderboard(text, uuid)             from public, anon, authenticated;
revoke execute on function public.numu_community_overview(uuid)            from public, anon, authenticated;
revoke execute on function public.numu_open_dm(uuid, uuid)                 from public, anon, authenticated;
grant  execute on function public.numu_event_points(jsonb, timestamptz)   to service_role;
grant  execute on function public.numu_leaderboard(text, uuid)             to service_role;
grant  execute on function public.numu_community_overview(uuid)            to service_role;
grant  execute on function public.numu_open_dm(uuid, uuid)                 to service_role;

-- ---------------------------------------------------------------------------
-- Fast paths: one database round trip per chat refresh / message / badge check
-- ---------------------------------------------------------------------------

-- A page of messages (latest 50, or the 50 before p_before), oldest first, with
-- author names, reply previews and grouped reactions.
create or replace function public.numu_messages(p_user uuid, p_channel uuid, p_before bigint default null)
returns jsonb
language sql
stable
as $$
    select coalesce(jsonb_agg(q.m order by q.id), '[]'::jsonb)
    from (
        select x.id, jsonb_build_object(
            'id', x.id,
            'user_id', x.user_id,
            'author_name', coalesce(s.name, 'Former member'),
            'author_level', coalesce(s.level, ''),
            'body', case when x.deleted_at is null then x.body else '' end,
            'deleted', x.deleted_at is not null,
            'edited', x.edited_at is not null and x.deleted_at is null,
            'created_at', x.created_at,
            'reply', case when x.reply_to is null then null else (
                select jsonb_build_object('id', r.id, 'author', coalesce(rs.name, 'Former member'),
                                          'body', case when r.deleted_at is null then left(r.body, 140) else '' end)
                from public.messages r
                left join public.player_stats rs on rs.user_id = r.user_id
                where r.id = x.reply_to) end,
            'reactions', case when x.deleted_at is not null then '[]'::jsonb else (
                select coalesce(jsonb_agg(jsonb_build_object('emoji', g.emoji, 'count', g.n, 'mine', g.mine, 'names', to_jsonb(g.names)) order by g.first), '[]'::jsonb)
                from (
                    select mr.emoji, count(*)::integer as n, bool_or(mr.user_id = p_user) as mine,
                           (array_agg(coalesce(ps.name, 'Someone') order by mr.created_at))[1:8] as names,
                           min(mr.created_at) as first
                    from public.message_reactions mr
                    left join public.player_stats ps on ps.user_id = mr.user_id
                    where mr.message_id = x.id
                    group by mr.emoji
                ) g) end
        ) as m
        from (
            select * from public.messages
            where channel_id = p_channel and (p_before is null or id < p_before)
            order by id desc
            limit 50
        ) x
        left join public.player_stats s on s.user_id = x.user_id
    ) q;
$$;

-- Everything the Community page needs, and marks the caller as online.
create or replace function public.numu_poll(p_user uuid, p_name text, p_channel uuid default null)
returns jsonb
language plpgsql
as $$
declare
    v_channel jsonb;
    v_last    bigint;
    v_member  boolean := false;
    v_msgs    jsonb := '[]'::jsonb;
begin
    insert into public.player_stats (user_id, name, last_seen)
    values (p_user, left(p_name, 40), now())
    on conflict (user_id) do update set last_seen = now(), name = excluded.name;

    if p_channel is not null then
        select jsonb_build_object('id', c.id, 'kind', c.kind, 'name', c.name, 'slug', c.slug,
                                  'description', c.description, 'icon', c.icon, 'created_by', c.created_by)
        into v_channel
        from public.channels c where c.id = p_channel;

        if v_channel is not null then
            select last_read_id into v_last from public.channel_members
            where channel_id = p_channel and user_id = p_user;
            v_member := found;

            if v_channel ->> 'kind' = 'dm' and not v_member then
                v_channel := null;
            else
                v_channel := v_channel || jsonb_build_object('joined', v_member, 'last_read_id', coalesce(v_last, 0));
                v_msgs := public.numu_messages(p_user, p_channel, null);
            end if;
        end if;
    end if;

    return jsonb_build_object(
        'rows', (select coalesce(jsonb_agg(to_jsonb(o)), '[]'::jsonb) from public.numu_community_overview(p_user) o),
        'people', (select coalesce(jsonb_agg(jsonb_build_object('user_id', p.user_id, 'name', p.name, 'level', p.level, 'last_seen', p.last_seen)
                                   order by p.last_seen desc), '[]'::jsonb)
                   from (select user_id, name, level, last_seen from public.player_stats order by last_seen desc limit 200) p),
        'channel', v_channel,
        'messages', v_msgs
    );
end;
$$;

-- Post a message: joins a public channel if needed, limits bursts, marks it read.
create or replace function public.numu_send(p_user uuid, p_channel uuid, p_body text, p_reply bigint default null)
returns bigint
language plpgsql
as $$
declare
    v_kind   text;
    v_id     bigint;
    v_recent integer;
begin
    select kind into v_kind from public.channels where id = p_channel;
    if v_kind is null then
        raise exception 'That channel no longer exists.' using errcode = 'NM404';
    end if;

    if not exists (select 1 from public.channel_members where channel_id = p_channel and user_id = p_user) then
        if v_kind <> 'public' then
            raise exception 'You are not in this conversation.' using errcode = 'NM403';
        end if;
        insert into public.channel_members (channel_id, user_id) values (p_channel, p_user) on conflict do nothing;
    end if;

    select count(*) into v_recent from public.messages
    where user_id = p_user and created_at > now() - interval '10 seconds';
    if v_recent >= 8 then
        raise exception 'Slow down a little, then try again.' using errcode = 'NM429';
    end if;

    if p_reply is not null and not exists (select 1 from public.messages where id = p_reply and channel_id = p_channel) then
        p_reply := null;
    end if;

    insert into public.messages (channel_id, user_id, body, reply_to)
    values (p_channel, p_user, p_body, p_reply)
    returning id into v_id;

    update public.channel_members set last_read_id = v_id where channel_id = p_channel and user_id = p_user;
    update public.player_stats set last_seen = now() where user_id = p_user;
    return v_id;
end;
$$;

-- Unread total for the nav badge; also marks the caller as online.
create or replace function public.numu_unread(p_user uuid, p_name text)
returns integer
language plpgsql
as $$
begin
    insert into public.player_stats (user_id, name, last_seen)
    values (p_user, left(p_name, 40), now())
    on conflict (user_id) do update set last_seen = now(), name = excluded.name;

    return (select coalesce(sum(o.unread), 0)::integer from public.numu_community_overview(p_user) o);
end;
$$;

-- The caller's leagues with member counts.
create or replace function public.numu_my_leagues(p_user uuid)
returns table (id uuid, name text, code text, created_by uuid, created_at timestamptz, members integer)
language sql
stable
as $$
    select l.id, l.name, l.code, l.created_by, l.created_at,
           (select count(*)::integer from public.league_members m2 where m2.league_id = l.id)
    from public.leagues l
    join public.league_members m on m.league_id = l.id and m.user_id = p_user
    order by l.created_at;
$$;

revoke execute on function public.numu_messages(uuid, uuid, bigint)    from public, anon, authenticated;
revoke execute on function public.numu_poll(uuid, text, uuid)          from public, anon, authenticated;
revoke execute on function public.numu_send(uuid, uuid, text, bigint)  from public, anon, authenticated;
revoke execute on function public.numu_unread(uuid, text)              from public, anon, authenticated;
revoke execute on function public.numu_my_leagues(uuid)                from public, anon, authenticated;
grant  execute on function public.numu_messages(uuid, uuid, bigint)    to service_role;
grant  execute on function public.numu_poll(uuid, text, uuid)          to service_role;
grant  execute on function public.numu_send(uuid, uuid, text, bigint)  to service_role;
grant  execute on function public.numu_unread(uuid, text)              to service_role;
grant  execute on function public.numu_my_leagues(uuid)                to service_role;
