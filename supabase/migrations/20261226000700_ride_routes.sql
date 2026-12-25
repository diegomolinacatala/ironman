-- Bike routes for a session (docs/ARCHITECTURE.md §43):
--   * route_pools: the rides found around a start (rounded to 2 decimals, about 1 km) for a distance.
--     Around the centre of a city they serve everyone and do not say who asked (owner null). Around the
--     place an athlete usually sets off from they are only theirs (owner), and go with the account;
--   * route_controls: traffic lights, stops, give-ways, passes and towns of OpenStreetMap by squares of
--     0.25 degrees;
--   * svc_claim_route_search: who may start a search now (one per place, two in all, one per athlete and
--     minute, a daily limit);
--   * private.prune_ride_routes: forgets what nobody has renewed; daily with pg_cron, and on every search;
--   * provider_calls accepts the routing engine (one call per second for the whole app).
-- Service role only (the `routes` function). Re-runnable.

create table if not exists public.route_pools (
  owner uuid references public.profiles (id) on delete cascade,
  lat numeric(5, 2) not null check (lat between -90 and 90),
  lon numeric(6, 2) not null check (lon between -180 and 180),
  km smallint not null check (km between 20 and 180),
  hilly boolean not null,
  -- null until the first search ends.
  tracks jsonb check (tracks is null or (jsonb_typeof(tracks) = 'array' and pg_column_size(tracks) <= 3000000)),
  -- When to look again. A day without the hour, so it cannot be matched with ai_usage to know who asked.
  renew_at date,
  -- Only while a search is under way.
  started_at timestamptz,
  failed_at timestamptz,
  unique nulls not distinct (owner, lat, lon, km, hilly)
);

comment on table public.route_pools is
  'Bike rides around an approximate start (2 decimals). owner null = around a city, for everyone; else only for that athlete, whose own rides start there.';

create table if not exists public.route_controls (
  cell text primary key check (cell ~ '^-?\d{1,2}\.\d{2},-?\d{1,3}\.\d{2}$'),
  nodes jsonb not null check (jsonb_typeof(nodes) = 'array' and pg_column_size(nodes) <= 5000000),
  fetched_on date not null default current_date
);

comment on table public.route_controls is
  'OpenStreetMap nodes that matter to a rider (Overpass), by 0.25 degree squares named after their south-west corner.';

alter table public.route_pools enable row level security;
alter table public.route_controls enable row level security;
revoke all on public.route_pools, public.route_controls from public, anon, authenticated;
grant all on public.route_pools, public.route_controls to service_role;

-- Sets are renewed after 60 days: 30 more without anyone asking and they go. Searches that never ended
-- go in a day, and only the 800 newest sets (about 100 KB each) and
-- the 1,000 newest squares stay. A set being searched for is never touched.
create or replace function private.prune_ride_routes()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.route_pools
    where (renew_at < current_date - 30 and coalesce(started_at, '-infinity') < now() - interval '1 day')
      or (tracks is null and coalesce(started_at, failed_at) < now() - interval '1 day');
  delete from public.route_pools
    where ctid in (select p.ctid from public.route_pools p order by p.started_at is null, p.renew_at desc nulls first offset 800);
  delete from public.route_controls where fetched_on < current_date - 90;
  delete from public.route_controls
    where cell in (select c.cell from public.route_controls c order by c.fetched_on desc, c.cell offset 1000);
$$;

revoke all on function private.prune_ride_routes() from public, anon, authenticated;

do $$
begin
  if to_regnamespace('cron') is not null then
    execute $q$select cron.schedule('rti-ride-routes-prune', '20 3 * * *', 'select private.prune_ride_routes()')$q$;
  end if;
end;
$$;

-- 'claimed': the caller has to look for the rides now. 'taken': they are recent, someone is on it (a search
-- takes under 3 minutes) or it failed less than a minute ago. 'busy': two searches are already under way or
-- the athlete started one less than a minute ago. 'limited': no more searches today. Only 'claimed' writes.
create or replace function public.svc_claim_route_search(p_user uuid, p_own boolean, p_lat numeric, p_lon numeric, p_km integer, p_hilly boolean, p_limit integer)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid := case when p_own then p_user end;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ride_routes', 0));
  if exists (
    select 1 from public.route_pools p
    where p.owner is not distinct from v_owner and p.lat = p_lat and p.lon = p_lon and p.km = p_km and p.hilly = p_hilly
      and (p.renew_at > current_date or p.started_at > now() - interval '3 minutes' or p.failed_at > now() - interval '1 minute')
  ) then
    return 'taken';
  end if;
  if (select count(*) from public.route_pools p where p.started_at > now() - interval '3 minutes') >= 2
    or exists (
      select 1 from public.ai_usage u
      where u.user_id = p_user and u.function_name = 'ride_routes' and u.created_at > now() - interval '1 minute'
    ) then
    return 'busy';
  end if;
  if public.svc_reserve_ai_call(p_user, 'ride_routes', p_limit) is null then
    return 'limited';
  end if;
  insert into public.route_pools (owner, lat, lon, km, hilly, started_at)
  values (v_owner, p_lat, p_lon, p_km, p_hilly, now())
  on conflict (owner, lat, lon, km, hilly) do update set started_at = now(), failed_at = null;
  perform private.prune_ride_routes();
  return 'claimed';
end;
$$;

revoke all on function public.svc_claim_route_search(uuid, boolean, numeric, numeric, integer, boolean, integer) from public, anon, authenticated;
grant execute on function public.svc_claim_route_search(uuid, boolean, numeric, numeric, integer, boolean, integer) to service_role;

-- ---------------------------------------------------------------------------
-- provider_calls: the routing engine
-- ---------------------------------------------------------------------------
alter table public.provider_calls drop constraint if exists provider_calls_provider_check;
alter table public.provider_calls add constraint provider_calls_provider_check check (provider in ('nominatim', 'met_norway', 'valhalla'));

create or replace function public.svc_reserve_provider_call(p_provider text, p_min_interval_ms integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reserved boolean;
begin
  if p_provider is null or p_provider not in ('nominatim', 'met_norway', 'valhalla') then
    raise exception 'Proveedor desconocido' using errcode = '22023', hint = 'validation';
  end if;
  insert into public.provider_calls (provider) values (p_provider) on conflict (provider) do nothing;
  update public.provider_calls
    set last_call_at = clock_timestamp()
    where provider = p_provider
      and last_call_at <= clock_timestamp() - make_interval(secs => greatest(coalesce(p_min_interval_ms, 0), 0) / 1000.0)
    returning true into v_reserved;
  return coalesce(v_reserved, false);
end;
$$;

revoke all on function public.svc_reserve_provider_call(text, integer) from public, anon, authenticated;
grant execute on function public.svc_reserve_provider_call(text, integer) to service_role;
