-- RoadTo: deletes the expired reaction photos every night (Supabase only; skipped by the PGlite tests).
--
-- Its own job, apart from private.schedule_platform_jobs(). If pg_cron was not enabled when this ran,
-- run the cron.schedule line below once in the SQL editor.
-- Check: select jobname, schedule from cron.job;
do $$
begin
  if to_regnamespace('cron') is null then
    raise notice 'pg_cron missing: rti-photo-purge not scheduled';
    return;
  end if;
  perform cron.schedule('rti-photo-purge', '20 3 * * *', 'select private.purge_reaction_photos()');
exception when others then
  raise notice 'rti-photo-purge not scheduled (%)', sqlerrm;
end;
$$;
