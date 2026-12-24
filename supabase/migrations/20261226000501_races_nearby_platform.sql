-- RoadTo — races near the athlete: the cron job (Supabase only; skipped by the PGlite migration
-- run, and a no-op without pg_cron / pg_net / Vault). Every hour `races` reads the official pages
-- that are due (each one once a day) and sends the notices. It has its own scheduler so that
-- redefining private.schedule_platform_jobs() elsewhere never drops it.
-- To create it again: select private.schedule_race_jobs();

create or replace function private.schedule_race_jobs()
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  if to_regnamespace('cron') is null then
    return 'pg_cron no está activado: actívalo y ejecuta de nuevo select private.schedule_race_jobs();';
  end if;
  execute $q$select cron.schedule(
    'rti-races',
    '17 * * * *',
    $cmd$select private.invoke_edge_function('races', '{"action":"sweep"}'::jsonb)$cmd$
  )$q$;
  return 'ok';
end;
$$;

revoke all on function private.schedule_race_jobs() from public, anon, authenticated;

do $$
begin
  raise notice 'schedule_race_jobs: %', private.schedule_race_jobs();
exception when others then
  raise notice 'Race job not scheduled (%). Run select private.schedule_race_jobs(); later.', sqlerrm;
end;
$$;
