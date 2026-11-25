-- NUMU: one readable table of every player, for the Supabase dashboard.
--
-- Run once in Supabase: SQL Editor -> New query -> paste -> Run.
-- Safe to run again. Needs supabase_community.sql to have been run first.
--
-- Then open Table Editor -> numu_players to see each account with its
-- email, points, lessons, streak, level and when it was last online.
-- It updates by itself; nothing in the app writes to it.

create or replace view public.numu_players
with (security_invoker = true)
as
select
    s.name,
    u.email,
    public.numu_event_points(s.progress)                              as season_points,
    public.numu_event_points(s.progress, now() - interval '7 days')   as week_points,
    s.lessons,
    s.streak,
    s.level,
    s.xp,
    jsonb_array_length(coalesce(s.progress -> 'events', '[]'::jsonb)) as point_events,
    s.last_seen,
    (s.last_seen > now() - interval '2 minutes')                      as online_now,
    u.created_at                                                      as signed_up,
    u.last_sign_in_at,
    s.user_id
from public.player_stats s
join auth.users u on u.id = s.user_id
order by season_points desc, s.name;

-- Emails stay private: only the dashboard and NUMU's server can read this view.
revoke all on public.numu_players from public, anon, authenticated;
grant select on public.numu_players to service_role;
