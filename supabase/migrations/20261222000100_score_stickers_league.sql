-- Road to Ironman — nota in the feed, sticker reactions and the weekly league.
--
-- 1. kudos carry a sticker (a fixed set; 'clap' is what a kudos was). react_to_event() sets,
--    changes or removes the caller's reaction. toggle_kudos() stays for builds already installed.
-- 2. The nota of a session (completed.score, 0–100, written by the athlete's own app from
--    domain/score.ts) is added to workout_completed feed items at read time, so it follows a
--    later RPE or a re-sync without touching the stored event. set_workout_score() stores it.
-- 3. list_feed() also returns my_sticker and the count per sticker.
-- 3b. get_feed_activity(): the numbers of a feed session, opened (full detail only for 'full').
-- 4. week_standings(): per athlete (the caller and friends who are not 'busy') and week, how many
--    planned sessions there were, how many were done, how many fell on a day with an injury or
--    illness logged, and the mean nota. Counts only: no titles, times or sports. The app turns
--    them into points, streaks and awards (domain/score.ts), relative to each one's own plan.

-- ---------------------------------------------------------------------------
-- 1. Stickers
-- ---------------------------------------------------------------------------
alter table public.kudos add column if not exists sticker text not null default 'clap';
alter table public.kudos drop constraint if exists kudos_sticker_check;
alter table public.kudos add constraint kudos_sticker_check
  check (sticker in ('clap', 'fire', 'strong', 'rocket', 'laugh', 'crown'));

-- Sets the caller's sticker on a visible event; null or the same sticker again removes it.
-- Returns the sticker left (null = none). Same visibility rule as list_feed / toggle_kudos.
create or replace function public.react_to_event(p_event_id uuid, p_sticker text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_uid();
  v_current text;
begin
  if p_sticker is not null and p_sticker not in ('clap', 'fire', 'strong', 'rocket', 'laugh', 'crown') then
    perform private.raise_error('validation', 'Reacción no válida');
  end if;
  if not exists (
    select 1
    from public.activity_events e
    join public.profiles p on p.id = e.actor_id
    where e.id = p_event_id
      and (e.actor_id = v_me or (p.visibility <> 'busy' and private.are_friends(e.actor_id, v_me)))
  ) then
    perform private.raise_error('not_found', 'Publicación no encontrada');
  end if;

  select k.sticker into v_current from public.kudos k where k.event_id = p_event_id and k.user_id = v_me;
  if p_sticker is null or v_current = p_sticker then
    delete from public.kudos k where k.event_id = p_event_id and k.user_id = v_me;
    return null;
  end if;
  -- The notification trigger fires on insert only: changing the sticker does not notify again.
  insert into public.kudos (event_id, user_id, sticker) values (p_event_id, v_me, p_sticker)
  on conflict (event_id, user_id) do update set sticker = excluded.sticker;
  return p_sticker;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Feed payload: + the session's nota, read live from the workout
-- ---------------------------------------------------------------------------
create or replace function private.feed_payload(
  p_viewer uuid, p_actor uuid, p_type text, p_payload jsonb, p_actor_visibility text
)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_type in ('joint_confirmed', 'joint_completed') then
      ((v.base - 'participants') - 'participantIds')
        || private.joint_feed_participants(p_viewer, private.try_uuid(v.base ->> 'jointSessionId'))
    when p_type = 'workout_completed' then
      v.base || coalesce((
        select jsonb_build_object('score', round(private.jsonb_number(w.completed -> 'score')))
        from public.workouts w
        where w.id = private.try_uuid(v.base ->> 'workoutId')
          and w.status = 'completed'
          and private.jsonb_number(w.completed -> 'score') between 0 and 100
      ), '{}'::jsonb)
    else v.base
  end
  from (
    select case
      when p_actor <> p_viewer and p_actor_visibility = 'summary' then (p_payload - 'title') - 'name'
      else coalesce(p_payload, '{}'::jsonb)
    end as base
  ) v;
$$;

-- Stores the nota of one of the caller's completed sessions. A merge in place: the app only holds
-- the fields of `completed` it knows, so rewriting the whole object would drop the watch's.
create or replace function public.set_workout_score(p_workout_id uuid, p_score int)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.workouts w
  set completed = jsonb_set(coalesce(w.completed, '{}'::jsonb), '{score}', to_jsonb(greatest(0, least(100, p_score))))
  where w.id = p_workout_id and w.user_id = private.require_uid() and w.status = 'completed' and p_score is not null;
$$;

-- ---------------------------------------------------------------------------
-- 3. list_feed: + my_sticker and reactions (a new return type needs drop + create)
-- ---------------------------------------------------------------------------
drop function if exists public.list_feed(int);
create function public.list_feed(p_limit int default 30)
returns table (
  id uuid, actor_id uuid, actor_username text, actor_display_name text, actor_avatar_url text,
  actor_sports text[], type text, payload jsonb, created_at timestamptz,
  kudos_count integer, has_kudoed boolean, my_sticker text, reactions jsonb
)
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select private.require_uid() as id)
  select
    e.id, e.actor_id, p.username, p.display_name, p.avatar_url, p.sports, e.type,
    private.feed_payload(me.id, e.actor_id, e.type, e.payload, p.visibility),
    e.created_at,
    (select count(*)::integer from public.kudos k where k.event_id = e.id),
    exists (select 1 from public.kudos k where k.event_id = e.id and k.user_id = me.id),
    (select k.sticker from public.kudos k where k.event_id = e.id and k.user_id = me.id),
    coalesce((
      select jsonb_object_agg(r.sticker, r.n)
      from (select k.sticker, count(*)::integer as n from public.kudos k where k.event_id = e.id group by k.sticker) r
    ), '{}'::jsonb)
  from me
  join public.activity_events e
    on e.actor_id = me.id or e.actor_id in (select private.friend_ids(me.id))
  join public.profiles p on p.id = e.actor_id
  where e.actor_id = me.id or p.visibility <> 'busy'
  order by e.created_at desc, e.id
  limit greatest(1, least(coalesce(p_limit, 30), 100));
$$;

-- A completed session of the feed, opened: the numbers of the session for the caller's own events
-- and for friends who share 'full'; a 'summary' friend only shows what the feed row already does.
-- Never the athlete's notes. Null when the event is not visible (same rule as list_feed).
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
      (e.actor_id = me.id or p.visibility = 'full') as is_full
    from me
    join public.activity_events e on e.id = p_event_id and e.type = 'workout_completed'
    join public.profiles p on p.id = e.actor_id
    join public.workouts w
      on w.id = private.try_uuid(e.payload ->> 'workoutId') and w.user_id = e.actor_id and w.status = 'completed'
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

-- ---------------------------------------------------------------------------
-- 4. Weekly league
-- ---------------------------------------------------------------------------

-- A Claude-logged activity is inserted already completed (domain/load.ts isClaudeLoggedActivity).
create or replace function private.logged_without_plan(p_created timestamptz, p_completed_at text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
begin
  return abs(extract(epoch from (p_completed_at::timestamptz - p_created))) <= 600;
exception when others then
  return false;
end;
$$;

-- p_weeks weeks ending with the week of p_week_start (newest first), at most 26.
create or replace function public.week_standings(p_week_start date, p_weeks int default 1)
returns table (
  user_id uuid, username text, display_name text, avatar_url text, sports text[],
  week_start date, planned integer, completed integer, excused integer, excused_days integer,
  avg_score numeric
)
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select private.require_uid() as id),
  people as (
    select p.id, p.username, p.display_name, p.avatar_url, p.sports
    from me
    join public.profiles p
      on p.id = me.id or (p.visibility <> 'busy' and p.id in (select private.friend_ids(me.id)))
  ),
  weeks as (
    select (date_trunc('week', p_week_start::timestamp)::date - 7 * g) as week_start
    from generate_series(0, greatest(1, least(coalesce(p_weeks, 1), 26)) - 1) g
  ),
  off_days as (
    select distinct l.user_id, d::date as day
    from public.life_events l
    cross join lateral generate_series(l.start_date::timestamp, l.end_date::timestamp, interval '1 day') d
    where l.kind in ('injury', 'illness') and l.user_id in (select id from people)
  ),
  -- Sessions of the plan: no rest days, nothing imported or logged without a planned session
  -- (domain/load.ts isUnplanned).
  sessions as (
    select w.user_id, wk.week_start, w.status,
      private.jsonb_number(w.completed -> 'score') as score,
      exists (select 1 from off_days o where o.user_id = w.user_id and o.day = w.date) as off_day
    from weeks wk
    join public.workouts w on w.date between wk.week_start and wk.week_start + 6
    where w.user_id in (select id from people)
      and w.sport <> 'rest'
      and not (w.status = 'completed' and (
        w.external_id is not null
        or w.source in ('garmin', 'healthkit')
        or (w.source = 'claude' and private.logged_without_plan(w.created_at, w.completed ->> 'completedAt'))
      ))
  )
  select pe.id, pe.username, pe.display_name, pe.avatar_url, pe.sports, wk.week_start,
    count(s.user_id)::integer,
    (count(*) filter (where s.status = 'completed'))::integer,
    (count(*) filter (where s.status <> 'completed' and s.off_day))::integer,
    (select count(*)::integer from off_days o
      where o.user_id = pe.id and o.day between wk.week_start and wk.week_start + 6),
    round(avg(s.score) filter (where s.status = 'completed' and s.score between 0 and 100), 1)
  from people pe
  cross join weeks wk
  left join sessions s on s.user_id = pe.id and s.week_start = wk.week_start
  group by pe.id, pe.username, pe.display_name, pe.avatar_url, pe.sports, wk.week_start
  order by wk.week_start desc, pe.display_name;
$$;

-- ---------------------------------------------------------------------------
-- 5. Privileges
-- ---------------------------------------------------------------------------
revoke all on function private.logged_without_plan(timestamptz, text) from public, anon, authenticated;
revoke all on function private.feed_payload(uuid, uuid, text, jsonb, text) from public, anon, authenticated;
revoke all on function public.list_feed(int) from public, anon;
revoke all on function public.react_to_event(uuid, text) from public, anon;
revoke all on function public.week_standings(date, int) from public, anon;
revoke all on function public.set_workout_score(uuid, int) from public, anon;
revoke all on function public.get_feed_activity(uuid) from public, anon;

grant execute on function
  private.logged_without_plan(timestamptz, text),
  private.feed_payload(uuid, uuid, text, jsonb, text),
  public.list_feed(int),
  public.react_to_event(uuid, text),
  public.week_standings(date, int),
  public.set_workout_score(uuid, int),
  public.get_feed_activity(uuid)
to service_role;

grant execute on function
  public.list_feed(int),
  public.react_to_event(uuid, text),
  public.week_standings(date, int),
  public.set_workout_score(uuid, int),
  public.get_feed_activity(uuid)
to authenticated;
