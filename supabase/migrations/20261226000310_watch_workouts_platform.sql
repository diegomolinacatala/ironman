-- RoadTo — calls to the `watch-workouts` function (Supabase-only: skipped by the PGlite tests, and a
-- no-op where pg_net / pg_cron / Vault are missing). See 20261226000300_watch_workouts.sql.
--
-- * As soon as a delivery is requested (or asked for again while a run was working), one call.
-- * Every 5 minutes, a tick: the new local day of each athlete, due retries and lost calls.
-- Check: select jobname, schedule from cron.job;  select * from public.watch_deliveries;

create or replace function private.dispatch_watch_delivery()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from new_rows n
    where n.requested_at is not null and n.enabled and (n.claimed_until is null or n.claimed_until <= now())
  ) then
    perform private.invoke_edge_function('watch-workouts', '{"action":"run"}'::jsonb);
  end if;
  return null;
end;
$$;

drop trigger if exists watch_deliveries_dispatch_insert on public.watch_deliveries;
create trigger watch_deliveries_dispatch_insert
  after insert on public.watch_deliveries
  referencing new table as new_rows
  for each statement execute function private.dispatch_watch_delivery();

drop trigger if exists watch_deliveries_dispatch_update on public.watch_deliveries;
create trigger watch_deliveries_dispatch_update
  after update on public.watch_deliveries
  referencing new table as new_rows
  for each statement execute function private.dispatch_watch_delivery();

create or replace function private.watch_delivery_tick()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- The rows it marks make their own call (trigger above).
  perform private.request_watch_new_day();
  if not exists (
    select 1 from public.watch_deliveries d
    join public.integration_credentials c on c.user_id = d.user_id and c.provider = d.provider
    where d.enabled
      and c.state in ('connected', 'error')
      and (d.claimed_until is null or d.claimed_until <= now())
      and (d.retry_at <= now() or d.requested_at < now() - interval '1 minute')
  ) then
    return null;
  end if;
  return private.invoke_edge_function('watch-workouts', '{"action":"run"}'::jsonb);
end;
$$;

create or replace function private.schedule_watch_jobs()
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  if to_regnamespace('cron') is null then
    return 'pg_cron no está activado: actívalo y ejecuta de nuevo select private.schedule_watch_jobs();';
  end if;
  execute $q$select cron.schedule(
    'rti-watch-workouts',
    '*/5 * * * *',
    $cmd$select private.watch_delivery_tick()$cmd$
  )$q$;
  if to_regnamespace('net') is null then
    return 'Tarea programada, pero pg_net no está activado: las llamadas no saldrán hasta activarlo.';
  end if;
  return 'Envío de entrenos al reloj programado (rti-watch-workouts).';
end;
$$;

revoke all on function private.dispatch_watch_delivery() from public, anon, authenticated;
revoke all on function private.watch_delivery_tick() from public, anon, authenticated;
revoke all on function private.schedule_watch_jobs() from public, anon, authenticated;

do $$
declare
  v_result text;
begin
  v_result := private.schedule_watch_jobs();
  raise notice 'schedule_watch_jobs: %', v_result;
exception when others then
  raise notice 'Watch workouts cron job not scheduled (%). Run select private.schedule_watch_jobs(); later.', sqlerrm;
end;
$$;
