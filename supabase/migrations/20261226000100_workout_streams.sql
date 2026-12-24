-- A completed session along its time (docs/ARCHITECTURE.md §37).
--
-- 1. workout_streams: series, zones, splits, laps and best efforts of a session (domain/activityStreams.ts),
--    written by the Garmin and COROS syncs from the activity file. `heart` holds everything that comes
--    from the heart rate, apart from the rest, so that leaving it out is leaving out one column. `bests`
--    is apart too: ranking them must not read every series.
-- 2. profiles.share_heart_rate: whether friends with visibility 'full' also see the heart rate.
--    profiles.coros_files: the athlete agreed to bring the file of each COROS session.
-- 3. get_feed_activity(): adds `streams` and `heart`. The heart rate (also its mean, maximum, drift and
--    decoupling) only with share_heart_rate. A friend never gets where the zones start: it would tell
--    the athlete's thresholds.
-- 4. get_workout_streams(): the same for the athlete's own session.
-- 5. save_workout_heart(): the heart rate the iPhone reads from Apple Salud.

create table if not exists public.workout_streams (
  workout_id uuid primary key references public.workouts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  source text not null check (source in ('garmin', 'coros', 'healthkit')),
  streams jsonb not null check (jsonb_typeof(streams) = 'object' and octet_length(streams::text) <= 131072),
  bests jsonb not null default '[]' check (jsonb_typeof(bests) = 'array' and jsonb_array_length(bests) <= 20),
  heart jsonb check (heart is null or (jsonb_typeof(heart) = 'object' and octet_length(heart::text) <= 32768)),
  updated_at timestamptz not null default now()
);
create index if not exists workout_streams_user_idx on public.workout_streams (user_id);

-- Nobody reads the table directly: the athlete and their friends go through the functions below.
alter table public.workout_streams enable row level security;
revoke all on public.workout_streams from public, anon, authenticated;
grant all on public.workout_streams to service_role;

alter table public.profiles add column if not exists share_heart_rate boolean not null default true;
alter table public.profiles add column if not exists coros_files boolean not null default false;
grant update (share_heart_rate, coros_files) on public.profiles to authenticated;

-- What a session has along its time: {streams, heart}; null when it has no series, or when it is no
-- longer the activity they came from (undone and marked by hand). The callers check who is asking.
create or replace function private.workout_series(p_workout_id uuid, p_own boolean, p_heart boolean)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with target as (
    select s.*, w.sport, w.date
    from public.workout_streams s
    join public.workouts w on w.id = s.workout_id
    where s.workout_id = p_workout_id and w.status = 'completed' and w.completed ->> 'externalId' is not null
  ),
  -- The same distances in the athlete's other sessions of that sport up to that day.
  others as (
    select private.jsonb_number(b.value -> 'distanceM') as distance, private.jsonb_number(b.value -> 'seconds') as seconds
    from target t
    join public.workout_streams s on s.user_id = t.user_id and s.workout_id <> t.workout_id
    join public.workouts w on w.id = s.workout_id and w.sport = t.sport and w.date <= t.date and w.status = 'completed'
    cross join lateral jsonb_array_elements(s.bests) b
  ),
  ranked as (
    select jsonb_agg(
      b.value || jsonb_build_object(
        'rank', 1 + (select count(*) from others o where o.distance = b.distance and o.seconds < b.seconds),
        'of', 1 + (select count(*) from others o where o.distance = b.distance)
      ) order by b.distance
    ) as bests
    from (
      select e.value, private.jsonb_number(e.value -> 'distanceM') as distance, private.jsonb_number(e.value -> 'seconds') as seconds
      from target t
      cross join lateral jsonb_array_elements(t.bests) e
    ) b
  )
  select jsonb_build_object(
    'streams',
    (case when p_own then t.streams else t.streams #- '{speedZones,bounds}' #- '{powerZones,bounds}' end)
      || jsonb_build_object('bests', coalesce(r.bests, '[]'::jsonb)),
    'heart',
    case when p_heart then case when p_own then t.heart else t.heart #- '{zones,bounds}' end end
  )
  from target t, ranked r;
$$;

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
      (e.actor_id = me.id or (p.visibility = 'full' and p.share_heart_rate)) as with_heart,
      e.actor_id = me.id as is_mine,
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
          'durationMin', 'distanceM', 'rpe', 'feel', 'score', 'tss', 'kcal', 'avgPowerW',
          'normalizedPowerW', 'bestPower1MinW', 'bestPower5MinW', 'bestPower20MinW', 'bestPower60MinW',
          'intensityFactor'
        ] || case when f.with_heart then array['avgHr', 'maxHr', 'decouplingPct', 'hrDriftBpm'] else '{}'::text[] end
        else array['durationMin', 'distanceM', 'score'] end)
    ), '{}'::jsonb)
  ) || case when f.is_full then coalesce(private.workout_series(f.id, f.is_mine, f.with_heart), '{}'::jsonb) else '{}'::jsonb end)
  from found f;
$$;

create or replace function public.get_workout_streams(p_workout_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_strip_nulls(private.workout_series(w.id, true, true))
  from public.workouts w
  where w.id = p_workout_id and w.user_id = private.require_uid();
$$;

-- True for a JSON array of exactly p_length numbers between 0 and 100000.
create or replace function private.is_number_list(v jsonb, p_length int)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case when jsonb_typeof(v) = 'array' then
    jsonb_array_length(v) = p_length
    and not exists (select 1 from jsonb_array_elements(v) e where coalesce(private.jsonb_number(e.value), -1) not between 0 and 100000)
  else false end;
$$;

-- The heart rate of one of the caller's sessions, read on the iPhone from Apple Salud:
-- p_heart = {bpm: [ppm | null, …], avg, min, max, zones?: {seconds: [5], bounds: [4]}}, one value every
-- p_step_s seconds. Only those fields are kept, and what a watch file already brought is never replaced.
create or replace function public.save_workout_heart(p_workout_id uuid, p_step_s int, p_heart jsonb)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_uid();
  v_points int;
  v_heart jsonb;
begin
  if not exists (
    select 1 from public.workouts w
    where w.id = p_workout_id and w.user_id = v_me and w.status = 'completed' and w.completed ->> 'source' = 'healthkit'
  ) then
    perform private.raise_error('not_found', 'Entreno no encontrado');
  end if;

  if p_step_s is null or p_step_s not between 1 and 600
    or p_heart is null or jsonb_typeof(p_heart -> 'bpm') is distinct from 'array'
    or jsonb_array_length(p_heart -> 'bpm') not between 2 and 400
    or exists (
      select 1 from jsonb_array_elements(p_heart -> 'bpm') e
      where jsonb_typeof(e.value) <> 'null' and coalesce(private.jsonb_number(e.value), 0) not between 20 and 250
    )
    or exists (
      select 1 from unnest(array['avg', 'min', 'max']) k
      where coalesce(private.jsonb_number(p_heart -> k), 0) not between 20 and 250
    )
  then
    perform private.raise_error('validation', 'Pulso no válido');
  end if;

  v_points := jsonb_array_length(p_heart -> 'bpm');
  v_heart := jsonb_build_object(
    'bpm', p_heart -> 'bpm', 'avg', p_heart -> 'avg', 'min', p_heart -> 'min', 'max', p_heart -> 'max',
    'splits', '[]'::jsonb, 'laps', '[]'::jsonb
  );
  if private.is_number_list(p_heart #> '{zones,seconds}', 5) and private.is_number_list(p_heart #> '{zones,bounds}', 4) then
    v_heart := v_heart || jsonb_build_object('zones', jsonb_build_object('seconds', p_heart #> '{zones,seconds}', 'bounds', p_heart #> '{zones,bounds}'));
  end if;

  insert into public.workout_streams as s (workout_id, user_id, source, streams, heart)
  values (
    p_workout_id, v_me, 'healthkit',
    jsonb_build_object(
      'stepS', p_step_s, 'totals', jsonb_build_object('elapsedS', p_step_s * v_points),
      'splits', '[]'::jsonb, 'laps', '[]'::jsonb, 'powerCurve', '[]'::jsonb
    ),
    v_heart
  )
  on conflict (workout_id) do update
    set streams = excluded.streams, heart = excluded.heart, updated_at = now()
    where s.source = 'healthkit';
  return found;
end;
$$;

revoke all on function private.workout_series(uuid, boolean, boolean) from public, anon, authenticated;
revoke all on function private.is_number_list(jsonb, int) from public, anon, authenticated;
revoke all on function public.get_feed_activity(uuid) from public, anon;
revoke all on function public.get_workout_streams(uuid) from public, anon;
revoke all on function public.save_workout_heart(uuid, int, jsonb) from public, anon;
grant execute on function
  public.get_feed_activity(uuid),
  public.get_workout_streams(uuid),
  public.save_workout_heart(uuid, int, jsonb)
to authenticated, service_role;
