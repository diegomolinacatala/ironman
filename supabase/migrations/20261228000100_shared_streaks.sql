-- RoadTo — «racha con un amigo»: a weekly streak two friends keep together.
--
-- 1. shared_streaks: one row per pair, only through the RPCs below. It starts when the other accepts.
-- 2. A week counts when both fulfil their own plan (domain/score.ts weekTarget: 80 % or, from three
--    sessions on, all but one). If either has an injury or illness logged and did not get there, the
--    week is frozen for both; so is a week without a plan, up to two in a row. Any other week ends it.
-- 3. The friend sees the week as done, open or paused: never the sessions, nor why it is paused
--    (docs/PRIVACY.md). Both accept that before starting.
-- 4. notifications.type + 'streak_invite', 'streak_accepted', 'streak_paused', data: {url, friendId}.
--    ANY later migration that redefines notifications_type_check must keep them.

alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type in (
  'friend_request', 'friend_accepted', 'joint_invite', 'joint_response',
  'joint_cancelled', 'plan_updated', 'friend_completed', 'kudos',
  'joint_updated', 'joint_comment', 'joint_open', 'morning_briefing', 'race_open',
  'gym_invite', 'streak_invite', 'streak_accepted', 'streak_paused'
));

create table if not exists public.shared_streaks (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles (id) on delete cascade,
  addressee_id uuid not null references public.profiles (id) on delete cascade,
  -- Monday of the first week that counts; null until it is accepted.
  started_on date,
  -- Last week whose pause was told, so that editing the injury does not tell it again.
  paused_week date,
  created_at timestamptz not null default now(),
  check (requester_id <> addressee_id)
);
create unique index if not exists shared_streaks_pair_uidx
  on public.shared_streaks (least(requester_id, addressee_id), greatest(requester_id, addressee_id));
create index if not exists shared_streaks_addressee_idx on public.shared_streaks (addressee_id);
create index if not exists shared_streaks_requester_idx on public.shared_streaks (requester_id);

alter table public.shared_streaks enable row level security;
revoke all on public.shared_streaks from public, anon, authenticated;
grant all on public.shared_streaks to service_role;

-- ---------------------------------------------------------------------------
-- Weeks
-- ---------------------------------------------------------------------------
-- Monday of the athlete's current week, in their own time zone.
create or replace function private.current_week(p_user uuid)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select date_trunc('week', now() at time zone coalesce((select p.timezone from public.profiles p where p.id = p_user), 'Europe/Madrid'))::date;
$$;

-- 'done' | 'paused' (injury or illness) | 'empty' (no plan) | 'open' (not there yet, or missed).
-- Same sessions as week_standings.
create or replace function private.week_state(p_user uuid, p_week date)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  with plan as (
    select count(*) as due, count(*) filter (where w.status = 'completed') as done
    from public.workouts w
    where w.user_id = p_user and w.date between p_week and p_week + 6 and w.sport <> 'rest'
      and not (w.status = 'completed' and (
        w.external_id is not null
        or w.source in ('garmin', 'healthkit')
        or (w.source = 'claude' and private.logged_without_plan(w.created_at, w.completed ->> 'completedAt'))
      ))
  )
  select case
    when due > 0 and done >= case when due >= 3 then least(ceil(due * 0.8), due - 1) else due end then 'done'
    when exists (
      select 1 from public.life_events l
      where l.user_id = p_user and l.kind in ('injury', 'illness') and l.start_date <= p_week + 6 and l.end_date >= p_week
    ) then 'paused'
    when due = 0 then 'empty'
    else 'open'
  end
  from plan;
$$;

-- Weeks in a row, the current one included as soon as both have done it.
-- shortcut: walks every week since the start on each read, store the closed count if pairs last for years.
create or replace function private.shared_weeks(p_a uuid, p_b uuid, p_start date, p_now date)
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_week date := p_start;
  v_weeks integer := 0;
  v_empty integer := 0;
  a text;
  b text;
begin
  while v_week <= p_now loop
    a := private.week_state(p_a, v_week);
    b := private.week_state(p_b, v_week);
    if a = 'done' and b = 'done' then
      v_weeks := v_weeks + 1;
      v_empty := 0;
    elsif v_week = p_now or a = 'paused' or b = 'paused' then
      null;
    elsif a <> 'open' and b <> 'open' then
      v_empty := v_empty + 1;
      if v_empty >= 3 then v_weeks := 0; end if;
    else
      v_weeks := 0;
      v_empty := 0;
    end if;
    v_week := v_week + 7;
  end loop;
  return v_weeks;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------------
create or replace function public.list_shared_streaks()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select private.require_uid() as id),
  mine as (
    select s.*, me.id as me, case when s.requester_id = me.id then s.addressee_id else s.requester_id end as friend, private.current_week(me.id) as week
    from me join public.shared_streaks s on me.id in (s.requester_id, s.addressee_id)
  ),
  state as (
    select m.*,
      case when m.started_on is not null then replace(private.week_state(m.me, m.week), 'empty', 'open') else 'open' end as my_week,
      case when m.started_on is not null then replace(private.week_state(m.friend, m.week), 'empty', 'open') else 'open' end as their_week
    from mine m
    where private.are_friends(m.me, m.friend)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', s.id,
    'friendId', s.friend,
    'friendName', private.display_name_of(s.friend),
    'status', case when s.started_on is not null then 'active' when s.requester_id = s.me then 'asked' else 'invited' end,
    'weeks', case when s.started_on is null then 0 else private.shared_weeks(s.me, s.friend, s.started_on, s.week) end,
    'mine', s.my_week,
    'theirs', s.their_week
  ) order by s.created_at), '[]'::jsonb)
  from state s;
$$;

-- Asks a friend; if they had already asked, it starts.
create or replace function public.propose_shared_streak(p_friend uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_uid();
  v_row public.shared_streaks%rowtype;
begin
  if not private.are_friends(v_me, p_friend) then
    perform private.raise_error('forbidden', 'Solo puedes tener una racha con tus amigos');
  end if;
  insert into public.shared_streaks (requester_id, addressee_id) values (v_me, p_friend) on conflict do nothing returning * into v_row;
  if v_row.id is null then
    select * into v_row from public.shared_streaks s
    where least(s.requester_id, s.addressee_id) = least(v_me, p_friend) and greatest(s.requester_id, s.addressee_id) = greatest(v_me, p_friend);
    if v_row.started_on is null and v_row.addressee_id = v_me then
      perform public.respond_shared_streak(v_row.id, true);
    end if;
    return;
  end if;
  -- Asking, cancelling and asking again sends one push a day.
  if not exists (
    select 1 from public.notifications n
    where n.user_id = p_friend and n.type = 'streak_invite' and n.data ->> 'friendId' = v_me::text and n.created_at > now() - interval '1 day'
  ) then
    perform private.notify(
      p_friend, 'streak_invite', format('%s quiere una racha contigo', private.display_name_of(v_me)),
      'Una semana más cada vez que los dos cumplís vuestro plan.',
      jsonb_build_object('url', '/friends/' || v_me, 'friendId', v_me)
    );
  end if;
end;
$$;

create or replace function public.respond_shared_streak(p_id uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_uid();
  v_row public.shared_streaks%rowtype;
begin
  select * into v_row from public.shared_streaks s where s.id = p_id and s.addressee_id = v_me and s.started_on is null for update;
  if v_row.id is null or not private.are_friends(v_me, v_row.requester_id) then
    perform private.raise_error('not_found', 'Esta invitación ya no existe');
  end if;
  if p_accept is not true then
    delete from public.shared_streaks s where s.id = p_id;
    return;
  end if;
  update public.shared_streaks s set started_on = private.current_week(v_me) where s.id = p_id;
  perform private.notify(
    v_row.requester_id, 'streak_accepted', format('Ya tienes una racha con %s', private.display_name_of(v_me)),
    'Esta semana ya cuenta si los dos cumplís.', jsonb_build_object('url', '/friends/' || v_me, 'friendId', v_me)
  );
end;
$$;

-- Leaves it, or takes the invitation back. The other is not told: they see that it is gone.
create or replace function public.end_shared_streak(p_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.shared_streaks s where s.id = p_id and private.require_uid() in (s.requester_id, s.addressee_id);
$$;

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------
-- An injury or illness that leaves this week paused is told to the other, without saying why.
create or replace function private.on_life_event_pause_streaks()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_week date;
begin
  if new.kind not in ('injury', 'illness') then return null; end if;
  v_week := private.current_week(new.user_id);
  if new.start_date > v_week + 6 or new.end_date < v_week or private.week_state(new.user_id, v_week) <> 'paused' then return null; end if;
  with told as (
    update public.shared_streaks s set paused_week = v_week
    where new.user_id in (s.requester_id, s.addressee_id) and s.started_on is not null and s.paused_week is distinct from v_week
    returning case when s.requester_id = new.user_id then s.addressee_id else s.requester_id end as friend
  )
  insert into public.notifications (user_id, type, title, body, data)
  select t.friend, 'streak_paused', left(format('Tu racha con %s está en pausa', private.display_name_of(new.user_id)), 120),
    'Esta semana no cuenta y no se pierde.', jsonb_build_object('url', '/friends/' || new.user_id, 'friendId', new.user_id)
  from told t;
  return null;
end;
$$;

drop trigger if exists life_events_pause_streaks on public.life_events;
create trigger life_events_pause_streaks
  after insert or update of kind, start_date, end_date on public.life_events
  for each row execute function private.on_life_event_pause_streaks();

-- No friendship (removed or blocked), no streak.
create or replace function private.on_friendship_end_streak()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.status = 'accepted' then return null; end if;
  delete from public.shared_streaks s
  where least(s.requester_id, s.addressee_id) = least(old.requester_id, old.addressee_id)
    and greatest(s.requester_id, s.addressee_id) = greatest(old.requester_id, old.addressee_id);
  return null;
end;
$$;

drop trigger if exists friendships_end_streak on public.friendships;
create trigger friendships_end_streak
  after update or delete on public.friendships
  for each row execute function private.on_friendship_end_streak();

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------
revoke all on function
  private.current_week(uuid),
  private.week_state(uuid, date),
  private.shared_weeks(uuid, uuid, date, date),
  private.on_life_event_pause_streaks(),
  private.on_friendship_end_streak(),
  public.list_shared_streaks(),
  public.propose_shared_streak(uuid),
  public.respond_shared_streak(uuid, boolean),
  public.end_shared_streak(uuid)
from public, anon, authenticated;

grant execute on function
  public.list_shared_streaks(),
  public.propose_shared_streak(uuid),
  public.respond_shared_streak(uuid, boolean),
  public.end_shared_streak(uuid)
to authenticated, service_role;
