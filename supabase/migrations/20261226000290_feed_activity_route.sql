-- RoadTo: the map of a quedada in the activity screen follows the rule of the feed (docs/ARCHITECTURE.md §38):
-- a friend sees it only if everyone who was in it shares everything. After 20261226000200, which creates
-- private.joint_shares_route(). The rest of the function is the one of 20261226000100.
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
      (e.actor_id = me.id or (p.visibility = 'full' and p.share_heart_rate is true)) as with_heart,
      e.actor_id = me.id as is_mine,
      case when e.actor_id = me.id then r.polyline when p.visibility = 'full' and private.joint_shares_route(e.payload) then r.shared_polyline end as route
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
          'durationMin', 'distanceM', 'rpe', 'feel', 'score', 'tss', 'kcal', 'avgPowerW',
          'normalizedPowerW', 'bestPower1MinW', 'bestPower5MinW', 'bestPower20MinW', 'bestPower60MinW',
          'intensityFactor'
        ] || case when f.with_heart then array['avgHr', 'maxHr', 'decouplingPct', 'hrDriftBpm'] else '{}'::text[] end
        else array['durationMin', 'distanceM', 'score'] end)
    ), '{}'::jsonb)
  ) || case when f.is_full then coalesce(private.workout_series(f.id, f.is_mine, f.with_heart), '{}'::jsonb) else '{}'::jsonb end)
  from found f;
$$;

-- The tracks trimmed before 20261226000100 (the ones without waypoints) were cut in a circle around the door: with
-- several in the feed, its centre is the home. Friends do not get those; the next sync writes them again, well cut.
-- A trigger and not only an update: the garmin function already deployed keeps writing them until the new one is out.
create or replace function private.drop_old_shared_route()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.waypoints is null then new.shared_polyline := null; end if;
  return new;
end;
$$;

revoke all on function private.drop_old_shared_route() from public, anon, authenticated;

drop trigger if exists workout_routes_old_shared on public.workout_routes;
create trigger workout_routes_old_shared before insert or update on public.workout_routes
  for each row execute function private.drop_old_shared_route();

update public.workout_routes set shared_polyline = null where waypoints is null and shared_polyline is not null;
