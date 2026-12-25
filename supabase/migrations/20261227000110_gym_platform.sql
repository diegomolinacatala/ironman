-- «Fuerza y movilidad»: Supabase platform wiring (skipped by the PGlite tests).
--
-- 1. Realtime: the app listens to the joint session it is in (postgres_changes, RLS applies per subscriber).
-- 2. Joint sessions older than 30 days go every night, as docs/PRIVACY.md promises.
do $$
declare
  t text;
begin
  if not exists (
    select 1 from pg_catalog.pg_publication where pubname = 'supabase_realtime' and not puballtables
  ) then
    raise notice 'Publication supabase_realtime not found (or FOR ALL TABLES): realtime setup skipped';
    return;
  end if;
  foreach t in array array['gym_live', 'gym_live_members'] loop
    if not exists (
      select 1 from pg_catalog.pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end;
$$;

-- If pg_cron was not enabled when this ran, run the cron.schedule line below once in the SQL editor.
do $$
begin
  if to_regnamespace('cron') is null then
    raise notice 'pg_cron missing: rti-gym-purge not scheduled';
    return;
  end if;
  perform cron.schedule('rti-gym-purge', '25 3 * * *', 'select private.purge_gym_lives()');
exception when others then
  raise notice 'rti-gym-purge not scheduled (%)', sqlerrm;
end;
$$;
