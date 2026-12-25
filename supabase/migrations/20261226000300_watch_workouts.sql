-- RoadTo — today's and tomorrow's sessions on the athlete's watch (docs/ARCHITECTURE.md §39).
--
-- 1. integration_credentials.provider + 'garmin_training' (Garmin Training API, OAuth). Off until the
--    function has its client keys. integration_status() keeps to the two providers the released app
--    knows: it reads any other one as the Garmin personal key.
-- 2. watch_deliveries: one row per athlete and watch account that can receive workouts. Triggers set
--    requested_at when a session of these days, a threshold, the time zone or a race changes, whoever
--    writes it (app, coach, Claude, a quedada…). The `watch-workouts` function claims the row (a lease,
--    so two runs never write the same watch at once) and sends only what differs.
-- 3. watch_workouts: what that account holds from us, with the provider's id and a hash of what was
--    sent. An unchanged session is not sent again and a changed one replaces its own entry.
-- Both tables belong to the function (service role): RLS on, no policies, no grants to the app.
-- The pg_net call and the cron job are in 20261226000310_watch_workouts_platform.sql.

-- ---------------------------------------------------------------------------
-- 1. Provider
-- ---------------------------------------------------------------------------
alter table public.integration_credentials drop constraint if exists integration_credentials_provider_check;
alter table public.integration_credentials add constraint integration_credentials_provider_check
  check (provider in ('garmin_personal', 'coros_mcp', 'garmin_training'));

create or replace function public.integration_status()
returns table (provider text, state text, key_expires_at date, last_sync_at timestamptz, last_error text)
language sql
stable
security definer
set search_path = ''
as $$
  select c.provider, c.state, c.key_expires_at, c.last_sync_at, c.last_error
  from public.integration_credentials c
  where c.user_id = private.require_uid() and c.provider in ('garmin_personal', 'coros_mcp')
  order by c.provider;
$$;

-- ---------------------------------------------------------------------------
-- 2. Tables
-- ---------------------------------------------------------------------------
create table if not exists public.watch_deliveries (
  -- Outlives a disconnection: connecting again must not forget the switch nor what the account holds.
  user_id uuid not null references public.profiles (id) on delete cascade,
  provider text not null check (provider in ('coros_mcp', 'garmin_training')),
  -- The athlete can keep the watch connected and stop the workouts.
  enabled boolean not null default true,
  -- Something may have changed since the last run (null = nothing to look at).
  requested_at timestamptz,
  -- Next try after a failure; while a run works, when to take over if it never finishes.
  retry_at timestamptz,
  claimed_until timestamptz,
  attempts integer not null default 0 check (attempts >= 0),
  -- Athlete's local day of the last run: a new day brings a new tomorrow.
  checked_on date,
  last_error text,
  primary key (user_id, provider)
);
comment on table public.watch_deliveries is
  'Workouts on the watch: one row per athlete and account ever connected, with what is due and the last failure.';

create table if not exists public.watch_workouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  provider text not null,
  date date not null,
  -- No foreign key: the row outlives a deleted session until its entry is off the watch.
  -- Null = the entry no longer stands for a session (COROS cannot delete it, so it was emptied).
  workout_id uuid,
  leg text not null default 'main' check (leg in ('main', 'bike', 'run')),
  sport text not null check (sport in ('run', 'bike', 'swim')),
  name text not null,
  -- Null while a creation has not been confirmed.
  remote_id text,
  remote_schedule_id text,
  -- Hash of what the provider confirmed; null = it may not have the latest version.
  fingerprint text,
  sent_at timestamptz,
  foreign key (user_id, provider) references public.watch_deliveries (user_id, provider) on delete cascade
);
comment on table public.watch_workouts is
  'What the watch account holds from RoadTo: provider ids and hash, so a session is replaced and never duplicated.';

create index if not exists watch_workouts_user_date_idx on public.watch_workouts (user_id, provider, date);
create unique index if not exists watch_workouts_session_uidx
  on public.watch_workouts (user_id, provider, workout_id, leg) where workout_id is not null;

alter table public.watch_deliveries enable row level security;
alter table public.watch_workouts enable row level security;
revoke all on public.watch_deliveries, public.watch_workouts from public, anon, authenticated;
grant all on public.watch_deliveries, public.watch_workouts to service_role;

-- ---------------------------------------------------------------------------
-- 3. Asking for a run
-- ---------------------------------------------------------------------------
-- The profile join matters when the account is being deleted: the cascade fires these triggers too.
create or replace function private.request_watch_delivery(p_user uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.watch_deliveries as d (user_id, provider, requested_at)
  select c.user_id, c.provider, now()
  from public.integration_credentials c
  join public.profiles p on p.id = c.user_id
  where c.user_id = p_user
    and c.provider in ('coros_mcp', 'garmin_training')
    and c.state in ('connected', 'error')
  on conflict (user_id, provider) do update set requested_at = now(), attempts = 0
  where d.requested_at is null;
$$;

create or replace function private.workouts_request_watch()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- A day of margin on each side: the function works out the athlete's own today.
  if (tg_op <> 'INSERT' and old.date between current_date - 1 and current_date + 2)
     or (tg_op <> 'DELETE' and new.date between current_date - 1 and current_date + 2) then
    perform private.request_watch_delivery(case when tg_op = 'DELETE' then old.user_id else new.user_id end);
  end if;
  return null;
end;
$$;

drop trigger if exists workouts_watch_added_removed on public.workouts;
create trigger workouts_watch_added_removed
  after insert or delete on public.workouts
  for each row execute function private.workouts_request_watch();

-- Only what reaches the watch: a nota or an imported activity's numbers do not wake the function.
drop trigger if exists workouts_watch_changed on public.workouts;
create trigger workouts_watch_changed
  after update on public.workouts
  for each row
  when (
    (old.date, old.sport, old.title, old.duration_min, old.distance_m, old.intensity, old.steps, old.status)
    is distinct from
    (new.date, new.sport, new.title, new.duration_min, new.distance_m, new.intensity, new.steps, new.status)
  )
  execute function private.workouts_request_watch();

-- Thresholds move every target; the time zone moves the day.
create or replace function private.profiles_request_watch()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.request_watch_delivery(new.id);
  return null;
end;
$$;

drop trigger if exists profiles_watch_changed on public.profiles;
create trigger profiles_watch_changed
  after update of thresholds, timezone on public.profiles
  for each row
  when (old.thresholds is distinct from new.thresholds or old.timezone is distinct from new.timezone)
  execute function private.profiles_request_watch();

-- Races decide what "race pace" means.
create or replace function private.races_request_watch()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.request_watch_delivery(case when tg_op = 'DELETE' then old.user_id else new.user_id end);
  return null;
end;
$$;

drop trigger if exists races_watch_changed on public.races;
create trigger races_watch_changed
  after insert or update or delete on public.races
  for each row execute function private.races_request_watch();

create or replace function private.credentials_request_watch()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- It may be another account of the athlete: nothing counts as sent until its calendar is read. COROS ids
  -- are small numbers that the other account may use too, so there the entries are found again by name.
  update public.watch_workouts w
  set fingerprint = null,
      remote_id = case when w.provider <> 'coros_mcp' then w.remote_id end
  where w.user_id = new.user_id and w.provider = new.provider and w.date >= current_date - 1;
  perform private.request_watch_delivery(new.user_id);
  return null;
end;
$$;

drop trigger if exists integration_credentials_watch_connected on public.integration_credentials;
create trigger integration_credentials_watch_connected
  after insert on public.integration_credentials
  for each row
  when (new.provider <> 'garmin_personal' and new.state = 'connected')
  execute function private.credentials_request_watch();

drop trigger if exists integration_credentials_watch_reconnected on public.integration_credentials;
create trigger integration_credentials_watch_reconnected
  after update of state on public.integration_credentials
  for each row
  when (new.provider <> 'garmin_personal' and new.state = 'connected' and old.state in ('expired', 'disconnected'))
  execute function private.credentials_request_watch();

-- Every five minutes (platform migration): whoever has started a new local day, and old rows out.
create or replace function private.request_watch_new_day()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.watch_workouts w where w.date < current_date - 14;
  update public.watch_deliveries d
  set requested_at = now(), attempts = 0
  from public.profiles p, public.integration_credentials c
  where p.id = d.user_id
    and c.user_id = d.user_id and c.provider = d.provider and c.state in ('connected', 'error')
    and d.enabled
    and d.requested_at is null
    and (d.claimed_until is null or d.claimed_until <= now())
    and d.checked_on is distinct from (now() at time zone private.safe_tz(p.timezone))::date;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Service role (the `watch-workouts` function)
-- ---------------------------------------------------------------------------
-- Takes one due delivery for five minutes, or this athlete's even if nothing is due («Reintentar»).
-- No row = nothing to do, or another run has it. A run that never finishes is taken over by retry_at,
-- up to five times: then it waits for a change or a new day.
create or replace function public.svc_claim_watch_delivery(p_user uuid default null, p_provider text default null)
returns table (user_id uuid, provider text, attempts integer, claimed_until timestamptz)
language sql
security definer
set search_path = ''
as $$
  update public.watch_deliveries d
  set claimed_until = now() + interval '5 minutes',
      requested_at = null,
      attempts = due.attempt,
      retry_at = case when due.attempt < 5 then now() + interval '5 minutes' end,
      checked_on = (now() at time zone private.safe_tz(due.timezone))::date
  from (
    select w.user_id, w.provider, p.timezone, case when p_user is null then w.attempts + 1 else 1 end as attempt
    from public.watch_deliveries w
    join public.profiles p on p.id = w.user_id
    join public.integration_credentials c on c.user_id = w.user_id and c.provider = w.provider
    where w.enabled
      and c.state in ('connected', 'error')
      and (w.claimed_until is null or w.claimed_until <= now())
      and case
        when p_user is null then w.requested_at is not null or w.retry_at <= now()
        else w.user_id = p_user and w.provider = p_provider
      end
    order by coalesce(w.requested_at, w.retry_at)
    limit 1
    for update of w skip locked
  ) due
  where d.user_id = due.user_id and d.provider = due.provider
  returning d.user_id, d.provider, d.attempts, d.claimed_until;
$$;

-- ---------------------------------------------------------------------------
-- 5. Privileges, and the athletes already connected
-- ---------------------------------------------------------------------------
revoke all on function private.request_watch_delivery(uuid) from public, anon, authenticated;
revoke all on function private.workouts_request_watch() from public, anon, authenticated;
revoke all on function private.profiles_request_watch() from public, anon, authenticated;
revoke all on function private.races_request_watch() from public, anon, authenticated;
revoke all on function private.credentials_request_watch() from public, anon, authenticated;
revoke all on function private.request_watch_new_day() from public, anon, authenticated;
revoke all on function public.svc_claim_watch_delivery(uuid, text) from public, anon, authenticated;
grant execute on function public.svc_claim_watch_delivery(uuid, text) to service_role;
revoke all on function public.integration_status() from public, anon;
grant execute on function public.integration_status() to authenticated, service_role;

-- Off for them (new connections start on): COROS cannot delete what is sent, and they never chose it.
insert into public.watch_deliveries (user_id, provider, enabled)
select c.user_id, c.provider, false
from public.integration_credentials c
where c.provider = 'coros_mcp'
on conflict (user_id, provider) do nothing;

-- They connected COROS to bring data in: they are told that workouts can now go out, and where to turn it on.
insert into public.notifications (user_id, type, title, body, data)
select c.user_id, 'plan_updated', 'Tus entrenos, en tu COROS',
  'Tus sesiones de carrera y bici de hoy y mañana pueden llegar solas a tu reloj. Para encenderlo, actualiza la app y ve a Tú › Reloj.',
  '{"url":"/settings/integrations"}'::jsonb
from public.integration_credentials c
where c.provider = 'coros_mcp' and c.state in ('connected', 'error');
