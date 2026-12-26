-- RoadTo — the weekly league no longer tells friends who was injured or ill.
--
-- `week_standings` sent every friend's `excused` and `excused_days` to the phone, against
-- docs/PRIVACY.md («nunca ven tus lesiones»). Now a friend's sessions missed on those days are
-- simply not in `planned`, and both counts are 0. The points stay the same (they use
-- planned - excused) and so does the return type, so installed apps keep working. The caller's
-- own rows do not change.
-- Known limit: a friend's streak is not frozen by an injured week, so it can read shorter than
-- on the friend's own phone.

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
    case when pe.id = me.id then (select count(*)::integer from off_days o
      where o.user_id = pe.id and o.day between wk.week_start and wk.week_start + 6) else 0 end,
    round(avg(s.score) filter (where s.status = 'completed' and s.score between 0 and 100), 1)
  from me
  cross join people pe
  cross join weeks wk
  left join sessions s on s.user_id = pe.id and s.week_start = wk.week_start
    -- A friend's sessions missed on an injured or ill day are left out, not reported as excused.
    and (pe.id = me.id or s.status = 'completed' or not s.off_day)
  group by me.id, pe.id, pe.username, pe.display_name, pe.avatar_url, pe.sports, wk.week_start
  order by wk.week_start desc, pe.display_name;
$$;
