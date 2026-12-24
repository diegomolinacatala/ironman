-- A completed session along its time (docs/ARCHITECTURE.md §37).
--
-- 1. workout_streams: series, zones, splits, laps and best efforts of a session (domain/activityStreams.ts),
--    written by the Garmin and COROS syncs from the activity file. `heart` holds everything that comes
--    from the heart rate, apart from the rest, so that leaving it out is leaving out one column. `bests`
--    is apart too: ranking them must not read every series. workout_routes.waypoints: positions along the
--    track, to recognise the same route on another day.
-- 2. profiles.share_heart_rate: whether friends with visibility 'full' also see the heart rate. Null = not
--    asked yet, also for the accounts that already exist, and then nobody sees it: only a yes shares it.
--    share_heart_rate_at: when that answer was given, by the server's clock.
--    profiles.coros_files: the athlete agreed to bring the file of each COROS session.
-- 3. get_feed_activity(): adds `streams` and `heart`. The heart rate (also its mean, maximum, drift and
--    decoupling) only with share_heart_rate. A friend never gets where the zones start: it would tell
--    the athlete's thresholds.
-- 4. get_workout_streams(): the same for the athlete's own session, plus the other times on that route.
-- 5. save_workout_heart(): the heart rate the iPhone reads from Apple Salud.

create table if not exists public.workout_streams (
  workout_id uuid primary key references public.workouts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  source text not null check (source in ('garmin', 'coros', 'healthkit')),
  -- The activity they come from: a session linked to another one later does not show them.
  external_id text not null,
  streams jsonb not null check (jsonb_typeof(streams) = 'object' and octet_length(streams::text) <= 131072),
  -- [{distanceM, seconds, from, to}, …, {seconds, watts, from, to}, …, {ascentM}, {climbM}]
  bests jsonb not null default '[]' check (jsonb_typeof(bests) = 'array' and jsonb_array_length(bests) <= 40),
  heart jsonb check (heart is null or (jsonb_typeof(heart) = 'object' and octet_length(heart::text) <= 32768)),
  updated_at timestamptz not null default now()
);
create index if not exists workout_streams_user_idx on public.workout_streams (user_id);

-- Nobody reads the table directly: the athlete and their friends go through the functions below.
alter table public.workout_streams enable row level security;
revoke all on public.workout_streams from public, anon, authenticated;
grant all on public.workout_streams to service_role;

alter table public.workout_routes add column if not exists waypoints jsonb
  check (waypoints is null or (jsonb_typeof(waypoints) = 'array' and jsonb_array_length(waypoints) = 9));

alter table public.profiles add column if not exists share_heart_rate boolean;
alter table public.profiles add column if not exists coros_files boolean not null default false;
alter table public.profiles add column if not exists share_heart_rate_at timestamptz;
grant update (share_heart_rate, coros_files) on public.profiles to authenticated;

create or replace function private.stamp_heart_rate_answer()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.share_heart_rate is distinct from old.share_heart_rate then
    new.share_heart_rate_at := case when new.share_heart_rate is null then null else now() end;
  end if;
  return new;
end;
$$;
revoke all on function private.stamp_heart_rate_answer() from public, anon, authenticated;
grant execute on function private.stamp_heart_rate_answer() to service_role;

drop trigger if exists profiles_heart_rate_answer on public.profiles;
create trigger profiles_heart_rate_answer
  before update of share_heart_rate on public.profiles
  for each row execute function private.stamp_heart_rate_answer();

-- What a session has along its time: {streams, heart}; null when it has no series, or when it is no
-- longer the activity they came from (undone and marked by hand). Its best efforts carry their position
-- among the athlete's sessions of that sport up to that day. The callers check who is asking.
create or replace function private.workout_series(p_workout_id uuid, p_own boolean, p_heart boolean)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with target as (
    select s.*, w.sport, w.date, private.jsonb_number(w.completed -> 'distanceM') as metres
    from public.workout_streams s
    join public.workouts w on w.id = s.workout_id
    where s.workout_id = p_workout_id and w.status = 'completed' and w.completed ->> 'externalId' = s.external_id
  ),
  mine as (
    select b.value, private.jsonb_number(b.value -> 'distanceM') as metres,
      private.jsonb_number(b.value -> 'seconds') as seconds, private.jsonb_number(b.value -> 'watts') as watts,
      private.jsonb_number(b.value -> 'ascentM') as ascent, private.jsonb_number(b.value -> 'climbM') as climb
    from target t
    cross join lateral jsonb_array_elements(t.bests) b
  ),
  others as (
    select w.date, private.jsonb_number(b.value -> 'distanceM') as metres,
      private.jsonb_number(b.value -> 'seconds') as seconds, private.jsonb_number(b.value -> 'watts') as watts,
      private.jsonb_number(b.value -> 'ascentM') as ascent, private.jsonb_number(b.value -> 'climbM') as climb
    from target t
    join public.workout_streams s on s.user_id = t.user_id and s.workout_id <> t.workout_id
    join public.workouts w on w.id = s.workout_id and w.sport = t.sport and w.date <= t.date and w.status = 'completed'
      and w.completed ->> 'externalId' = s.external_id
    cross join lateral jsonb_array_elements(s.bests) b
  ),
  longest as (
    select jsonb_build_object('rank', 1 + count(*) filter (where d.metres > t.metres), 'of', count(*)) as place
    from target t
    join lateral (
      select private.jsonb_number(w.completed -> 'distanceM') as metres
      from public.workouts w
      where w.user_id = t.user_id and w.sport = t.sport and w.status = 'completed' and w.date <= t.date
    ) d on d.metres > 0
    where t.metres > 0
  )
  select jsonb_build_object(
    'streams',
    (case when p_own then t.streams else t.streams #- '{speedZones,bounds}' #- '{powerZones,bounds}' end) || jsonb_build_object(
      -- Fastest time over each distance.
      'bests', coalesce((
        select jsonb_agg(m.value || jsonb_build_object(
          'rank', 1 + (select count(*) from others o where o.metres = m.metres and o.seconds < m.seconds),
          'of', 1 + (select count(*) from others o where o.metres = m.metres)
        ) order by m.metres)
        from mine m where m.metres is not null
      ), '[]'::jsonb),
      -- Best power over each duration, also against the six weeks before.
      'powerCurve', coalesce((
        select jsonb_agg(m.value || jsonb_build_object(
          'rank', 1 + (select count(*) from others o where o.watts > m.watts and o.seconds = m.seconds),
          'of', 1 + (select count(*) from others o where o.metres is null and o.seconds = m.seconds),
          'recentW', (select max(o.watts) from others o where o.metres is null and o.seconds = m.seconds and o.date >= t.date - 42)
        ) order by m.seconds)
        from mine m where m.watts is not null
      ), '[]'::jsonb),
      'longest', (select l.place from longest l where (l.place ->> 'of')::int > 0),
      -- The most climbing and the biggest climb, among the sessions that have one.
      'mostAscent', (
        select jsonb_build_object('rank', 1 + (select count(*) from others o where o.ascent > m.ascent), 'of', 1 + (select count(*) from others o where o.ascent is not null))
        from mine m where m.ascent is not null limit 1
      ),
      'topClimb', (
        select jsonb_build_object('rank', 1 + (select count(*) from others o where o.climb > m.climb), 'of', 1 + (select count(*) from others o where o.climb is not null))
        from mine m where m.climb is not null limit 1
      )
    ),
    'heart',
    case when p_heart then case when p_own then t.heart else t.heart #- '{zones,bounds}' end end
  )
  from target t;
$$;

-- The athlete's sessions over the route of this one, newest first, itself included: same sport, about the
-- same length and every waypoint close (150 m, or 2 % of the way on a long one). Only for the athlete.
create or replace function private.same_route(p_workout_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with target as (
    select w.user_id, w.sport, r.waypoints, private.jsonb_number(w.completed -> 'distanceM') as metres
    from public.workout_routes r
    join public.workouts w on w.id = r.workout_id
    where r.workout_id = p_workout_id and r.waypoints is not null
  )
  select coalesce(jsonb_agg(jsonb_build_object('workoutId', m.id, 'date', m.date, 'seconds', m.seconds, 'distanceM', m.metres)
    order by m.date desc, m.start_time desc nulls last), '[]'::jsonb)
  from (
    select w.id, w.date, w.start_time, private.jsonb_number(w.completed -> 'distanceM') as metres,
      coalesce(
        private.jsonb_number(s.streams #> '{totals,movingS}'),
        private.jsonb_number(w.completed -> 'durationMin') * 60
      ) as seconds
    from target t
    join public.workouts w on w.user_id = t.user_id and w.sport = t.sport and w.status = 'completed'
      and private.jsonb_number(w.completed -> 'distanceM') between t.metres * 0.95 and t.metres * 1.05
    join public.workout_routes r on r.workout_id = w.id and r.waypoints is not null
    left join public.workout_streams s on s.workout_id = w.id
    where not exists (
      select 1 from generate_series(0, 8) i
      where power((r.waypoints -> i ->> 0)::float8 - (t.waypoints -> i ->> 0)::float8, 2)
        + power(((r.waypoints -> i ->> 1)::float8 - (t.waypoints -> i ->> 1)::float8) * cos(radians((t.waypoints -> i ->> 0)::float8)), 2)
        > power(greatest(150, t.metres::float8 * 0.02) / 111320, 2)
    )
    order by w.id = p_workout_id desc, w.date desc, w.start_time desc nulls last
    limit 20
  ) m;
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
      (e.actor_id = me.id or (p.visibility = 'full' and p.share_heart_rate is true)) as with_heart,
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
  select jsonb_strip_nulls(private.workout_series(w.id, true, true) || jsonb_build_object('sameRoute', private.same_route(w.id)))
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
  v_external text;
  v_heart jsonb;
begin
  select w.completed ->> 'externalId' into v_external
  from public.workouts w
  where w.id = p_workout_id and w.user_id = v_me and w.status = 'completed' and w.completed ->> 'source' = 'healthkit';
  if v_external is null then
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

  insert into public.workout_streams as s (workout_id, user_id, source, external_id, streams, heart)
  values (
    p_workout_id, v_me, 'healthkit', v_external,
    jsonb_build_object(
      'stepS', p_step_s, 'totals', jsonb_build_object('elapsedS', p_step_s * v_points),
      'splits', '[]'::jsonb, 'laps', '[]'::jsonb, 'powerCurve', '[]'::jsonb
    ),
    v_heart
  )
  on conflict (workout_id) do update
    set source = excluded.source, external_id = excluded.external_id, streams = excluded.streams, heart = excluded.heart, bests = '[]', updated_at = now()
    where s.source = 'healthkit' or s.external_id <> excluded.external_id;
  if not found then
    return false;
  end if;
  -- As the server does with the files of a watch: the iPhone reads each session once.
  update public.workouts set completed = completed || jsonb_build_object('streamsAt', now()) where id = p_workout_id;
  return true;
end;
$$;

revoke all on function private.workout_series(uuid, boolean, boolean) from public, anon, authenticated;
revoke all on function private.same_route(uuid) from public, anon, authenticated;
revoke all on function private.is_number_list(jsonb, int) from public, anon, authenticated;
revoke all on function public.get_feed_activity(uuid) from public, anon;
revoke all on function public.get_workout_streams(uuid) from public, anon;
revoke all on function public.save_workout_heart(uuid, int, jsonb) from public, anon;
grant execute on function
  public.get_feed_activity(uuid),
  public.get_workout_streams(uuid),
  public.save_workout_heart(uuid, int, jsonb)
to authenticated, service_role;
