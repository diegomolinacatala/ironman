-- The GPS track of a completed session, to draw its map.
--
-- 1. workout_routes: one encoded polyline per workout (Google's algorithm, simplified), written by
--    the Garmin sync from the activity file. Apart from `workouts.completed`, so plan reads stay small.
--    `shared_polyline` is the same track without the surroundings of the start and the end (home).
-- 2. get_feed_activity(): adds `route`: the whole track for the athlete, the shared one for a friend
--    and only with visibility 'full'. Never for 'summary' or 'busy'.

create table if not exists public.workout_routes (
  workout_id uuid primary key references public.workouts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  polyline text not null check (char_length(polyline) between 1 and 20000),
  shared_polyline text check (shared_polyline is null or char_length(shared_polyline) between 1 and 20000),
  updated_at timestamptz not null default now()
);
create index if not exists workout_routes_user_idx on public.workout_routes (user_id);

alter table public.workout_routes enable row level security;
revoke all on public.workout_routes from anon, authenticated;
grant select on public.workout_routes to authenticated;
grant all on public.workout_routes to service_role;

-- Only the athlete reads the table; friends go through get_feed_activity().
drop policy if exists workout_routes_select_own on public.workout_routes;
create policy workout_routes_select_own on public.workout_routes
  for select to authenticated
  using (user_id = (select auth.uid()));

create or replace function public.get_feed_activity(p_event_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select private.require_uid() as id),
  found as (
    select e.id as event_id, p.id as actor_id, p.display_name, w.*,
      (e.actor_id = me.id or p.visibility = 'full') as is_full,
      case when e.actor_id = me.id then r.polyline when p.visibility = 'full' then r.shared_polyline end as route
    from me
    join public.activity_events e on e.id = p_event_id and e.type = 'workout_completed'
    join public.profiles p on p.id = e.actor_id
    join public.workouts w
      on w.id = private.try_uuid(e.payload ->> 'workoutId') and w.user_id = e.actor_id and w.status = 'completed'
    left join public.workout_routes r on r.workout_id = w.id
    where e.actor_id = me.id or (p.visibility <> 'busy' and private.are_friends(e.actor_id, me.id))
  )
  select jsonb_strip_nulls(jsonb_build_object(
    'eventId', f.event_id,
    'actorId', f.actor_id,
    'displayName', f.display_name,
    'sport', f.sport,
    'date', f.date,
    'title', case when f.is_full then f.title end,
    'startTime', case when f.is_full then to_char(f.start_time, 'HH24:MI') end,
    'intensity', case when f.is_full then f.intensity end,
    -- Planned figures only for a session of the plan (not for an imported activity).
    'plannedMin', case when f.is_full and f.external_id is null and f.source not in ('garmin', 'healthkit') then f.duration_min end,
    'route', f.route,
    'completed', coalesce((
      select jsonb_object_agg(c.key, c.value)
      from jsonb_each(coalesce(f.completed, '{}'::jsonb)) c
      where jsonb_typeof(c.value) = 'number'
        and c.key = any (case when f.is_full then array[
          'durationMin', 'distanceM', 'avgHr', 'maxHr', 'rpe', 'feel', 'score', 'tss', 'kcal', 'avgPowerW',
          'normalizedPowerW', 'bestPower1MinW', 'bestPower5MinW', 'bestPower20MinW', 'bestPower60MinW',
          'intensityFactor', 'decouplingPct', 'hrDriftBpm'
        ] else array['durationMin', 'distanceM', 'score'] end)
    ), '{}'::jsonb)
  ))
  from found f;
$$;
