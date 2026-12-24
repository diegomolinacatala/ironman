-- RoadTo — races near the athlete (docs/ARCHITECTURE.md §41).
--
-- * race_events: organised races that repeat every year. The list comes from site/carreras.json
--   and the `races` edge function reads each official page once a day: date of the next edition,
--   registration state and link. `web` null = its site does not allow it to be read: only linked,
--   with the dates of the catalogue. Nothing about any athlete. Any signed-in user can read it.
-- * profiles.race_prefs jsonb (src/domain/raceFit.ts): {cities: [{name, lat, lon}], tiers: {run_marathon: bool, …}}.
-- * race_notices: what each athlete was told, so that a race is announced once per edition and
--   each distance is asked about once. Server only.
-- * notifications.type + 'race_open'. data: {url, raceId, question?: 'openings' | <tier>, answer?: bool}.
--   ANY later migration that redefines notifications_type_check must keep 'race_open'.
-- * notification_prefs.raceOpenings (jsonb, absent = on).
-- The cron job is in 20261226000501_races_nearby_platform.sql.

-- ---------------------------------------------------------------------------
-- 1. Schema
-- ---------------------------------------------------------------------------
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type in (
  'friend_request', 'friend_accepted', 'joint_invite', 'joint_response',
  'joint_cancelled', 'plan_updated', 'friend_completed', 'kudos',
  'joint_updated', 'joint_comment', 'joint_open', 'morning_briefing', 'race_open'
));

create table if not exists public.race_events (
  id text primary key check (id ~ '^[a-z0-9-]{3,80}$'),
  name text not null check (char_length(name) between 1 and 120),
  city text not null check (char_length(city) between 1 and 80),
  province text not null check (char_length(province) between 1 and 60),
  lat double precision not null check (lat between -90 and 90),
  lon double precision not null check (lon between -180 and 180),
  options jsonb not null check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) between 1 and 20),
  web text check (web is null or (web ~ '^https://' and char_length(web) <= 300)),
  usual_date date not null,
  date date,
  registration text not null default 'unknown' check (registration in ('unknown', 'soon', 'open', 'closed', 'sold_out')),
  opens_on date,
  entry text check (entry is null or (entry ~ '^https://' and char_length(entry) <= 300)),
  last_entry text,
  seen boolean not null default false,
  opened_at timestamptz,
  said_open boolean not null default false,
  listed jsonb,
  checked_at timestamptz,
  next_check_at timestamptz not null default now(),
  failures integer not null default 0,
  active boolean not null default true,
  check (web is not null or entry is not null)
);
comment on table public.race_events is 'Organised races that repeat every year: catalogue of site/carreras.json + what their official page says.';
create index if not exists race_events_next_check_idx on public.race_events (next_check_at) where active;

alter table public.race_events enable row level security;
revoke all on public.race_events from public, anon, authenticated;
grant select (id, name, city, province, lat, lon, options, web, usual_date, date, registration, opens_on, entry, active)
  on public.race_events to authenticated;
grant all on public.race_events to service_role;
drop policy if exists race_events_select on public.race_events;
create policy race_events_select on public.race_events for select to authenticated using (active);

create table if not exists public.race_notices (
  user_id uuid not null references public.profiles (id) on delete cascade,
  race_id text not null references public.race_events (id) on delete cascade,
  edition smallint not null,
  kind text not null check (kind in ('open', 'ask')),
  tier text,
  created_at timestamptz not null default now(),
  primary key (user_id, race_id, edition)
);
comment on table public.race_notices is 'Openings already told to each athlete: one per race and edition, one question per distance.';
alter table public.race_notices enable row level security;
revoke all on public.race_notices from public, anon, authenticated;
grant all on public.race_notices to service_role;

alter table public.profiles add column if not exists race_prefs jsonb;
alter table public.profiles drop constraint if exists profiles_race_prefs_check;
alter table public.profiles add constraint profiles_race_prefs_check check (
  race_prefs is null or coalesce((
    jsonb_typeof(race_prefs) = 'object'
    and octet_length(race_prefs::text) <= 2048
    and coalesce(jsonb_typeof(race_prefs -> 'cities'), 'array') = 'array'
    and (jsonb_typeof(race_prefs -> 'cities') is distinct from 'array' or jsonb_array_length(race_prefs -> 'cities') <= 4)
    and coalesce(jsonb_typeof(race_prefs -> 'tiers'), 'object') = 'object'
  ), false)
);
comment on column public.profiles.race_prefs is 'Races near the athlete: more cities and the answer per distance (src/domain/raceFit.ts). Null = by itself.';
grant update (race_prefs) on public.profiles to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Helpers
-- ---------------------------------------------------------------------------
create or replace function private.km_between(p_lat1 double precision, p_lon1 double precision, p_lat2 double precision, p_lon2 double precision)
returns double precision
language sql
immutable
set search_path = ''
as $$
  select 12742 * asin(least(1, sqrt(
    power(sin(radians($3 - $1) / 2), 2) + cos(radians($1)) * cos(radians($3)) * power(sin(radians($4 - $2) / 2), 2)
  )));
$$;

-- Some city of the profile is within p_km of the point. Odd values never match and never fail.
create or replace function private.has_city_near(p_places jsonb, p_weather jsonb, p_race_prefs jsonb, p_lat double precision, p_lon double precision, p_km double precision)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select exists (
    select 1
    from (
      select $1 -> 'home' as c union all select $1 -> 'away' union all select $2
      union all
      select e.value from jsonb_array_elements(case when jsonb_typeof($3 -> 'cities') = 'array' then $3 -> 'cities' else '[]'::jsonb end) e
    ) cities
    where case
      when jsonb_typeof(c -> 'lat') = 'number' and jsonb_typeof(c -> 'lon') = 'number'
        -- A JSON number can be too big for a double: one odd profile must not stop the notices of the rest.
        then case when abs((c ->> 'lat')::numeric) <= 90 and abs((c ->> 'lon')::numeric) <= 180
          then private.km_between((c ->> 'lat')::double precision, (c ->> 'lon')::double precision, $4, $5) <= $6 else false end
      else false
    end
  );
$$;

-- ---------------------------------------------------------------------------
-- 3. Service role (the `races` function, every hour)
-- ---------------------------------------------------------------------------
-- The published list: new races come in, known ones keep what their page said, missing ones are hidden.
-- `lastDate` / `nextDate` / `opens` / `entry` are the facts checked by hand; the page completes them.
create or replace function public.svc_sync_races(p_races jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if jsonb_typeof(p_races) is distinct from 'array' or jsonb_array_length(p_races) = 0 then
    perform private.raise_error('validation', 'Lista de carreras vacía');
  end if;
  insert into public.race_events as e (id, name, city, province, lat, lon, options, web, usual_date, date, opens_on, entry, listed)
  select r.id, r.name, r.city, r.province, r.lat, r.lon, r.options, r.web,
         coalesce(r."lastDate", r."nextDate" - 364),
         case when r."nextDate" >= current_date then r."nextDate" end,
         r.opens, r.entry, jsonb_build_object('date', r."nextDate", 'opens', r.opens, 'entry', r.entry)
  from jsonb_to_recordset(p_races) as r(
    id text, name text, city text, province text, lat double precision, lon double precision,
    options jsonb, web text, "lastDate" date, "nextDate" date, opens date, entry text
  )
  where coalesce(r."lastDate", r."nextDate") is not null
  on conflict (id) do update set
    name = excluded.name, city = excluded.city, province = excluded.province, lat = excluded.lat, lon = excluded.lon,
    options = excluded.options, web = excluded.web, active = true,
    -- Without a page to read, the catalogue is the only source. With one, the page wins until
    -- somebody corrects that fact in the catalogue.
    date = case when e.web is distinct from excluded.web or excluded.web is null or (excluded.date is not null and e.listed -> 'date' is distinct from excluded.listed -> 'date') then excluded.date
      else coalesce(e.date, excluded.date) end,
    entry = case when e.web is distinct from excluded.web or excluded.web is null or (excluded.entry is not null and e.listed -> 'entry' is distinct from excluded.listed -> 'entry') then excluded.entry
      else e.entry end,
    opens_on = case when e.web is distinct from excluded.web then excluded.opens_on
      when excluded.opens_on is not null and e.listed -> 'opens' is distinct from excluded.listed -> 'opens' then excluded.opens_on
      else coalesce(e.opens_on, case when excluded.opens_on > current_date - 60 then excluded.opens_on end) end,
    listed = excluded.listed,
    -- Another page (or none): what the old one said no longer counts, and the first look announces nothing.
    registration = case when e.web is distinct from excluded.web then 'unknown' else e.registration end,
    seen = e.seen and e.web is not distinct from excluded.web,
    said_open = e.said_open and e.web is not distinct from excluded.web
  ;
  get diagnostics v_count = row_count;
  update public.race_events e set active = false
  where e.active and not exists (select 1 from jsonb_array_elements(p_races) r where r ->> 'id' = e.id);
  return v_count;
end;
$$;

-- The pages to read now. Taking one puts its next look off first: a page that breaks the
-- function, or two sweeps at once, never read it again and again.
create or replace function public.svc_claim_race_checks(p_limit integer default 20)
returns setof public.race_events
language sql
security definer
set search_path = ''
as $$
  update public.race_events e
  set next_check_at = now() + interval '23 hours'
  where e.id in (
    select r.id from public.race_events r
    where r.active and r.web is not null and r.next_check_at <= now()
    order by r.next_check_at, r.id
    limit least(greatest(coalesce(p_limit, 20), 1), 50)
    for update skip locked
  )
  returning e.*;
$$;

create or replace function public.svc_save_race_check(p_id text, p_state jsonb, p_hours integer, p_read boolean)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.race_events e
  set usual_date = (p_state ->> 'usualDate')::date,
      date = (p_state ->> 'date')::date,
      registration = p_state ->> 'registration',
      opens_on = (p_state ->> 'opensOn')::date,
      entry = p_state ->> 'entry',
      last_entry = p_state ->> 'lastEntry',
      seen = (p_state ->> 'seen')::boolean,
      opened_at = (p_state ->> 'openedAt')::timestamptz,
      said_open = coalesce((p_state ->> 'saidOpen')::boolean, false),
      checked_at = case when p_read then now() else e.checked_at end,
      failures = case when p_read then 0 else e.failures + 1 end,
      -- A little early, so that the hourly job never finds it seconds before its time.
      next_check_at = now() + make_interval(hours => least(greatest(p_hours, 1), 168)) - interval '10 minutes'
  where e.id = p_id;
$$;

-- Registrations seen opening in the last 3 days (a notice delayed by the night still arrives).
create or replace function public.svc_recent_race_openings()
returns setof public.race_events
language sql
stable
security definer
set search_path = ''
as $$
  select * from public.race_events e
  where e.active and e.registration = 'open' and e.opened_at > now() - interval '3 days'
    and (e.date is null or e.date >= current_date)
  order by e.opened_at, e.id;
$$;

-- Who could be told about a race now: a city within p_km, notices on, daytime where they are,
-- not told yet about this edition and fewer than 3 race notices today. What they train is
-- decided by the same code as the app (raceFit.ts) with the last 12 weeks and their own races.
create or replace function public.svc_race_audience(p_race text, p_edition integer, p_km double precision)
returns table (
  user_id uuid, sports text[], level text, places jsonb, weather_place jsonb, race_prefs jsonb,
  openings jsonb, longest jsonb, races jsonb, asked text[]
)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.sports, p.level, p.places, w.place, p.race_prefs,
    p.notification_prefs -> 'raceOpenings',
    coalesce((
      select jsonb_object_agg(l.sport, l.km) from (
        select o.sport, max((o.completed ->> 'distanceM')::numeric) / 1000 as km
        from public.workouts o
        where o.user_id = p.id and o.status = 'completed' and o.sport in ('run', 'bike', 'swim')
          and o.date >= current_date - 84 and jsonb_typeof(o.completed -> 'distanceM') = 'number'
        group by o.sport
      ) l
    ), '{}'::jsonb),
    coalesce((
      select jsonb_agg(jsonb_build_object('distance', r.distance, 'date', r.date))
      from public.races r where r.user_id = p.id and r.date >= current_date - 730
    ), '[]'::jsonb),
    coalesce((select array_agg(distinct n.tier) from public.race_notices n where n.user_id = p.id and n.kind = 'ask'), '{}')
  from public.race_events e
  cross join public.profiles p
  cross join lateral (
    select case when p.weather_place is not null then jsonb_build_object('name', p.weather_place, 'lat', p.weather_lat, 'lon', p.weather_lon) end as place
  ) w
  where e.id = p_race
    and private.has_city_near(p.places, w.place, p.race_prefs, e.lat, e.lon, p_km)
    and p.onboarded_at is not null
    and p.notification_prefs -> 'raceOpenings' is distinct from 'false'::jsonb
    and extract(hour from now() at time zone private.safe_tz(p.timezone)) between 9 and 20
    and not exists (select 1 from public.race_notices n where n.user_id = p.id and n.race_id = e.id and n.edition = p_edition)
    and (select count(*) from public.race_notices n where n.user_id = p.id and n.created_at > now() - interval '20 hours') < 3
  order by p.id;
$$;

-- One notice per athlete, race and edition, whoever calls and however many times. True when sent.
create or replace function public.svc_send_race_notice(
  p_user uuid, p_race text, p_edition integer, p_kind text, p_tier text, p_title text, p_body text, p_question text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.race_notices (user_id, race_id, edition, kind, tier)
  values (p_user, p_race, p_edition, p_kind, p_tier)
  on conflict do nothing;
  if not found then
    return false;
  end if;
  insert into public.notifications (user_id, type, title, body, data)
  values (p_user, 'race_open', p_title, p_body,
    jsonb_strip_nulls(jsonb_build_object('url', '/races/near/' || p_race, 'raceId', p_race, 'question', p_question)));
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. The app: «Sí» / «No» in a race notice
-- ---------------------------------------------------------------------------
-- question 'openings' = keep getting these notices; a distance = notices of that distance.
-- The answer is kept in the notice and can be changed from it.
create or replace function public.answer_race_notice(p_id uuid, p_yes boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_uid();
  v_question text;
begin
  if p_yes is null then
    perform private.raise_error('validation', 'Falta la respuesta');
  end if;
  select n.data ->> 'question' into v_question
  from public.notifications n
  where n.id = p_id and n.user_id = v_me and n.type = 'race_open'
  for update;
  if v_question is null then
    perform private.raise_error('not_found', 'Este aviso ya no existe');
  end if;
  if v_question = 'openings' then
    update public.profiles p
    set notification_prefs = coalesce(p.notification_prefs, '{}'::jsonb) || jsonb_build_object('raceOpenings', p_yes)
    where p.id = v_me;
  else
    update public.profiles p
    set race_prefs = coalesce(p.race_prefs, '{}'::jsonb)
      || jsonb_build_object('tiers', coalesce(p.race_prefs -> 'tiers', '{}'::jsonb) || jsonb_build_object(v_question, p_yes)),
      -- Yes to notices of a distance is also yes to the notices, if they were off.
      notification_prefs = case when p_yes and p.notification_prefs -> 'raceOpenings' = 'false'::jsonb
        then p.notification_prefs || '{"raceOpenings": true}'::jsonb else p.notification_prefs end
    where p.id = v_me;
  end if;
  update public.notifications n
  set data = n.data || jsonb_build_object('answer', p_yes), read_at = coalesce(n.read_at, now())
  where n.id = p_id;
end;
$$;

-- The settings forms (and the app versions that do not know this key) save notification_prefs
-- whole: without the key, the «No» given in a notice stays.
create or replace function private.keep_race_openings()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.notification_prefs ? 'raceOpenings' and not new.notification_prefs ? 'raceOpenings' then
    new.notification_prefs := new.notification_prefs || jsonb_build_object('raceOpenings', old.notification_prefs -> 'raceOpenings');
  end if;
  return new;
end;
$$;
drop trigger if exists profiles_keep_race_openings on public.profiles;
create trigger profiles_keep_race_openings before update of notification_prefs on public.profiles
  for each row execute function private.keep_race_openings();

-- ---------------------------------------------------------------------------
-- 5. Privileges
-- ---------------------------------------------------------------------------
revoke all on function private.km_between(double precision, double precision, double precision, double precision) from public, anon, authenticated;
revoke all on function private.has_city_near(jsonb, jsonb, jsonb, double precision, double precision, double precision) from public, anon, authenticated;
revoke all on function private.keep_race_openings() from public, anon, authenticated;
revoke all on function public.svc_sync_races(jsonb) from public, anon, authenticated;
revoke all on function public.svc_claim_race_checks(integer) from public, anon, authenticated;
revoke all on function public.svc_save_race_check(text, jsonb, integer, boolean) from public, anon, authenticated;
revoke all on function public.svc_recent_race_openings() from public, anon, authenticated;
revoke all on function public.svc_race_audience(text, integer, double precision) from public, anon, authenticated;
revoke all on function public.svc_send_race_notice(uuid, text, integer, text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.answer_race_notice(uuid, boolean) from public, anon;
grant execute on function public.svc_sync_races(jsonb) to service_role;
grant execute on function public.svc_claim_race_checks(integer) to service_role;
grant execute on function public.svc_save_race_check(text, jsonb, integer, boolean) to service_role;
grant execute on function public.svc_recent_race_openings() to service_role;
grant execute on function public.svc_race_audience(text, integer, double precision) to service_role;
grant execute on function public.svc_send_race_notice(uuid, text, integer, text, text, text, text, text) to service_role;
grant execute on function public.answer_race_notice(uuid, boolean) to authenticated, service_role;
