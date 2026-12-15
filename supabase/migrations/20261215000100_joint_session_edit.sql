-- Road to Ironman: update_joint_session fixes (audit 2026-12-15).
--  * The "al pasado" check only applies when the date really changes, and uses the athlete's local
--    today (profiles.timezone) instead of UTC current_date: an old quedada can still have its
--    title/notes/place edited, and just after midnight in Spain no legitimate date is refused.
--  * When the organiser clears the start time, the linked planned workouts lose it too.
-- Same signature, security definer and search_path; create or replace keeps the grants.

create or replace function public.update_joint_session(p_session_id uuid, p_patch jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_uid();
  s public.joint_sessions%rowtype;
  v_merged jsonb;
  v_changed_when boolean;
  v_was_open boolean;
  v_old_start time;
  v_today date := private.user_local_today(v_me);
begin
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then
    perform private.raise_error('validation', 'Cambios no válidos');
  end if;
  select * into s from public.joint_sessions where id = p_session_id for update;
  if s.id is null or not private.is_session_participant(s.id, v_me) then
    perform private.raise_error('not_found', 'Quedada no encontrada');
  end if;
  if s.organizer_id <> v_me then
    perform private.raise_error('forbidden', 'Solo quien organiza la quedada puede cambiarla');
  end if;
  if s.status = 'cancelled' then
    perform private.raise_error('conflict', 'Esta quedada se ha cancelado');
  end if;

  v_merged := jsonb_build_object(
    'sport', s.sport,
    'date', s.date,
    'startTime', to_char(s.start_time, 'HH24:MI'),
    'durationMin', s.duration_min,
    'intensity', s.intensity,
    'title', s.title,
    'location', s.location,
    'notes', s.notes,
    'isOpen', s.is_open
  ) || (p_patch - 'id' - 'organizerId' - 'status' - 'participants');
  v_old_start := s.start_time;
  -- Past dates are only refused when the date really changes (the athlete's local today, not UTC);
  -- an old session keeps its date so its title, notes or place can still be fixed. Compared as text:
  -- a date that is not one must reach check_joint_draft and its message, not fail in a cast.
  if v_merged ->> 'date' is not distinct from s.date::text then
    perform private.check_joint_draft(v_merged || jsonb_build_object('date', v_today));
  else
    perform private.check_joint_draft(v_merged);
    if (v_merged ->> 'date')::date < v_today then
      perform private.raise_error('validation', 'No puedes mover la quedada al pasado');
    end if;
  end if;

  v_was_open := s.is_open;
  v_changed_when := (v_merged ->> 'date')::date is distinct from s.date
    or (v_merged ->> 'startTime')::time is distinct from s.start_time;

  update public.joint_sessions set
    sport = v_merged ->> 'sport',
    date = (v_merged ->> 'date')::date,
    start_time = (v_merged ->> 'startTime')::time,
    duration_min = round(private.jsonb_number(v_merged -> 'durationMin'))::int,
    intensity = coalesce(v_merged ->> 'intensity', 'endurance'),
    title = private.trim_text(v_merged ->> 'title'),
    location = nullif(private.trim_text(coalesce(v_merged ->> 'location', '')), ''),
    notes = nullif(private.trim_text(coalesce(v_merged ->> 'notes', '')), ''),
    is_open = coalesce(v_merged ->> 'isOpen', 'false') = 'true'
  where id = s.id
  returning * into s;

  update public.workouts w set
    date = s.date,
    -- Clearing the time clears it on the linked workouts too; a session that never had one keeps theirs.
    start_time = case when v_old_start is not null and s.start_time is null then null else coalesce(s.start_time, w.start_time) end,
    sport = s.sport,
    title = s.title,
    duration_min = s.duration_min,
    intensity = s.intensity,
    description = s.notes
  where w.joint_session_id = s.id and w.status = 'planned';

  -- Nobody can join a quedada that is already over: opening one tells nobody.
  if s.is_open and not v_was_open and s.date >= v_today then
    insert into public.notifications (user_id, type, title, body, data)
    select f, 'joint_open',
      left(format('%s abre una quedada', private.display_name_of(v_me)), 120),
      left(format('%s · %s. Apúntate si te encaja.', s.title, private.format_when_es(s.date, s.start_time)), 500),
      jsonb_build_object('url', '/joint/' || s.id, 'jointSessionId', s.id, 'fromUserId', v_me)
    from private.friend_ids(v_me) as f
    where not exists (
      select 1 from public.joint_session_participants p where p.session_id = s.id and p.user_id = f
    );
  end if;

  insert into public.notifications (user_id, type, title, body, data)
  select p.user_id, 'joint_updated',
    left(format('%s ha cambiado «%s»', private.display_name_of(v_me), s.title), 120),
    left(case when v_changed_when
      then format('Ahora es %s.', private.format_when_es(s.date, s.start_time))
      else format('%s · %s', private.format_when_es(s.date, s.start_time), coalesce(s.location, 'mira los detalles')) end, 500),
    jsonb_build_object('url', '/joint/' || s.id, 'jointSessionId', s.id, 'fromUserId', v_me)
  from public.joint_session_participants p
  where p.session_id = s.id and p.user_id <> v_me and p.status <> 'declined';

  return private.joint_session_json(s.id);
end;
$$;
