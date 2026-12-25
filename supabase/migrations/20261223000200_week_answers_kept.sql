-- The app keeps 16 weeks of answers (WEEK_ANSWERS_KEPT, src/domain/weekQuestions.ts) and the check still allowed 8:
-- from the ninth week with an answer on, saving any of them failed.
-- New optional keys, nothing to rewrite: week_questions.weekend (the Wednesday switch, absent = same as enabled),
-- places.home|away.lat/lon and gear.run, places.here {key, since}; availability.dayMaxMin (minutes per weekday or null).
alter table public.profiles drop constraint if exists profiles_week_questions_check;
alter table public.profiles add constraint profiles_week_questions_check
  check (
    week_questions is null or coalesce((
      jsonb_typeof(week_questions) = 'object'
      and octet_length(week_questions::text) <= 16384
      and coalesce(jsonb_typeof(week_questions -> 'enabled'), 'boolean') = 'boolean'
      and coalesce(jsonb_typeof(week_questions -> 'weekend'), 'boolean') = 'boolean'
      and coalesce(jsonb_typeof(week_questions -> 'weeks'), 'array') = 'array'
      and (jsonb_typeof(week_questions -> 'weeks') is distinct from 'array'
           or jsonb_array_length(week_questions -> 'weeks') <= 16)
    ), false)
  );
