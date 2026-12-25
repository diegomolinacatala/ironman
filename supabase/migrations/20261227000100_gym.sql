-- «Fuerza y movilidad» (docs/GYM.md §3).
--
-- 1. gym_settings: one row per athlete, own rows only.
-- 2. exercise_logs: what was done of one exercise in one session. `session_id` is made by the phone, so sending
--    the same session twice (offline retry) replaces the logs instead of repeating them.
-- 3. gym_live + gym_live_members: a table done with 1-3 accepted friends. Read by members only, written by RPC only.
--    The card (what the others need to share a table) is seen only by who has joined, and goes when its owner
--    leaves. It is rebuilt from known fields: nothing about an injury fits in it, only «these exercises are out».
--    A lobby or a session older than 12 h counts as over; rows go after 30 days.
-- 4. notifications.type + 'gym_invite', data: {url, gymLiveId, fromUserId}.
--    ANY later migration that redefines notifications_type_check must keep it.
--
-- Realtime and the nightly purge are in 20261227000110_gym_platform.sql.

alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type in (
  'friend_request', 'friend_accepted', 'joint_invite', 'joint_response',
  'joint_cancelled', 'plan_updated', 'friend_completed', 'kudos',
  'joint_updated', 'joint_comment', 'joint_open', 'morning_briefing', 'race_open',
  'gym_invite'
));

-- ---------------------------------------------------------------------------
-- 1. Settings
-- ---------------------------------------------------------------------------
create table if not exists public.gym_settings (
  user_id uuid primary key default auth.uid() references public.profiles (id) on delete cascade,
  goal text not null check (goal in ('strength', 'muscle', 'fit', 'endurance', 'prevention', 'mobility')),
  place text not null check (place in ('home', 'gym')),
  equipment text[] not null default '{}' check (
    cardinality(equipment) <= 20 and equipment <@ array[
      'dumbbell', 'kettlebell', 'band', 'barbell', 'bench', 'box', 'pullup_bar', 'cable', 'machine', 'roller'
    ]::text[]
  ),
  minutes smallint not null check (minutes between 5 and 180),
  figure text not null check (figure in ('man', 'woman')),
  progress boolean not null default true,
  tone text check (tone is null or tone in ('tough', 'friend')),
  updated_at timestamptz not null default now()
);

drop trigger if exists gym_settings_set_updated_at on public.gym_settings;
create trigger gym_settings_set_updated_at before update on public.gym_settings
  for each row execute function private.set_updated_at();
drop trigger if exists gym_settings_keep_owner on public.gym_settings;
create trigger gym_settings_keep_owner before update of user_id on public.gym_settings
  for each row execute function private.keep_owner();

alter table public.gym_settings enable row level security;
revoke all on public.gym_settings from public, anon, authenticated;
grant select, insert, update, delete on public.gym_settings to authenticated;
grant all on public.gym_settings to service_role;
drop policy if exists gym_settings_own on public.gym_settings;
create policy gym_settings_own on public.gym_settings
  for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- 2. Logs
-- ---------------------------------------------------------------------------
create table if not exists public.exercise_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  session_id uuid not null,
  workout_id uuid references public.workouts (id) on delete set null,
  date date not null,
  exercise_id text not null check (exercise_id ~ '^[a-z0-9-]{1,60}$'),
  sets jsonb not null check (
    jsonb_typeof(sets) = 'array' and jsonb_array_length(sets) between 1 and 20 and octet_length(sets::text) <= 2048
  ),
  target_reps smallint check (target_reps is null or target_reps between 1 and 500),
  feel text check (feel is null or feel in ('easy', 'ok', 'hard')),
  created_at timestamptz not null default now(),
  unique (user_id, session_id, exercise_id)
);
create index if not exists exercise_logs_user_date_idx on public.exercise_logs (user_id, date desc);
create index if not exists exercise_logs_workout_idx on public.exercise_logs (workout_id) where workout_id is not null;

alter table public.exercise_logs enable row level security;
revoke all on public.exercise_logs from public, anon, authenticated;
-- Written through save_exercise_logs / finish_gym_live, which check every set.
grant select, delete on public.exercise_logs to authenticated;
grant all on public.exercise_logs to service_role;
drop policy if exists exercise_logs_select_own on public.exercise_logs;
create policy exercise_logs_select_own on public.exercise_logs
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists exercise_logs_delete_own on public.exercise_logs;
create policy exercise_logs_delete_own on public.exercise_logs
  for delete to authenticated using (user_id = (select auth.uid()));

-- [{reps?, sec?, kg?}, …]: numbers in range and nothing else.
create or replace function private.valid_gym_sets(p_sets jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_sets is null or jsonb_typeof(p_sets) <> 'array' or jsonb_array_length(p_sets) not between 1 and 20 then
    return false;
  end if;
  if exists (select 1 from jsonb_array_elements(p_sets) s where jsonb_typeof(s) <> 'object') then
    return false;
  end if;
  return not exists (
    select 1 from jsonb_array_elements(p_sets) s, jsonb_each(s) f
    where not coalesce(private.jsonb_number(f.value) between 0 and
      case f.key when 'reps' then 1000 when 'sec' then 7200 when 'kg' then 1000 else -1 end, false)
  );
end;
$$;

-- Saves logs ([{sessionId, workoutId, date, exerciseId, sets, targetReps, feel}]) of one athlete. Without p_replace
-- what is already there stays. A workout that is gone, or is not theirs, is left out: the log is worth keeping.
create or replace function private.put_exercise_logs(p_user uuid, p_logs jsonb, p_replace boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_logs is null or jsonb_typeof(p_logs) <> 'array' or jsonb_array_length(p_logs) > 60 then
    perform private.raise_error('validation', 'Los ejercicios no son válidos');
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_logs) l
    where jsonb_typeof(l) <> 'object' or not private.valid_gym_sets(l -> 'sets') or not private.is_valid_date_text(l ->> 'date')
  ) then
    perform private.raise_error('validation', 'Alguna serie no es válida');
  end if;
  insert into public.exercise_logs (user_id, session_id, workout_id, date, exercise_id, sets, target_reps, feel)
  select p_user, private.try_uuid(l ->> 'sessionId'), w.id, (l ->> 'date')::date, l ->> 'exerciseId', l -> 'sets',
    private.jsonb_number(l -> 'targetReps')::smallint, l ->> 'feel'
  from jsonb_array_elements(p_logs) l
  left join public.workouts w on w.id = private.try_uuid(l ->> 'workoutId') and w.user_id = p_user
  on conflict (user_id, session_id, exercise_id) do update
    set workout_id = excluded.workout_id, date = excluded.date, sets = excluded.sets,
        target_reps = excluded.target_reps, feel = excluded.feel
    where p_replace;
end;
$$;

create or replace function public.save_exercise_logs(p_logs jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  select private.put_exercise_logs(private.require_uid(), p_logs, true);
$$;

-- ---------------------------------------------------------------------------
-- 3. Joint sessions
-- ---------------------------------------------------------------------------
create table if not exists public.gym_live (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'lobby' check (status in ('lobby', 'live', 'done', 'cancelled')),
  same_room boolean not null,
  plan jsonb check (plan is null or octet_length(plan::text) <= 65536),
  state jsonb check (state is null or octet_length(state::text) <= 32768),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  -- Set the first time it goes live: without it there is nothing to finish.
  started_at timestamptz
);
create unique index if not exists gym_live_one_open_uidx on public.gym_live (host_id) where status in ('lobby', 'live');
create index if not exists gym_live_host_idx on public.gym_live (host_id, created_at);
create index if not exists gym_live_created_idx on public.gym_live (created_at);

create table if not exists public.gym_live_members (
  live_id uuid not null references public.gym_live (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'invited' check (status in ('invited', 'joined', 'declined', 'left')),
  card jsonb check (card is null or (jsonb_typeof(card) = 'object' and octet_length(card::text) <= 8192)),
  -- Whether they follow the session on their own phone (else on the host's).
  phone boolean not null default false,
  seen_at timestamptz,
  -- When they came in (the last time, for who left and is back): the plan follows this order.
  joined_at timestamptz,
  workout_id uuid references public.workouts (id) on delete set null,
  finished_at timestamptz,
  -- Their own results, which the host's never replace.
  finished_self boolean not null default false,
  primary key (live_id, user_id),
  check (card is null or status = 'joined')
);
create index if not exists gym_live_members_user_idx on public.gym_live_members (user_id);
create index if not exists gym_live_members_workout_idx on public.gym_live_members (workout_id) where workout_id is not null;

-- Sessions whose plan, state and cards this athlete may see.
create or replace function private.gym_live_ids(p_user uuid)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.live_id from public.gym_live_members m where m.user_id = p_user and m.status = 'joined';
$$;

alter table public.gym_live enable row level security;
alter table public.gym_live_members enable row level security;
revoke all on public.gym_live, public.gym_live_members from public, anon, authenticated;
grant select on public.gym_live to authenticated;
-- The linked session is nobody else's business.
grant select (live_id, user_id, status, card, phone, seen_at, finished_at) on public.gym_live_members to authenticated;
grant all on public.gym_live, public.gym_live_members to service_role;
drop policy if exists gym_live_select_joined on public.gym_live;
create policy gym_live_select_joined on public.gym_live
  for select to authenticated using (id in (select private.gym_live_ids((select auth.uid()))));
drop policy if exists gym_live_members_select on public.gym_live_members;
create policy gym_live_members_select on public.gym_live_members
  for select to authenticated using (
    user_id = (select auth.uid()) or live_id in (select private.gym_live_ids((select auth.uid())))
  );

create or replace function private.gym_live_status(p_status text, p_created timestamptz)
returns text
language sql
stable
set search_path = ''
as $$
  select case
    when p_created > now() - interval '12 hours' then p_status
    when p_status = 'lobby' then 'cancelled'
    when p_status = 'live' then 'done'
    else p_status
  end;
$$;

-- A session as this athlete may see it: null for who is not in it, without plan, state or cards until they join.
create or replace function private.gym_live_json(p_live uuid, p_user uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', s.id,
    'hostId', s.host_id,
    'status', private.gym_live_status(s.status, s.created_at),
    'sameRoom', s.same_room,
    'plan', case when me.status = 'joined' then s.plan end,
    'state', case when me.status = 'joined' then s.state end,
    'version', s.version,
    'createdAt', s.created_at,
    'myWorkoutId', me.workout_id,
    'members', (
      select jsonb_agg(jsonb_build_object(
          'userId', m.user_id,
          'displayName', p.display_name,
          'avatarUrl', p.avatar_url,
          'status', m.status,
          'card', case when me.status = 'joined' then m.card end,
          'phone', m.phone,
          'seenAt', round(extract(epoch from m.seen_at) * 1000),
          'finishedAt', m.finished_at
        ) order by (m.user_id = s.host_id) desc, m.joined_at nulls last, p.display_name, m.user_id)
      from public.gym_live_members m
      join public.profiles p on p.id = m.user_id
      where m.live_id = s.id
    )
  )
  from public.gym_live s
  join public.gym_live_members me on me.live_id = s.id and me.user_id = p_user and me.status in ('invited', 'joined')
  where s.id = p_live;
$$;

-- The known fields of a card, checked; anything else sent with them is dropped.
create or replace function private.clean_gym_card(p_card jsonb)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
begin
  if p_card is null or jsonb_typeof(p_card) <> 'object' or octet_length(p_card::text) > 8192
    or jsonb_typeof(coalesce(p_card -> 'excluded', 'null')) <> 'array'
    or jsonb_typeof(coalesce(p_card -> 'kg', 'null')) <> 'object'
    or not coalesce(
      jsonb_typeof(p_card -> 'name') = 'string' and char_length(p_card ->> 'name') between 1 and 60
      and jsonb_typeof(p_card -> 'look') = 'string' and char_length(p_card ->> 'look') <= 2000
      and p_card ->> 'tone' in ('tough', 'friend', 'calm')
      and p_card ->> 'goal' in ('strength', 'muscle', 'fit', 'endurance', 'prevention', 'mobility')
      and private.jsonb_number(p_card -> 'level') in (1, 2, 3)
      and p_card ->> 'figure' in ('man', 'woman'), false)
  then
    perform private.raise_error('validation', 'Tu ficha para entrenar juntos no es válida');
  end if;
  if exists (
      select 1 from jsonb_array_elements(p_card -> 'excluded') x
      where jsonb_typeof(x) <> 'string' or (x #>> '{}') !~ '^[a-z0-9-]{1,60}$'
    ) or exists (
      select 1 from jsonb_each(p_card -> 'kg') k
      where k.key !~ '^[a-z0-9-]{1,60}$' or not coalesce(private.jsonb_number(k.value) between 0 and 1000, false)
    )
  then
    perform private.raise_error('validation', 'Tu ficha para entrenar juntos no es válida');
  end if;
  return jsonb_build_object(
    'name', p_card -> 'name', 'look', p_card -> 'look', 'tone', p_card -> 'tone', 'goal', p_card -> 'goal',
    'level', p_card -> 'level', 'figure', p_card -> 'figure', 'excluded', p_card -> 'excluded', 'kg', p_card -> 'kg'
  );
end;
$$;

-- The planned session a member does in a joint one: theirs, and still to do.
create or replace function private.check_gym_workout(p_user uuid, p_workout uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_workout is not null and not exists (
    select 1 from public.workouts w
    where w.id = p_workout and w.user_id = p_user and w.status <> 'completed' and w.sport in ('strength', 'mobility')
  ) then
    perform private.raise_error('not_found', 'Ese entreno ya no está pendiente');
  end if;
end;
$$;

create or replace function private.purge_gym_lives()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.gym_live s where s.created_at < now() - interval '30 days';
$$;

create or replace function public.create_gym_live(
  p_friend_ids uuid[], p_same_room boolean, p_card jsonb, p_workout_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_uid();
  v_card jsonb := private.clean_gym_card(p_card);
  v_all uuid[];
  v_id uuid;
begin
  if p_same_room is null or p_friend_ids is null or cardinality(p_friend_ids) not between 1 and 3
    or array_position(p_friend_ids, null) is not null
    or (select count(distinct x) from unnest(p_friend_ids) x) <> cardinality(p_friend_ids)
  then
    perform private.raise_error('validation', 'Elige entre 1 y 3 amigos');
  end if;
  if exists (select 1 from unnest(p_friend_ids) x where not private.are_friends(v_me, x)) then
    perform private.raise_error('forbidden', 'Solo puedes invitar a tus amigos');
  end if;
  v_all := p_friend_ids || v_me;
  if exists (select 1 from unnest(v_all) a, unnest(v_all) b where a < b and private.is_blocked(a, b)) then
    perform private.raise_error('forbidden', 'Este grupo no puede entrenar junto. Prueba con otras personas.');
  end if;
  perform private.check_gym_workout(v_me, p_workout_id);

  -- Serialize per host; without blocking the foreign keys of a friend who is inviting them right now.
  perform 1 from public.profiles p where p.id = v_me for no key update;
  -- Each one sends a push to the friends.
  if (select count(*) from public.gym_live s where s.host_id = v_me and s.created_at > now() - interval '24 hours') >= 20 then
    perform private.raise_error('rate_limited', 'Has creado muchas sesiones hoy. Prueba mañana.');
  end if;
  perform private.purge_gym_lives();
  -- One that had started is over, not cancelled: the others may still have their part to save. The cards go.
  with previous as (
    update public.gym_live s
    set status = case when s.started_at is null then 'cancelled' else 'done' end, version = s.version + 1
    where s.host_id = v_me and s.status in ('lobby', 'live')
    returning s.id
  )
  update public.gym_live_members m set card = null from previous where m.live_id = previous.id;

  insert into public.gym_live (host_id, same_room) values (v_me, p_same_room) returning id into v_id;
  insert into public.gym_live_members (live_id, user_id, status, card, workout_id, seen_at, joined_at)
  values (v_id, v_me, 'joined', v_card, p_workout_id, now(), now());
  insert into public.gym_live_members (live_id, user_id) select v_id, x from unnest(p_friend_ids) x;

  perform private.notify(
    x, 'gym_invite',
    format('%s te invita a entrenar', private.display_name_of(v_me)),
    'Fuerza y movilidad a la vez, con vuestros coaches.',
    jsonb_build_object('url', '/gym/live/' || v_id, 'gymLiveId', v_id, 'fromUserId', v_me)
  ) from unnest(p_friend_ids) x;
  return private.gym_live_json(v_id, v_me);
end;
$$;

-- Accepts the invitation, or changes the card while waiting. Who left can come back; who declined cannot.
create or replace function public.join_gym_live(p_id uuid, p_card jsonb, p_workout_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_uid();
  v_card jsonb := private.clean_gym_card(p_card);
  v_status text;
  v_host uuid;
  v_mine text;
begin
  select private.gym_live_status(s.status, s.created_at), s.host_id into v_status, v_host from public.gym_live s where s.id = p_id for update;
  select m.status into v_mine from public.gym_live_members m where m.live_id = p_id and m.user_id = v_me;
  if v_mine is null or v_mine = 'declined' or (v_host <> v_me and not private.are_friends(v_me, v_host)) then
    perform private.raise_error('not_found', 'Esta sesión ya no está disponible');
  end if;
  if v_status not in ('lobby', 'live') then
    perform private.raise_error('conflict', 'Esta sesión ya ha terminado');
  end if;
  if v_status = 'live' and v_mine = 'invited' then
    perform private.raise_error('conflict', 'Ya han empezado sin ti');
  end if;
  perform private.check_gym_workout(v_me, p_workout_id);
  update public.gym_live_members m
  set status = 'joined', card = v_card, workout_id = coalesce(p_workout_id, m.workout_id), seen_at = now(),
    joined_at = case when m.status = 'joined' then m.joined_at else now() end
  where m.live_id = p_id and m.user_id = v_me;
  -- A start prepared without them no longer fits.
  if v_mine <> 'joined' then
    update public.gym_live s set version = s.version + 1 where s.id = p_id;
  end if;
  return private.gym_live_json(p_id, v_me);
end;
$$;

-- Declines, or leaves: the card goes. When the host leaves, the session is over.
create or replace function public.leave_gym_live(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_uid();
begin
  perform 1 from public.gym_live s where s.id = p_id for update;
  if not exists (select 1 from public.gym_live_members m where m.live_id = p_id and m.user_id = v_me) then
    perform private.raise_error('not_found', 'Esta sesión ya no está disponible');
  end if;
  update public.gym_live s
  set status = case when s.started_at is null then 'cancelled' else 'done' end, version = s.version + 1
  where s.id = p_id and s.host_id = v_me and s.status in ('lobby', 'live');
  -- The host stays a member, to be able to send what was done.
  update public.gym_live_members m
  set status = case when s.host_id = v_me then m.status when m.status = 'invited' then 'declined' else 'left' end, card = null, phone = false
  from public.gym_live s
  where s.id = m.live_id and m.live_id = p_id and m.user_id = v_me and m.status in ('invited', 'joined');
end;
$$;

-- Compare-and-set: returns the new version, or 'conflict' when somebody wrote first.
create or replace function public.put_gym_live(p_id uuid, p_version integer, p_patch jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_uid();
  s public.gym_live%rowtype;
  v_status text;
begin
  select * into s from public.gym_live x where x.id = p_id for update;
  if s.id is null or not exists (
    select 1 from public.gym_live_members m where m.live_id = p_id and m.user_id = v_me and m.status = 'joined'
  ) then
    perform private.raise_error('not_found', 'Esta sesión ya no está disponible');
  end if;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' or p_patch = '{}'::jsonb
    or p_patch - array['plan', 'state', 'status', 'sameRoom'] <> '{}'::jsonb
    or (p_patch ? 'sameRoom' and jsonb_typeof(p_patch -> 'sameRoom') <> 'boolean')
    or octet_length(coalesce(p_patch ->> 'plan', '')) > 65536 or octet_length(coalesce(p_patch ->> 'state', '')) > 32768
  then
    perform private.raise_error('validation', 'Cambios no válidos');
  end if;
  if s.host_id <> v_me and p_patch - 'state' <> '{}'::jsonb then
    perform private.raise_error('forbidden', 'Solo quien ha creado la sesión puede cambiarla');
  end if;
  if private.gym_live_status(s.status, s.created_at) not in ('lobby', 'live') then
    perform private.raise_error('conflict', 'Esta sesión ya ha terminado');
  end if;
  if p_version is distinct from s.version then
    perform private.raise_error('conflict', 'La sesión ha cambiado');
  end if;
  v_status := case when p_patch ? 'status' then p_patch ->> 'status' else s.status end;
  if not coalesce(v_status = s.status or v_status = 'cancelled' or (s.status = 'lobby' and v_status = 'live')
    or (s.status = 'live' and v_status = 'done'), false) then
    perform private.raise_error('validation', 'Cambio de estado no válido');
  end if;

  update public.gym_live x set
    plan = case when p_patch ? 'plan' then nullif(p_patch -> 'plan', 'null'::jsonb) else x.plan end,
    state = case when p_patch ? 'state' then nullif(p_patch -> 'state', 'null'::jsonb) else x.state end,
    same_room = coalesce((p_patch ->> 'sameRoom')::boolean, x.same_room),
    status = v_status,
    started_at = case when v_status = 'live' then coalesce(x.started_at, now()) else x.started_at end,
    version = x.version + 1
  where x.id = p_id;
  return s.version + 1;
end;
$$;

-- «I am here»: every few seconds. Times are milliseconds of the server's clock.
create or replace function public.beat_gym_live(p_id uuid, p_phone boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_uid();
begin
  update public.gym_live_members m set seen_at = clock_timestamp(), phone = coalesce(p_phone, false)
  where m.live_id = p_id and m.user_id = v_me and m.status = 'joined';
  if not found then
    perform private.raise_error('not_found', 'Esta sesión ya no está disponible');
  end if;
  return (
    select jsonb_build_object(
      'now', round(extract(epoch from clock_timestamp()) * 1000),
      'version', s.version,
      'status', private.gym_live_status(s.status, s.created_at),
      'members', (
        select jsonb_agg(jsonb_build_object(
          'userId', m.user_id, 'phone', m.phone, 'seenAt', round(extract(epoch from m.seen_at) * 1000)
        ) order by m.user_id)
        from public.gym_live_members m where m.live_id = s.id and m.status = 'joined'
      )
    )
    from public.gym_live s where s.id = p_id
  );
end;
$$;

-- Marks the planned session as done, or creates it done. What a watch already wrote stays; only the athlete's own
-- phone adds to a session that was done.
create or replace function private.complete_gym_workout(
  p_user uuid, p_workout uuid, p_date date, p_sport text, p_minutes integer, p_done jsonb, p_self boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  w public.workouts%rowtype;
  v_id uuid;
begin
  select * into w from public.workouts x where x.id = p_workout and x.user_id = p_user for update;
  if w.id is null then
    insert into public.workouts (user_id, date, sport, title, duration_min, intensity, status, completed)
    values (p_user, p_date, p_sport, case p_sport when 'mobility' then 'Movilidad' else 'Fuerza' end, p_minutes,
      case p_sport when 'mobility' then 'recovery' else 'endurance' end, 'completed', p_done)
    returning id into v_id;
    return v_id;
  end if;
  if w.status <> 'completed' then
    update public.workouts x set status = 'completed', completed = p_done where x.id = w.id;
  elsif p_self then
    update public.workouts x
    set completed = coalesce(x.completed, '{}'::jsonb) || case
      when coalesce(x.completed ->> 'source', 'manual') = 'manual' then p_done
      else p_done - array['source', 'completedAt', 'durationMin'] end
    where x.id = w.id;
  end if;
  return w.id;
end;
$$;

-- p_results: [{userId, logs, durationMin, sport, completed: {rpe, feel, notes}}]. One's own, or, from the host, those of
-- whoever joined. Somebody who is not in any more, or has already finished, is left out: the rest is still saved. Who
-- left after saving may ask again (the answer was lost): it changes nothing.
create or replace function public.finish_gym_live(p_id uuid, p_results jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_uid();
  s public.gym_live%rowtype;
  m public.gym_live_members%rowtype;
  r jsonb;
  v_user uuid;
  v_self boolean;
  v_minutes integer;
  v_date date;
  v_workout uuid;
begin
  select * into s from public.gym_live x where x.id = p_id for update;
  select * into m from public.gym_live_members x where x.live_id = p_id and x.user_id = v_me and (x.status = 'joined' or x.finished_self) for update;
  if s.id is null or m.user_id is null then
    perform private.raise_error('not_found', 'Esta sesión ya no está disponible');
  end if;
  if m.status <> 'joined' then
    return null;
  end if;
  if s.started_at is null then
    perform private.raise_error('conflict', 'Esta sesión no ha empezado');
  end if;
  if p_results is null or jsonb_typeof(p_results) <> 'array' or jsonb_array_length(p_results) not between 1 and 4
    or octet_length(p_results::text) > 131072 then
    perform private.raise_error('validation', 'El resultado no es válido');
  end if;

  for r in select x from jsonb_array_elements(p_results) x loop
    v_user := private.try_uuid(r ->> 'userId');
    v_self := coalesce(v_user = v_me, false);
    select * into m from public.gym_live_members x where x.live_id = p_id and x.user_id = v_user for update;
    if not v_self and v_me <> s.host_id then
      perform private.raise_error('forbidden', 'No puedes guardar el entreno de otra persona');
    end if;
    continue when m.user_id is null or m.status <> 'joined' or m.finished_self or (m.finished_at is not null and not v_self);

    v_minutes := round(private.jsonb_number(r -> 'durationMin'));
    if not coalesce(v_minutes between 0 and 720 and r ->> 'sport' in ('strength', 'mobility')
      and jsonb_typeof(r -> 'logs') = 'array' and jsonb_typeof(r -> 'completed') = 'object', false)
      or not coalesce(private.jsonb_number(r #> '{completed,rpe}') between 1 and 10, r #>> '{completed,rpe}' is null)
      or not coalesce(private.jsonb_number(r #> '{completed,feel}') in (1, 2, 3, 4, 5), r #>> '{completed,feel}' is null)
      or char_length(coalesce(r #>> '{completed,notes}', '')) > 1000
      or exists (select 1 from jsonb_array_elements(r -> 'logs') l where jsonb_typeof(l) <> 'object')
    then
      perform private.raise_error('validation', 'El resultado no es válido');
    end if;

    select (s.started_at at time zone private.safe_tz(p.timezone))::date into v_date from public.profiles p where p.id = v_user;
    v_workout := private.complete_gym_workout(
      v_user, m.workout_id, v_date, r ->> 'sport', v_minutes,
      jsonb_strip_nulls(jsonb_build_object(
        'source', 'manual',
        'completedAt', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'durationMin', v_minutes,
        'rpe', r #> '{completed,rpe}',
        'feel', r #> '{completed,feel}',
        -- Nobody writes words in somebody else's plan.
        'notes', case when v_self then nullif(private.trim_text(coalesce(r #>> '{completed,notes}', '')), '') end
      )),
      v_self
    );
    -- What the athlete already saved from their own phone (also offline) is never replaced by the host's.
    perform private.put_exercise_logs(v_user, (
      select coalesce(jsonb_agg(l || jsonb_build_object('sessionId', p_id, 'workoutId', v_workout, 'date', v_date)), '[]'::jsonb)
      from jsonb_array_elements(r -> 'logs') l
    ), v_self);
    update public.gym_live_members x
    set finished_at = coalesce(x.finished_at, now()), finished_self = v_self, workout_id = v_workout
    where x.live_id = p_id and x.user_id = v_user;
  end loop;

  update public.gym_live x set status = 'done', version = x.version + 1
  where x.id = p_id and x.status = 'live' and not exists (
    select 1 from public.gym_live_members y where y.live_id = p_id and y.status = 'joined' and y.finished_at is null
  );
  return private.gym_live_json(p_id, v_me);
end;
$$;

create or replace function public.get_gym_live(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select private.gym_live_json(p_id, private.require_uid());
$$;

-- Open sessions I am in or invited to, newest first; one I have finished is no longer mine to open.
create or replace function public.list_gym_lives()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select private.require_uid() as id)
  select coalesce(jsonb_agg(private.gym_live_json(s.id, me.id) order by s.created_at desc), '[]'::jsonb)
  from me
  join public.gym_live_members m on m.user_id = me.id and m.finished_at is null
  join public.gym_live s on s.id = m.live_id
  where private.gym_live_status(s.status, s.created_at) in ('lobby', 'live')
    and (m.status = 'joined' or (m.status = 'invited' and s.status = 'lobby'));
$$;

-- When a friendship ends, the guest is out of the host's sessions, card included. A block also takes who blocks out
-- of the sessions of others where both were guests.
create or replace function private.on_friendship_end_gym()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pair uuid[] := case when tg_op = 'DELETE' then array[old.requester_id, old.addressee_id] else array[new.requester_id, new.addressee_id] end;
begin
  if tg_op <> 'DELETE' and new.status = 'accepted' then
    return null;
  end if;
  delete from public.gym_live_members m using public.gym_live s
  where s.id = m.live_id and s.host_id = any (v_pair) and m.user_id = any (v_pair) and m.user_id <> s.host_id;
  if tg_op <> 'DELETE' and new.status = 'blocked' then
    delete from public.gym_live_members m
    where m.user_id = new.requester_id
      and exists (select 1 from public.gym_live_members o where o.live_id = m.live_id and o.user_id = new.addressee_id)
      and not exists (select 1 from public.gym_live s where s.id = m.live_id and s.host_id = m.user_id);
  end if;
  return null;
end;
$$;

drop trigger if exists friendships_end_gym on public.friendships;
create trigger friendships_end_gym
  after insert or delete or update of status on public.friendships
  for each row execute function private.on_friendship_end_gym();

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------
revoke all on function
  private.valid_gym_sets(jsonb),
  private.put_exercise_logs(uuid, jsonb, boolean),
  private.gym_live_ids(uuid),
  private.gym_live_status(text, timestamptz),
  private.gym_live_json(uuid, uuid),
  private.clean_gym_card(jsonb),
  private.check_gym_workout(uuid, uuid),
  private.purge_gym_lives(),
  private.complete_gym_workout(uuid, uuid, date, text, integer, jsonb, boolean),
  private.on_friendship_end_gym(),
  public.save_exercise_logs(jsonb),
  public.create_gym_live(uuid[], boolean, jsonb, uuid),
  public.join_gym_live(uuid, jsonb, uuid),
  public.leave_gym_live(uuid),
  public.put_gym_live(uuid, integer, jsonb),
  public.beat_gym_live(uuid, boolean),
  public.finish_gym_live(uuid, jsonb),
  public.get_gym_live(uuid),
  public.list_gym_lives()
from public, anon, authenticated;

-- Used by the policies above.
grant execute on function private.gym_live_ids(uuid) to authenticated;
grant execute on function
  public.save_exercise_logs(jsonb),
  public.create_gym_live(uuid[], boolean, jsonb, uuid),
  public.join_gym_live(uuid, jsonb, uuid),
  public.leave_gym_live(uuid),
  public.put_gym_live(uuid, integer, jsonb),
  public.beat_gym_live(uuid, boolean),
  public.finish_gym_live(uuid, jsonb),
  public.get_gym_live(uuid),
  public.list_gym_lives()
to authenticated, service_role;
