-- How many athletes are still doing something by hand 1, 2, 4 and 8 weeks after signing up.
-- Read only: paste it in Supabase › SQL Editor. One row per week, totals only: no names or ids.
--
-- «By hand» = a session marked as done in the app, a reaction, a comment or a quedada proposed.
-- Sessions the watch sends do not count (they arrive with the app closed). Check-ins, injuries and
-- meals are left out on purpose: health data is not for measuring us.
-- It is a lower bound: whoever only opens the app and reads leaves no trace.
-- With fewer than about 30 athletes the percentage says nothing: talk to each one instead.
with actions as (
  select w.user_id, (w.completed ->> 'completedAt')::timestamptz as at
  from public.workouts w
  where w.status = 'completed' and w.completed ->> 'source' = 'manual' and w.completed ->> 'completedAt' ~ '^\d{4}-\d\d-\d\dT'
  union all select k.user_id, k.created_at from public.kudos k
  union all select c.user_id, c.created_at from public.activity_comments c
  union all select c.user_id, c.created_at from public.joint_session_comments c
  union all select j.organizer_id, j.created_at from public.joint_sessions j
)
select
  weeks.n as week,
  -- Only who has had the whole week to come back.
  count(p.id)::int as athletes,
  (count(p.id) filter (where came.back))::int as active,
  round(100.0 * count(p.id) filter (where came.back) / nullif(count(p.id), 0))::int as percent
from (values (1), (2), (4), (8)) as weeks (n)
left join public.profiles p on p.onboarded_at <= now() - weeks.n * interval '7 days'
left join lateral (
  select exists (
    select 1 from actions a
    where a.user_id = p.id
      and a.at >= p.onboarded_at + (weeks.n - 1) * interval '7 days'
      and a.at < p.onboarded_at + weeks.n * interval '7 days'
  ) as back
) came on true
group by weeks.n
order by weeks.n;
