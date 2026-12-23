-- RoadTo: the social feed (docs/ARCHITECTURE.md §38).
--
-- 1. activity_likes: the like, apart from the reaction. `kudos` stays as the reactions table, so the
--    builds already installed (list_feed, toggle_kudos, react_to_event) keep working.
-- 2. reaction_photos: a selfie used as a reaction. «saved» = one per sticker, reused until replaced;
--    «instant» = taken for one post, gone after 30 days. A photo is only ever served to friends of
--    the person in it; everyone else sees the sticker.
-- 3. activity_comments + activity_comment_likes: comments on any post of the feed.
-- 4. feed_mutes: whose posts I do not want in my feed (they are never told).
-- 5. Reports reach posts, comments and photos; a reported photo is hidden at once, for everybody,
--    until it is reviewed.
-- 6. feed_page(): the feed in pages, with the map, the likes, the reactions and the last comment;
--    who trained together shares one post. get_feed_post(): the same shape for a single post.
--
-- No table here is readable by clients: everything goes through the RPCs, which re-check on every
-- call that the caller may still see the post (own, or a friend's who is not 'busy').

-- ---------------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------------
create table if not exists public.activity_likes (
  event_id uuid not null references public.activity_events (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);
create index if not exists activity_likes_user_idx on public.activity_likes (user_id);

-- shortcut: the photos live in Postgres (about 20 KB each), no bucket to keep in step; move them to Storage when the table passes 200 MB.
create table if not exists public.reaction_photos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('saved', 'instant')),
  sticker text not null check (sticker in ('clap', 'fire', 'strong', 'rocket', 'laugh', 'crown')),
  image bytea not null check (octet_length(image) between 100 and 45000 and substring(image from 1 for 3) = '\xffd8ff'::bytea),
  created_at timestamptz not null default now(),
  -- Reported: hidden for everyone until reviewed (null it to restore, delete the row to remove it).
  hidden_at timestamptz
);
create unique index if not exists reaction_photos_saved_idx on public.reaction_photos (user_id, sticker)
  where kind = 'saved' and hidden_at is null;
create index if not exists reaction_photos_user_idx on public.reaction_photos (user_id, created_at);

alter table public.kudos add column if not exists photo_id uuid references public.reaction_photos (id) on delete set null;
create index if not exists kudos_photo_idx on public.kudos (photo_id) where photo_id is not null;

create table if not exists public.activity_comments (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.activity_events (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now()
);
create index if not exists activity_comments_event_idx on public.activity_comments (event_id, created_at);
create index if not exists activity_comments_user_idx on public.activity_comments (user_id, created_at);

create table if not exists public.activity_comment_likes (
  comment_id uuid not null references public.activity_comments (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (comment_id, user_id)
);
create index if not exists activity_comment_likes_user_idx on public.activity_comment_likes (user_id);

create table if not exists public.feed_mutes (
  user_id uuid not null references public.profiles (id) on delete cascade,
  muted_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, muted_id),
  check (user_id <> muted_id)
);

-- The posts of one quedada (feed_page joins them).
create index if not exists activity_events_joint_idx on public.activity_events ((payload ->> 'jointSessionId'))
  where payload ? 'jointSessionId';

do $$
declare
  t text;
begin
  foreach t in array array['activity_likes', 'reaction_photos', 'activity_comments', 'activity_comment_likes', 'feed_mutes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Who sees what
-- ---------------------------------------------------------------------------

-- The rule of list_feed, for one post: my own, or a friend's who is not 'busy'.
create or replace function private.can_see_event(p_viewer uuid, p_event uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.activity_events e
    join public.profiles p on p.id = e.actor_id
    where e.id = p_event
      and (e.actor_id = p_viewer or (p.visibility <> 'busy' and private.are_friends(e.actor_id, p_viewer)))
  );
$$;

-- The author of a post the caller can see, or 'not_found'.
create or replace function private.require_event(p_viewer uuid, p_event uuid)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.can_see_event(p_viewer, p_event) then
    perform private.raise_error('not_found', 'Esa publicación ya no está disponible');
  end if;
  return (select e.actor_id from public.activity_events e where e.id = p_event);
end;
$$;

-- A reaction photo is only for the person in it and their friends, never once reported or expired.
create or replace function private.can_see_photo(p_viewer uuid, p_photo public.reaction_photos)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_photo.id is not null
    and p_photo.hidden_at is null
    and (p_photo.kind = 'saved' or p_photo.created_at > now() - interval '30 days')
    and (p_photo.user_id = p_viewer or private.are_friends(p_photo.user_id, p_viewer));
$$;

-- ---------------------------------------------------------------------------
-- 3. A post as JSON
-- ---------------------------------------------------------------------------

-- Likes, reactions and comments of a post for one viewer. Nobody blocked by (or blocking) the viewer
-- or the author appears or counts.
-- shortcut: up to 50 likers and 50 reactions travel with each post; page them when a circle of friends passes that.
create or replace function private.event_social(p_viewer uuid, p_event uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with author as (
    select e.actor_id as id from public.activity_events e where e.id = p_event
  ),
  likes as (
    select l.user_id, l.created_at, p.display_name
    from author a
    join public.activity_likes l on l.event_id = p_event
    join public.profiles p on p.id = l.user_id
    where not private.is_blocked(l.user_id, p_viewer) and not private.is_blocked(l.user_id, a.id)
  ),
  reactions as (
    select k.user_id, k.created_at, k.sticker, p.display_name,
      case when private.can_see_photo(p_viewer, ph) then ph.id end as photo_id, ph.kind
    from author a
    join public.kudos k on k.event_id = p_event
    join public.profiles p on p.id = k.user_id
    left join public.reaction_photos ph on ph.id = k.photo_id
    where not private.is_blocked(k.user_id, p_viewer) and not private.is_blocked(k.user_id, a.id)
  ),
  comments as (
    select c.id, c.created_at, c.body, p.display_name
    from author a
    join public.activity_comments c on c.event_id = p_event
    join public.profiles p on p.id = c.user_id
    where not private.is_blocked(c.user_id, p_viewer) and not private.is_blocked(c.user_id, a.id)
  )
  select jsonb_build_object(
    'likes', (select count(*) from likes),
    'liked', exists (select 1 from likes where user_id = p_viewer),
    'likers', coalesce((
      select jsonb_agg(jsonb_build_object('userId', x.user_id, 'displayName', x.display_name) order by x.created_at desc)
      from (select * from likes order by created_at desc limit 50) x
    ), '[]'::jsonb),
    'reactions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'userId', x.user_id, 'displayName', x.display_name, 'sticker', x.sticker,
        'photoId', x.photo_id, 'instant', x.photo_id is not null and x.kind = 'instant'
      ) order by x.created_at desc)
      from (select * from reactions order by created_at desc limit 50) x
    ), '[]'::jsonb),
    'comments', (select count(*) from comments),
    'lastComment', (
      select jsonb_build_object('displayName', x.display_name, 'body', x.body)
      from comments x order by x.created_at desc, x.id desc limit 1
    )
  );
$$;

-- The distance and time a completed session really had (a watch may fill them in after the post).
create or replace function private.live_numbers(p_completed jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'durationMin', round(private.jsonb_number(p_completed -> 'durationMin')),
    'distanceM', round(private.jsonb_number(p_completed -> 'distanceM'))
  ));
$$;

-- One post for one viewer. The route is always the shared one (no 200 m around start and end), also
-- on my own posts: the feed shows me what my friends see.
create or replace function private.feed_post(p_viewer uuid, p_event public.activity_events)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', e.id,
    'type', e.type,
    'createdAt', e.created_at,
    'actor', jsonb_build_object('id', p.id, 'username', p.username, 'displayName', p.display_name),
    'payload', private.feed_payload(p_viewer, e.actor_id, e.type, e.payload, p.visibility)
      || case when w.id is null then '{}'::jsonb else private.live_numbers(w.completed) end,
    'startTime', case when w.id is not null and v.is_full then to_char(w.start_time, 'HH24:MI') end,
    'route', case when v.is_full then r.shared_polyline end,
    'sessions', case when e.type = 'joint_completed' then coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'eventId', m.id, 'userId', m.actor_id, 'displayName', mp.display_name, 'workoutId', mw.id, 'sport', mw.sport,
          'score', private.feed_payload(p_viewer, m.actor_id, m.type, m.payload, mp.visibility) -> 'score',
          'route', case when m.actor_id = p_viewer or mp.visibility = 'full' then mr.shared_polyline end
        ) || private.live_numbers(mw.completed)
        order by mp.display_name, m.id
      )
      from public.activity_events m
      join public.profiles mp on mp.id = m.actor_id
      join public.workouts mw on mw.id = private.try_uuid(m.payload ->> 'workoutId') and mw.user_id = m.actor_id and mw.status = 'completed'
      left join public.workout_routes mr on mr.workout_id = mw.id
      where m.type = 'workout_completed' and m.payload ->> 'jointSessionId' = e.payload ->> 'jointSessionId'
        and private.can_see_event(p_viewer, m.id)
    ), '[]'::jsonb) end,
    'social', private.event_social(p_viewer, e.id)
  )
  from (select (p_event).*) e
  join public.profiles p on p.id = e.actor_id
  cross join lateral (select e.actor_id = p_viewer or p.visibility = 'full' as is_full) v
  left join public.workouts w
    on e.type = 'workout_completed' and w.id = private.try_uuid(e.payload ->> 'workoutId') and w.user_id = e.actor_id and w.status = 'completed'
  left join public.workout_routes r on r.workout_id = w.id;
$$;

-- ---------------------------------------------------------------------------
-- 4. Reading the feed
-- ---------------------------------------------------------------------------

-- Newest first. The next page starts after (p_before, p_before_id), the last post of this one.
-- When everyone in a quedada has finished, its shared post replaces each one's own.
create or replace function public.feed_page(
  p_before timestamptz default null, p_before_id uuid default null, p_limit int default 15, p_sport text default null
)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select private.require_uid() as id),
  circle as (
    select me.id as user_id from me
    union
    select p.id
    from me
    join public.profiles p on p.id in (select private.friend_ids(me.id))
    where p.visibility <> 'busy'
      and not exists (select 1 from public.feed_mutes m where m.user_id = me.id and m.muted_id = p.id)
  ),
  page as (
    select e as event, e.created_at, e.id
    from public.activity_events e
    where e.actor_id in (select user_id from circle)
      and (p_before is null or (e.created_at, e.id) < (p_before, coalesce(p_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)))
      and (p_sport is null or e.payload ->> 'sport' = p_sport)
      and not (e.type = 'workout_completed' and e.payload ? 'jointSessionId' and exists (
        select 1 from public.activity_events j
        where j.type = 'joint_completed' and j.payload ->> 'jointSessionId' = e.payload ->> 'jointSessionId'
          and j.actor_id in (select user_id from circle)
      ))
    order by e.created_at desc, e.id desc
    limit greatest(1, least(coalesce(p_limit, 15), 30))
  )
  select coalesce(jsonb_agg(private.feed_post(me.id, page.event) order by page.created_at desc, page.id desc), '[]'::jsonb)
  from me, page;
$$;

-- One post, by its id or by one of my own sessions. Null when there is none the caller may see.
create or replace function public.get_feed_post(p_event_id uuid default null, p_workout_id uuid default null)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select private.require_uid() as id)
  select private.feed_post(me.id, e)
  from me
  join public.activity_events e on e.id = coalesce(p_event_id, (
    select x.id from public.activity_events x
    where x.actor_id = me.id and x.type = 'workout_completed' and x.payload ->> 'workoutId' = p_workout_id::text
    limit 1
  ))
  where private.can_see_event(me.id, e.id);
$$;

-- Takes one of my posts out of the feed. The session itself stays; its likes and comments go.
create or replace function public.delete_feed_post(p_event_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_uid();
begin
  delete from public.activity_events e where e.id = p_event_id and e.actor_id = v_me;
  if not found then
    perform private.raise_error('not_found', 'Esa publicación ya no está disponible');
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Like and reactions
-- ---------------------------------------------------------------------------

-- Sets (never toggles) my like, so a repeated or late call cannot undo it. Returns the social part.
create or replace function public.like_event(p_event_id uuid, p_like boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_uid();
begin
  if private.require_event(v_me, p_event_id) = v_me then
    perform private.raise_error('validation', 'Esta publicación es tuya');
  end if;
  if coalesce(p_like, false) then
    insert into public.activity_likes (event_id, user_id) values (p_event_id, v_me) on conflict do nothing;
  else
    delete from public.activity_likes l where l.event_id = p_event_id and l.user_id = v_me;
  end if;
  return private.event_social(v_me, p_event_id);
end;
$$;

-- The bytes of a `data:image/jpeg;base64,…` photo, checked to be a JPEG and small.
create or replace function private.jpeg_bytes(p_image text)
returns bytea
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_bytes bytea;
begin
  if char_length(p_image) <= 60000 and p_image ~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$' then
    begin
      v_bytes := decode(substr(p_image, 24), 'base64');
    exception when others then
      v_bytes := null;
    end;
  end if;
  if v_bytes is null or octet_length(v_bytes) not between 100 and 45000 or substring(v_bytes from 1 for 3) <> '\xffd8ff'::bytea then
    perform private.raise_error('validation', 'La foto no es válida');
  end if;
  return v_bytes;
end;
$$;

-- 30 photos a day per person, saved and instant together.
create or replace function private.require_photo_quota(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select count(*) from public.reaction_photos ph where ph.user_id = p_user and ph.created_at > now() - interval '1 day') >= 30 then
    perform private.raise_error('rate_limited', 'Has hecho muchas fotos hoy. Inténtalo mañana.');
  end if;
end;
$$;

-- My reaction to a post: a sticker, one of my saved photos (p_photo_id) or a photo taken now
-- (p_image). Everything null removes it. Returns the social part of the post.
create or replace function public.set_event_reaction(
  p_event_id uuid, p_sticker text default null, p_photo_id uuid default null, p_image text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_uid();
  v_sticker text := p_sticker;
  v_photo uuid;
begin
  if private.require_event(v_me, p_event_id) = v_me then
    perform private.raise_error('validation', 'Esta publicación es tuya');
  end if;
  if v_sticker is not null and v_sticker not in ('clap', 'fire', 'strong', 'rocket', 'laugh', 'crown') then
    perform private.raise_error('validation', 'Reacción no válida');
  end if;

  if p_image is not null then
    perform private.require_photo_quota(v_me);
    v_sticker := coalesce(v_sticker, 'clap');
    insert into public.reaction_photos (user_id, kind, sticker, image)
    values (v_me, 'instant', v_sticker, private.jpeg_bytes(p_image))
    returning id into v_photo;
  elsif p_photo_id is not null then
    select ph.id, ph.sticker into v_photo, v_sticker
    from public.reaction_photos ph
    where ph.id = p_photo_id and ph.user_id = v_me and ph.kind = 'saved' and ph.hidden_at is null;
    if v_photo is null then
      perform private.raise_error('not_found', 'Esa foto ya no existe');
    end if;
  end if;

  if v_sticker is null then
    delete from public.kudos k where k.event_id = p_event_id and k.user_id = v_me;
  else
    insert into public.kudos (event_id, user_id, sticker, photo_id) values (p_event_id, v_me, v_sticker, v_photo)
    on conflict (event_id, user_id) do update set sticker = excluded.sticker, photo_id = excluded.photo_id;
  end if;
  return private.event_social(v_me, p_event_id);
end;
$$;

-- Installed builds: a new sticker also drops the photo the reaction had.
create or replace function public.react_to_event(p_event_id uuid, p_sticker text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_uid();
  v_current text;
begin
  if p_sticker is not null and p_sticker not in ('clap', 'fire', 'strong', 'rocket', 'laugh', 'crown') then
    perform private.raise_error('validation', 'Reacción no válida');
  end if;
  if not private.can_see_event(v_me, p_event_id) then
    perform private.raise_error('not_found', 'Publicación no encontrada');
  end if;

  select k.sticker into v_current from public.kudos k where k.event_id = p_event_id and k.user_id = v_me;
  if p_sticker is null or v_current = p_sticker then
    delete from public.kudos k where k.event_id = p_event_id and k.user_id = v_me;
    return null;
  end if;
  -- The notification trigger fires on insert only: changing the sticker does not notify again.
  insert into public.kudos (event_id, user_id, sticker) values (p_event_id, v_me, p_sticker)
  on conflict (event_id, user_id) do update set sticker = excluded.sticker, photo_id = null;
  return p_sticker;
end;
$$;

-- An instant photo lives as long as its reaction. A reported one waits for its review.
create or replace function private.on_reaction_photo_dropped()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.photo_id is not null and (tg_op = 'DELETE' or new.photo_id is distinct from old.photo_id) then
    delete from public.reaction_photos ph where ph.id = old.photo_id and ph.kind = 'instant' and ph.hidden_at is null;
  end if;
  return null;
end;
$$;

drop trigger if exists kudos_photo_cleanup on public.kudos;
create trigger kudos_photo_cleanup
  after delete or update of photo_id on public.kudos
  for each row execute function private.on_reaction_photo_dropped();

-- ---------------------------------------------------------------------------
-- 6. My saved photos
-- ---------------------------------------------------------------------------
create or replace function private.photo_data_url(p_image bytea)
returns text
language sql
immutable
set search_path = ''
as $$
  select 'data:image/jpeg;base64,' || translate(encode(p_image, 'base64'), E'\n', '');
$$;

create or replace function public.my_reaction_photos()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select private.require_uid() as id)
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', ph.id, 'sticker', ph.sticker, 'image', private.photo_data_url(ph.image)
  ) order by ph.sticker), '[]'::jsonb)
  from me
  join public.reaction_photos ph on ph.user_id = me.id and ph.kind = 'saved' and ph.hidden_at is null;
$$;

-- Saves (or replaces) my photo of a sticker. The reactions that used the old one get the new one,
-- and the old one is really deleted.
create or replace function public.save_reaction_photo(p_sticker text, p_image text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_uid();
  v_old uuid;
  v_new uuid;
  v_events uuid[];
begin
  if p_sticker is null or p_sticker not in ('clap', 'fire', 'strong', 'rocket', 'laugh', 'crown') then
    perform private.raise_error('validation', 'Reacción no válida');
  end if;
  perform private.require_photo_quota(v_me);

  select ph.id into v_old from public.reaction_photos ph
  where ph.user_id = v_me and ph.sticker = p_sticker and ph.kind = 'saved' and ph.hidden_at is null
  for update;
  if v_old is not null then
    select array_agg(k.event_id) into v_events from public.kudos k where k.photo_id = v_old;
    delete from public.reaction_photos ph where ph.id = v_old;
  end if;
  insert into public.reaction_photos (user_id, kind, sticker, image)
  values (v_me, 'saved', p_sticker, private.jpeg_bytes(p_image))
  returning id into v_new;
  update public.kudos k set photo_id = v_new where k.user_id = v_me and k.event_id = any (v_events);
  return v_new;
end;
$$;

-- Deletes one of my saved photos: the reactions that used it keep their sticker.
create or replace function public.delete_reaction_photo(p_photo_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_uid();
begin
  delete from public.reaction_photos ph where ph.id = p_photo_id and ph.user_id = v_me and ph.hidden_at is null;
  if not found then
    perform private.raise_error('not_found', 'Esa foto ya no existe');
  end if;
end;
$$;

-- One photo as a data URL. Null when the caller may not see it.
create or replace function public.get_reaction_photo(p_photo_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select private.require_uid() as id)
  select private.photo_data_url(ph.image)
  from me
  join public.reaction_photos ph on ph.id = p_photo_id
  where private.can_see_photo(me.id, ph);
$$;

-- Instant photos are kept 30 days; a reported one, at most the same.
create or replace function private.purge_reaction_photos()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  delete from public.reaction_photos ph
  where (ph.kind = 'instant' and ph.created_at < now() - interval '30 days')
    or ph.hidden_at < now() - interval '30 days';
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. Comments
-- ---------------------------------------------------------------------------
create or replace function private.comment_json(p_viewer uuid, c public.activity_comments)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', c.id,
    'eventId', c.event_id,
    'userId', c.user_id,
    'displayName', private.display_name_of(c.user_id),
    'body', c.body,
    'createdAt', c.created_at,
    'likes', (select count(*) from public.activity_comment_likes l where l.comment_id = c.id),
    'liked', exists (select 1 from public.activity_comment_likes l where l.comment_id = c.id and l.user_id = p_viewer),
    'canDelete', c.user_id = p_viewer or exists (
      select 1 from public.activity_events e where e.id = c.event_id and e.actor_id = p_viewer
    )
  );
$$;

create or replace function public.list_event_comments(p_event_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_uid();
  v_author uuid := private.require_event(v_me, p_event_id);
begin
  return coalesce((
    select jsonb_agg(private.comment_json(v_me, c) order by c.created_at, c.id)
    from public.activity_comments c
    where c.event_id = p_event_id
      and not private.is_blocked(c.user_id, v_me) and not private.is_blocked(c.user_id, v_author)
  ), '[]'::jsonb);
end;
$$;

-- How a notification names a post: «tu entreno», «su entreno» (the author speaking) or «el entreno de Nico».
create or replace function private.post_noun(p_type text, p_whose text, p_owner text default null)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_type in ('joint_confirmed', 'joint_completed') then 'vuestra quedada'
    when p_owner is not null then case p_type when 'workout_completed' then 'el entreno de ' when 'race_added' then 'la carrera de ' else 'la actividad de ' end || p_owner
    else p_whose || case p_type when 'workout_completed' then ' entreno' when 'race_added' then ' carrera' else ' actividad' end
  end;
$$;

-- At most 5 comments a minute per person and 300 per post. The author, whoever trained with them and
-- whoever already commented hear about it, as long as they can still see the post.
create or replace function public.add_event_comment(p_event_id uuid, p_body text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_uid();
  v_author uuid := private.require_event(v_me, p_event_id);
  v_body text := private.trim_text(coalesce(p_body, ''));
  e public.activity_events%rowtype;
  c public.activity_comments%rowtype;
begin
  if v_body = '' then
    perform private.raise_error('validation', 'Escribe un comentario');
  end if;
  if char_length(v_body) > 500 then
    perform private.raise_error('validation', 'Comentario demasiado largo (máximo 500 caracteres)');
  end if;
  if (select count(*) from public.activity_comments x where x.user_id = v_me and x.created_at > now() - interval '1 minute') >= 5 then
    perform private.raise_error('rate_limited', 'Vas muy rápido: espera un momento antes de comentar otra vez.');
  end if;
  if (select count(*) from public.activity_comments x where x.event_id = p_event_id) >= 300 then
    perform private.raise_error('conflict', 'Esta publicación ya tiene demasiados comentarios');
  end if;

  insert into public.activity_comments (event_id, user_id, body) values (p_event_id, v_me, v_body) returning * into c;

  select * into e from public.activity_events where id = p_event_id;
  -- Type 'joint_comment' (any comment): installed builds know it and open Juntos; this one opens the post by eventId.
  insert into public.notifications (user_id, type, title, body, data)
  select r.id, 'joint_comment',
    left(format('%s ha comentado %s', private.display_name_of(v_me), case
      when r.id = v_author then private.post_noun(e.type, 'tu')
      when v_me = v_author then private.post_noun(e.type, 'su')
      else private.post_noun(e.type, null, private.display_name_of(v_author))
    end), 120),
    v_body,
    jsonb_build_object('url', '/together', 'eventId', e.id, 'fromUserId', v_me)
  from (
    select v_author as id
    union
    select x.user_id from public.activity_comments x where x.event_id = e.id
    union
    select sp.user_id from public.joint_session_participants sp
    where e.type = 'joint_completed' and sp.session_id = private.try_uuid(e.payload ->> 'jointSessionId') and sp.status = 'accepted'
  ) r
  where r.id <> v_me and not private.is_blocked(r.id, v_me) and private.can_see_event(r.id, e.id);

  return private.comment_json(v_me, c);
end;
$$;

-- My own comment, or any on my own post.
create or replace function public.delete_event_comment(p_comment_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_uid();
begin
  delete from public.activity_comments c
  where c.id = p_comment_id
    and (c.user_id = v_me or exists (select 1 from public.activity_events e where e.id = c.event_id and e.actor_id = v_me));
  if not found then
    perform private.raise_error('not_found', 'Ese comentario ya no existe');
  end if;
end;
$$;

create or replace function public.like_event_comment(p_comment_id uuid, p_like boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_uid();
  v_event uuid;
begin
  select c.event_id into v_event from public.activity_comments c where c.id = p_comment_id;
  if v_event is null or not private.can_see_event(v_me, v_event) then
    perform private.raise_error('not_found', 'Ese comentario ya no existe');
  end if;
  if coalesce(p_like, false) then
    insert into public.activity_comment_likes (comment_id, user_id) values (p_comment_id, v_me) on conflict do nothing;
  else
    delete from public.activity_comment_likes l where l.comment_id = p_comment_id and l.user_id = v_me;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. Muted friends
-- ---------------------------------------------------------------------------
create or replace function public.set_friend_muted(p_user uuid, p_muted boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_uid();
begin
  if coalesce(p_muted, false) then
    if not private.are_friends(v_me, p_user) then
      perform private.raise_error('not_found', 'No encontramos a esa persona entre tus amigos');
    end if;
    insert into public.feed_mutes (user_id, muted_id) values (v_me, p_user) on conflict do nothing;
  else
    delete from public.feed_mutes m where m.user_id = v_me and m.muted_id = p_user;
  end if;
end;
$$;

create or replace function public.list_muted_friends()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select private.require_uid() as id)
  select coalesce(jsonb_agg(m.muted_id), '[]'::jsonb)
  from me
  join public.feed_mutes m on m.user_id = me.id;
$$;

-- ---------------------------------------------------------------------------
-- 9. Reports
-- ---------------------------------------------------------------------------
alter table public.user_reports drop constraint if exists user_reports_context_check;
alter table public.user_reports add constraint user_reports_context_check
  check (context in ('profile', 'request', 'comment', 'post', 'post_comment', 'photo'));

create or replace function public.report_user(
  p_user uuid, p_reason text, p_context text, p_target uuid default null, p_details text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_uid();
  v_details text := nullif(btrim(coalesce(p_details, '')), '');
begin
  if p_user is null or not exists (select 1 from public.profiles p where p.id = p_user) then
    perform private.raise_error('not_found', 'No encontramos a esa persona');
  end if;
  if p_user = v_me then
    perform private.raise_error('validation', 'No puedes denunciarte a ti mismo');
  end if;
  if p_reason is null or p_reason not in ('spam', 'harassment', 'inappropriate', 'other') then
    perform private.raise_error('validation', 'Elige un motivo');
  end if;
  if p_context is null or p_context not in ('profile', 'request', 'comment', 'post', 'post_comment', 'photo') then
    perform private.raise_error('validation', 'Denuncia no válida');
  end if;
  if v_details is not null and char_length(v_details) > 500 then
    perform private.raise_error('validation', 'Máximo 500 caracteres');
  end if;
  if (select count(*) from public.user_reports r
      where r.reporter_id = v_me and r.created_at > now() - interval '1 day') >= 20 then
    perform private.raise_error('rate_limited', 'Has enviado muchas denuncias hoy. Inténtalo mañana.');
  end if;

  -- A reported photo disappears for everyone right away: only someone who can see it can do that.
  if p_context = 'photo' then
    update public.reaction_photos ph set hidden_at = now()
    where ph.id = p_target and ph.user_id = p_user and private.can_see_photo(v_me, ph);
    if not found then
      perform private.raise_error('not_found', 'Esa foto ya no existe');
    end if;
  end if;

  -- The words are kept with the report, in case their author deletes them before the review.
  if p_context = 'post_comment' and v_details is null then
    select left(c.body, 500) into v_details from public.activity_comments c where c.id = p_target and c.user_id = p_user;
  end if;

  insert into public.user_reports (reporter_id, reported_id, reason, context, target_id, details)
  values (v_me, p_user, p_reason, p_context, p_target, v_details);
end;
$$;

-- ---------------------------------------------------------------------------
-- 10. Notifications of likes and reactions: one a day per person and post, whichever comes first
-- ---------------------------------------------------------------------------
create or replace function private.notify_reaction(p_event uuid, p_from uuid, p_title text, p_mark text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  e public.activity_events%rowtype;
begin
  select * into e from public.activity_events where id = p_event;
  if e.id is null or e.actor_id = p_from or exists (
    select 1 from public.notifications n
    where n.user_id = e.actor_id and n.type = 'kudos'
      and n.data ->> 'eventId' = e.id::text and n.data ->> 'fromUserId' = p_from::text
      and n.created_at > now() - interval '1 day'
  ) then
    return;
  end if;
  perform private.notify(
    e.actor_id, 'kudos', format(p_title, private.display_name_of(p_from), private.post_noun(e.type, 'tu')),
    concat_ws(' ', p_mark, coalesce(e.payload ->> 'title', e.payload ->> 'name')),
    jsonb_build_object('url', '/together', 'eventId', e.id, 'fromUserId', p_from)
  );
end;
$$;

create or replace function private.on_like_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.notify_reaction(new.event_id, new.user_id, 'A %s le gusta %s', null);
  return null;
end;
$$;

drop trigger if exists activity_likes_notify on public.activity_likes;
create trigger activity_likes_notify
  after insert on public.activity_likes
  for each row execute function private.on_like_insert();

create or replace function private.on_kudos_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.notify_reaction(
    new.event_id, new.user_id,
    case when new.photo_id is null then '%s ha reaccionado a %s' else '%s ha reaccionado con una foto a %s' end,
    -- An instant photo has no sticker of its own.
    case when not exists (select 1 from public.reaction_photos ph where ph.id = new.photo_id and ph.kind = 'instant') then
      case new.sticker when 'clap' then '👏' when 'fire' then '🔥' when 'strong' then '💪' when 'rocket' then '🚀' when 'laugh' then '😂' when 'crown' then '👑' end
    end
  );
  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- 11. Privileges: RPCs for signed-in athletes, helpers for the server only
-- ---------------------------------------------------------------------------
revoke all on function
  private.can_see_event(uuid, uuid),
  private.require_event(uuid, uuid),
  private.can_see_photo(uuid, public.reaction_photos),
  private.event_social(uuid, uuid),
  private.live_numbers(jsonb),
  private.feed_post(uuid, public.activity_events),
  private.jpeg_bytes(text),
  private.require_photo_quota(uuid),
  private.on_reaction_photo_dropped(),
  private.photo_data_url(bytea),
  private.purge_reaction_photos(),
  private.comment_json(uuid, public.activity_comments),
  private.post_noun(text, text, text),
  private.notify_reaction(uuid, uuid, text, text),
  private.on_like_insert()
from public, anon, authenticated;

revoke all on function
  public.feed_page(timestamptz, uuid, int, text),
  public.get_feed_post(uuid, uuid),
  public.delete_feed_post(uuid),
  public.like_event(uuid, boolean),
  public.set_event_reaction(uuid, text, uuid, text),
  public.my_reaction_photos(),
  public.save_reaction_photo(text, text),
  public.delete_reaction_photo(uuid),
  public.get_reaction_photo(uuid),
  public.list_event_comments(uuid),
  public.add_event_comment(uuid, text),
  public.delete_event_comment(uuid),
  public.like_event_comment(uuid, boolean),
  public.set_friend_muted(uuid, boolean),
  public.list_muted_friends()
from public, anon;

grant execute on function
  public.feed_page(timestamptz, uuid, int, text),
  public.get_feed_post(uuid, uuid),
  public.delete_feed_post(uuid),
  public.like_event(uuid, boolean),
  public.set_event_reaction(uuid, text, uuid, text),
  public.my_reaction_photos(),
  public.save_reaction_photo(text, text),
  public.delete_reaction_photo(uuid),
  public.get_reaction_photo(uuid),
  public.list_event_comments(uuid),
  public.add_event_comment(uuid, text),
  public.delete_event_comment(uuid),
  public.like_event_comment(uuid, boolean),
  public.set_friend_muted(uuid, boolean),
  public.list_muted_friends()
to authenticated, service_role;
