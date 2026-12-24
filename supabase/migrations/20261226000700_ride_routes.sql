-- Bike routes for a session (docs/ARCHITECTURE.md §43):
--   * route_pools: the rides found around a start (rounded to 2 decimals, about 1 km) for a distance,
--     the same for everyone who starts there; never who asked;
--   * route_controls: traffic lights, stops, give-ways, passes and towns of OpenStreetMap by squares of
--     0.25 degrees;
--   * svc_claim_route_pool: only one caller at a time looks for the same rides;
--   * provider_calls accepts the routing engine (one call per second for the whole app).
-- Service role only (the `routes` function). Re-runnable.

create table if not exists public.route_pools (
  lat numeric(5, 2) not null check (lat between -90 and 90),
  lon numeric(6, 2) not null check (lon between -180 and 180),
  km smallint not null check (km between 20 and 180),
  hilly boolean not null,
  -- null while the first search is under way.
  tracks jsonb check (tracks is null or (jsonb_typeof(tracks) = 'array' and pg_column_size(tracks) <= 3000000)),
  built_at timestamptz,
  started_at timestamptz not null default now(),
  failed_at timestamptz,
  primary key (lat, lon, km, hilly)
);

comment on table public.route_pools is
  'Bike rides around an approximate start (2 decimals), shared by everyone who starts there. No user id. Deleted after 90 days.';

create table if not exists public.route_controls (
  cell text primary key check (cell ~ '^-?\d{1,2}\.\d{2},-?\d{1,3}\.\d{2}$'),
  nodes jsonb not null check (jsonb_typeof(nodes) = 'array' and pg_column_size(nodes) <= 5000000),
  fetched_at timestamptz not null default now()
);

comment on table public.route_controls is
  'OpenStreetMap nodes that matter to a rider (Overpass), by 0.25 degree squares named after their south-west corner.';

alter table public.route_pools enable row level security;
alter table public.route_controls enable row level security;
revoke all on public.route_pools, public.route_controls from public, anon, authenticated;
grant all on public.route_pools, public.route_controls to service_role;

-- True for the caller that has to look for the rides now: nobody has them, or they are old (60 days, one
-- day when none was found), and nobody else is on it (a search takes under 3 minutes; a failed one can
-- be repeated after a minute). Also forgets the sets nobody has renewed in 90 days.
create or replace function public.svc_claim_route_pool(p_lat numeric, p_lon numeric, p_km integer, p_hilly boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_claimed boolean;
begin
  delete from public.route_pools where started_at < now() - interval '90 days';
  insert into public.route_pools as p (lat, lon, km, hilly)
  values (p_lat, p_lon, p_km, p_hilly)
  on conflict (lat, lon, km, hilly) do update
    set started_at = now(), failed_at = null
    where (
        p.built_at is null
        or p.built_at < now() - case when jsonb_array_length(p.tracks) = 0 then interval '1 day' else interval '60 days' end
      )
      and (p.started_at < now() - interval '3 minutes' or p.failed_at < now() - interval '1 minute' or p.built_at >= p.started_at)
  returning true into v_claimed;
  return coalesce(v_claimed, false);
end;
$$;

revoke all on function public.svc_claim_route_pool(numeric, numeric, integer, boolean) from public, anon, authenticated;
grant execute on function public.svc_claim_route_pool(numeric, numeric, integer, boolean) to service_role;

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
