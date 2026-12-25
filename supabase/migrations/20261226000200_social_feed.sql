-- RoadTo: the social feed (docs/ARCHITECTURE.md §38).
--
-- 1. activity_likes: the like, apart from the reaction. `kudos` stays as the reactions table, so the
--    builds already installed (list_feed, toggle_kudos, react_to_event) keep working.
-- 2. feed_photos: «saved» = my face for one sticker, reused until replaced; «instant» = a face taken
--    for one reaction; «post» = the photo of a session. The last two are gone after 30 days. A photo
--    is only ever served to friends of whoever took it; everyone else sees the sticker, or nothing.
-- 3. activity_comments + activity_comment_likes: comments on any post of the feed.
-- 4. What each one decides: feed_mutes (whose posts I do not want), post_mutes (stop telling me about
--    this post), feed_prefs (sports of mine that are not posted by themselves).
-- 5. Moderation: reports reach posts, comments and photos; a reported photo is hidden at once, for
--    everybody, until it is reviewed, and what a report points at is kept with it; slurs are refused
--    before they are posted.
-- 6. feed_page(): the feed in pages, with the map, the photos, the likes, the reactions and the last
--    comment; who trained together shares one post. get_feed_post(): the same for a single post.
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

-- shortcut: the photos live in Postgres (a face is about 20 KB, a session photo about 120 KB) and most
-- last 30 days, so there is no bucket to keep in step; move them to Storage when the table passes 200 MB.
create table if not exists public.feed_photos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('saved', 'instant', 'post')),
  sticker text check (sticker in ('clap', 'fire', 'strong', 'rocket', 'laugh', 'crown')),
  event_id uuid references public.activity_events (id) on delete set null,
  image bytea not null check (
    substring(image from 1 for 3) = '\xffd8ff'::bytea
    and octet_length(image) between 100 and case kind when 'post' then 200000 else 45000 end
  ),
  created_at timestamptz not null default now(),
  -- Reported: hidden for everyone until reviewed (null it to restore, delete the row to remove it).
  hidden_at timestamptz,
  -- The photo of a session belongs to a post; a face, to a sticker.
  check ((kind = 'post') = (sticker is null)),
  check (kind = 'post' or event_id is null)
);
create unique index if not exists feed_photos_saved_idx on public.feed_photos (user_id, sticker)
  where kind = 'saved' and hidden_at is null;
create unique index if not exists feed_photos_post_idx on public.feed_photos (event_id, user_id)
  where kind = 'post' and hidden_at is null;
create index if not exists feed_photos_event_idx on public.feed_photos (event_id) where event_id is not null;
create index if not exists feed_photos_user_idx on public.feed_photos (user_id, created_at);

alter table public.kudos add column if not exists photo_id uuid references public.feed_photos (id) on delete set null;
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

create table if not exists public.post_mutes (
  user_id uuid not null references public.profiles (id) on delete cascade,
  event_id uuid not null references public.activity_events (id) on delete cascade,
  primary key (user_id, event_id)
);
create index if not exists post_mutes_event_idx on public.post_mutes (event_id);

create table if not exists public.feed_prefs (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  hidden_sports text[] not null default '{}'
);

-- What each one has posted today. Apart from the rows themselves, so that deleting them does not reset a limit.
create table if not exists public.feed_usage (
  user_id uuid not null references public.profiles (id) on delete cascade,
  what text not null,
  day date not null default current_date,
  used int not null default 1,
  primary key (user_id, what, day)
);

-- What was reported, as it was at that moment (the words of a comment; the text and photos of a post).
alter table public.user_reports add column if not exists evidence jsonb;
create index if not exists user_reports_target_idx on public.user_reports (target_id);

-- The posts of one quedada (feed_page joins them).
create index if not exists activity_events_joint_idx on public.activity_events ((payload ->> 'jointSessionId'))
  where payload ? 'jointSessionId';

do $$
declare
  t text;
begin
  foreach t in array array['activity_likes', 'feed_photos', 'activity_comments', 'activity_comment_likes', 'feed_mutes', 'post_mutes', 'feed_prefs', 'feed_usage'] loop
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

-- Whose post it is: its author and, in a shared one, everyone who trained.
create or replace function private.post_people(p_event uuid)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select e.actor_id from public.activity_events e where e.id = p_event
  union
  select sp.user_id
  from public.activity_events e
  join public.joint_session_participants sp
    on sp.session_id = private.try_uuid(e.payload ->> 'jointSessionId') and sp.status = 'accepted'
  where e.id = p_event and e.type = 'joint_completed';
$$;

-- Whether the map of a session may come out: one track gives away where everyone in a quedada was, so
-- all of them have to share everything. Whoever declined counts too: they may have said so after going.
-- True for a session that was not a quedada, false for one whose quedada is gone.
create or replace function private.joint_shares_route(p_payload jsonb)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_payload ->> 'jointSessionId' is null or (
    exists (select 1 from public.joint_sessions s where s.id = private.try_uuid(p_payload ->> 'jointSessionId'))
    and not exists (
      select 1
      from public.joint_session_participants sp
      join public.profiles p on p.id = sp.user_id
      where sp.session_id = private.try_uuid(p_payload ->> 'jointSessionId') and sp.status <> 'pending' and p.visibility <> 'full'
    )
  );
$$;

-- A photo is only for whoever took it and their friends, never once hidden or expired, nor for who
-- reported it. The photo of a session, besides, only for who sees its post. By id: a whole row would read its bytes.
create or replace function private.can_see_photo(p_viewer uuid, p_photo uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.feed_photos ph
    where ph.id = p_photo
      and ph.hidden_at is null
      and (ph.kind = 'saved' or ph.created_at > now() - interval '30 days')
      and (ph.user_id = p_viewer or private.are_friends(ph.user_id, p_viewer))
      and (ph.kind <> 'post' or private.can_see_event(p_viewer, ph.event_id))
      and not exists (
        select 1 from public.user_reports r where r.reporter_id = p_viewer and r.context = 'photo' and r.target_id = ph.id
      )
  );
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
      case when private.can_see_photo(p_viewer, ph.id) then ph.id end as photo_id, ph.kind
    from author a
    join public.kudos k on k.event_id = p_event
    join public.profiles p on p.id = k.user_id
    left join public.feed_photos ph on ph.id = k.photo_id
    where not private.is_blocked(k.user_id, p_viewer) and not private.is_blocked(k.user_id, a.id)
  ),
  comments as (
    select c.id, c.user_id, c.created_at, c.body, p.display_name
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
      select jsonb_build_object('userId', x.user_id, 'displayName', x.display_name, 'body', x.body)
      from comments x order by x.created_at desc, x.id desc limit 1
    ),
    'muted', exists (select 1 from public.post_mutes m where m.event_id = p_event and m.user_id = p_viewer)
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
-- on my own posts: the feed shows me what my friends see. After a quedada, only by joint_shares_route.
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
    'route', case when e.actor_id = p_viewer or (v.is_full and private.joint_shares_route(e.payload)) then r.shared_polyline end,
    'sessions', case when e.type = 'joint_completed' then coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'eventId', m.id, 'userId', m.actor_id, 'displayName', mp.display_name, 'workoutId', mw.id, 'sport', mw.sport,
          'score', private.feed_payload(p_viewer, m.actor_id, m.type, m.payload, mp.visibility) -> 'score',
          'route', case when g.all_full then mr.shared_polyline end
        ) || private.live_numbers(mw.completed)
        order by mp.display_name, m.id
      )
      from public.activity_events m
      join public.profiles mp on mp.id = m.actor_id
      join public.workouts mw on mw.id = private.try_uuid(m.payload ->> 'workoutId') and mw.user_id = m.actor_id and mw.status = 'completed'
      left join public.workout_routes mr on mr.workout_id = mw.id
      cross join (select private.joint_shares_route(e.payload) as all_full) g
      where m.type = 'workout_completed' and m.payload ? 'jointSessionId' and m.payload ->> 'jointSessionId' = e.payload ->> 'jointSessionId'
        and private.can_see_event(p_viewer, m.id)
    ), '[]'::jsonb) end,
    'photos', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', ph.id, 'userId', ph.user_id, 'displayName', private.display_name_of(ph.user_id)
      ) order by ph.created_at)
      from public.feed_photos ph
      where ph.event_id = e.id and private.can_see_photo(p_viewer, ph.id)
    ), '[]'::jsonb),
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
        where j.type = 'joint_completed' and j.payload ? 'jointSessionId' and j.payload ->> 'jointSessionId' = e.payload ->> 'jointSessionId'
          and j.actor_id in (select user_id from circle)
      ))
    order by e.created_at desc, e.id desc
    limit greatest(1, least(coalesce(p_limit, 15), 30))
  )
  select coalesce(jsonb_agg(private.feed_post(me.id, page.event) order by page.created_at desc, page.id desc), '[]'::jsonb)
  from me, page;
$$;

-- One post: by its id, by one of my own sessions (the shared one after a quedada), or a race's. Null when there is none the caller may see.
create or replace function public.get_feed_post(
  p_event_id uuid default null, p_workout_id uuid default null, p_race_id uuid default null
)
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
    where (x.actor_id = me.id and x.type = 'workout_completed' and x.payload ->> 'workoutId' = p_workout_id::text)
      or (x.type = 'joint_completed' and x.payload ? 'jointSessionId' and private.can_see_event(me.id, x.id)
        and x.payload ->> 'jointSessionId' = (
          select w.joint_session_id::text from public.workouts w where w.id = p_workout_id and w.user_id = me.id and w.status = 'completed'
        ))
      or (x.actor_id = (select r.user_id from public.races r where r.id = p_race_id)
        and x.type = 'race_added' and x.payload ->> 'raceId' = p_race_id::text)
    order by x.type = 'joint_completed' desc, x.created_at desc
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

-- The photos of a post go with it; a reported one waits for its review.
create or replace function private.on_activity_event_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.feed_photos ph where ph.event_id = old.id and ph.hidden_at is null;
  return old;
end;
$$;

drop trigger if exists activity_events_photos on public.activity_events;
create trigger activity_events_photos
  before delete on public.activity_events
  for each row execute function private.on_activity_event_delete();

-- A photo with an open report is not deleted by its owner, nor with its post: it is hidden until the
-- review. Deleting a hidden one (the review itself, the purge) or a whole account does delete it.
create or replace function private.photo_under_review(p_photo uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.user_reports r
    where r.reviewed_at is null and ((r.context = 'photo' and r.target_id = p_photo) or r.evidence -> 'photoIds' ? p_photo::text)
  );
$$;

create or replace function private.on_feed_photo_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.hidden_at is null and private.photo_under_review(old.id)
    and exists (select 1 from public.profiles p where p.id = old.user_id) then
    update public.feed_photos ph set hidden_at = now() where ph.id = old.id;
    return null;
  end if;
  return old;
end;
$$;

drop trigger if exists feed_photos_keep_reported on public.feed_photos;
create trigger feed_photos_keep_reported
  before delete on public.feed_photos
  for each row execute function private.on_feed_photo_delete();

-- When a friendship ends, what each one left on the other's posts goes: neither could reach it any more.
create or replace function private.on_friendship_end()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pair uuid[] := array[old.requester_id, old.addressee_id];
  v_posts uuid[];
begin
  if old.status <> 'accepted' or (tg_op = 'UPDATE' and new.status = 'accepted') then
    return null;
  end if;
  for i in 1..2 loop
    select array_agg(e.id) into v_posts from public.activity_events e where e.actor_id = v_pair[i];
    delete from public.activity_likes x where x.user_id = v_pair[3 - i] and x.event_id = any (v_posts);
    delete from public.kudos x where x.user_id = v_pair[3 - i] and x.event_id = any (v_posts);
    delete from public.activity_comments x where x.user_id = v_pair[3 - i] and x.event_id = any (v_posts);
    delete from public.feed_photos x where x.user_id = v_pair[3 - i] and x.event_id = any (v_posts) and x.hidden_at is null;
  end loop;
  return null;
end;
$$;

drop trigger if exists friendships_end on public.friendships;
create trigger friendships_end
  after delete or update of status on public.friendships
  for each row execute function private.on_friendship_end();

-- Slurs against a group of people, and telling someone to kill themselves (App Store guideline 1.2: a
-- filter before posting). Everyday swearing between friends is not in the list.
-- shortcut: a word list, so it misses what is spelled on purpose to dodge it; reports cover the rest.
create or replace function private.is_offensive(p_text text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(translate(lower(p_text), 'áéíóúàèìòùäëïöü', 'aeiouaeiouaeiou') ~ (
    '\m(maricon(es|a|as)?|bujarras?|travelos?|sudacas?|negratas?|moros? de mierda|negros? de mierda|gitanos? de mierda'
    || '|mongolic[oa]s?|mongol[oa]s?|subnormal(es)?|suicidate|matate'
    || '|n[i1]gg(er|a)s?|fag(got)?s?|trann(y|ies)|retards?|chinks?|spics?|kys|kill yourself)\M'
  ), false);
$$;

-- Sports I keep out of the feed: their sessions are not posted by themselves, nor the quedada I
-- organised. A title that would not pass as a comment is not posted: the session keeps it.
create or replace function private.on_activity_event_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Depth 2 = the trigger on workouts is posting; publish_workout() inserts directly and always goes through.
  if tg_op = 'INSERT' and new.type in ('workout_completed', 'joint_completed') and pg_catalog.pg_trigger_depth() > 1 and exists (
    select 1 from public.feed_prefs f where f.user_id = new.actor_id and new.payload ->> 'sport' = any (f.hidden_sports)
  ) then
    return null;
  end if;
  if private.is_offensive(new.payload ->> 'title') then
    new.payload := new.payload - 'title';
  end if;
  if private.is_offensive(new.payload ->> 'name') then
    new.payload := new.payload - 'name';
  end if;
  return new;
end;
$$;

drop trigger if exists activity_events_hidden_sports on public.activity_events;
create trigger activity_events_hidden_sports
  before insert or update of payload on public.activity_events
  for each row execute function private.on_activity_event_write();

create or replace function public.my_hidden_sports()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select private.require_uid() as id)
  select to_jsonb(coalesce((select f.hidden_sports from public.feed_prefs f where f.user_id = me.id), '{}'::text[])) from me;
$$;

create or replace function public.set_hidden_sports(p_sports text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_uid();
begin
  if p_sports is null or not p_sports <@ array['swim', 'bike', 'run', 'brick', 'strength', 'mobility', 'other'] then
    perform private.raise_error('validation', 'Deporte no válido');
  end if;
  insert into public.feed_prefs (user_id, hidden_sports) values (v_me, p_sports)
  on conflict (user_id) do update set hidden_sports = excluded.hidden_sports;
end;
$$;

-- Posts one of my completed sessions that is not in the feed (hidden sport, or a post I had removed).
create or replace function public.publish_workout(p_workout_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_uid();
  v_visibility text;
  w public.workouts%rowtype;
begin
  -- Locked: two taps must not post it twice.
  select * into w from public.workouts x
  where x.id = p_workout_id and x.user_id = v_me and x.status = 'completed' and x.sport <> 'rest'
  for update;
  if w.id is null then
    perform private.raise_error('not_found', 'Ese entreno ya no está disponible');
  end if;
  select p.visibility into v_visibility from public.profiles p where p.id = v_me;
  if v_visibility = 'busy' then
    perform private.raise_error('validation', 'Has elegido que tus amigos no vean tus entrenos');
  end if;
  if not exists (
    select 1 from public.activity_events e
    where e.actor_id = v_me and e.type = 'workout_completed' and e.payload ->> 'workoutId' = w.id::text
  ) then
    insert into public.activity_events (actor_id, type, payload)
    values (v_me, 'workout_completed', jsonb_strip_nulls(jsonb_build_object(
      'workoutId', w.id,
      'sport', w.sport,
      'title', case when v_visibility = 'full' then w.title end,
      'date', w.date,
      'durationMin', coalesce(round(private.jsonb_number(w.completed -> 'durationMin'))::int, w.duration_min),
      'distanceM', coalesce(round(private.jsonb_number(w.completed -> 'distanceM'))::int, w.distance_m),
      'jointSessionId', w.joint_session_id
    )));
  end if;
  return public.get_feed_post(null, w.id);
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Like and reactions
-- ---------------------------------------------------------------------------

-- The post, when I may like or react to it: any but my own, and a shared one also when I trained in it.
create or replace function private.require_reactable(p_viewer uuid, p_event uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if private.require_event(p_viewer, p_event) = p_viewer
    and (select e.type from public.activity_events e where e.id = p_event) <> 'joint_completed' then
    perform private.raise_error('validation', 'Esta publicación es tuya');
  end if;
end;
$$;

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
  perform private.require_reactable(v_me, p_event_id);
  if coalesce(p_like, false) then
    insert into public.activity_likes (event_id, user_id) values (p_event_id, v_me) on conflict do nothing;
  else
    delete from public.activity_likes l where l.event_id = p_event_id and l.user_id = v_me;
  end if;
  return private.event_social(v_me, p_event_id);
end;
$$;

-- The longest side a JPEG declares in its header; null when it has no valid one.
create or replace function private.jpeg_side(p_bytes bytea)
returns int
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_pos int := 2;
  v_marker int;
  v_height int;
  v_width int;
begin
  for i in 1..100 loop
    exit when v_pos + 9 > octet_length(p_bytes) or get_byte(p_bytes, v_pos) <> 255;
    v_marker := get_byte(p_bytes, v_pos + 1);
    if v_marker between 192 and 207 and v_marker not in (196, 200, 204) then
      v_height := get_byte(p_bytes, v_pos + 5) * 256 + get_byte(p_bytes, v_pos + 6);
      v_width := get_byte(p_bytes, v_pos + 7) * 256 + get_byte(p_bytes, v_pos + 8);
      return case when least(v_height, v_width) > 0 then greatest(v_height, v_width) end;
    end if;
    -- The image itself, or a marker without a length: not what a camera or our own app writes before the size.
    exit when v_marker < 192 or v_marker = 255 or v_marker between 208 and 218;
    v_pos := v_pos + 2 + get_byte(p_bytes, v_pos + 2) * 256 + get_byte(p_bytes, v_pos + 3);
  end loop;
  return null;
end;
$$;

-- The bytes of a `data:image/jpeg;base64,…` photo, checked to be a JPEG of `p_max` bytes and `p_side`
-- pixels at most: a small file can declare a size that would fill a phone's memory.
create or replace function private.jpeg_bytes(p_image text, p_max int default 45000, p_side int default 400)
returns bytea
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_bytes bytea;
begin
  if char_length(p_image) <= p_max * 4 / 3 + 30 and p_image ~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$' then
    begin
      v_bytes := decode(substr(p_image, 24), 'base64');
    exception when others then
      v_bytes := null;
    end;
  end if;
  if v_bytes is null or octet_length(v_bytes) not between 100 and p_max or substring(v_bytes from 1 for 3) <> '\xffd8ff'::bytea
    or coalesce(private.jpeg_side(v_bytes), p_side + 1) > p_side then
    perform private.raise_error('validation', 'La foto no es válida');
  end if;
  return v_bytes;
end;
$$;

-- One more of something today, or 'rate_limited' past p_limit (the count goes back with the failed call).
create or replace function private.count_today(p_user uuid, p_what text, p_limit int, p_message text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_used int;
begin
  insert into public.feed_usage as u (user_id, what) values (p_user, p_what)
  on conflict (user_id, what, day) do update set used = u.used + 1
  returning u.used into v_used;
  if v_used > p_limit then
    perform private.raise_error('rate_limited', p_message);
  end if;
end;
$$;

-- 30 faces and 10 photos of sessions a day per person, and 20 MB in all.
create or replace function private.require_photo_quota(p_user uuid, p_what text default 'face')
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.count_today(p_user, p_what, case p_what when 'post' then 10 else 30 end, 'Has subido muchas fotos hoy. Inténtalo mañana.');
  if (select sum(octet_length(ph.image)) from public.feed_photos ph where ph.user_id = p_user) > 20000000 then
    perform private.raise_error('rate_limited', 'Tienes demasiadas fotos. Quita alguna de tus entrenos.');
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
  perform private.require_reactable(v_me, p_event_id);
  if v_sticker is not null and v_sticker not in ('clap', 'fire', 'strong', 'rocket', 'laugh', 'crown') then
    perform private.raise_error('validation', 'Reacción no válida');
  end if;

  if p_image is not null then
    perform private.require_photo_quota(v_me);
    v_sticker := coalesce(v_sticker, 'clap');
    insert into public.feed_photos (user_id, kind, sticker, image)
    values (v_me, 'instant', v_sticker, private.jpeg_bytes(p_image))
    returning id into v_photo;
  elsif p_photo_id is not null then
    select ph.id, ph.sticker into v_photo, v_sticker
    from public.feed_photos ph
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

-- The author takes someone's reaction off their post, and anybody their own.
create or replace function public.delete_post_reaction(p_event_id uuid, p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_uid();
begin
  if private.require_event(v_me, p_event_id) <> v_me and p_user_id <> v_me then
    perform private.raise_error('forbidden', 'Solo puedes quitar reacciones de tus publicaciones');
  end if;
  delete from public.kudos k where k.event_id = p_event_id and k.user_id = p_user_id;
  return private.event_social(v_me, p_event_id);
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
    delete from public.feed_photos ph where ph.id = old.photo_id and ph.kind = 'instant' and ph.hidden_at is null;
  end if;
  return null;
end;
$$;

drop trigger if exists kudos_photo_cleanup on public.kudos;
create trigger kudos_photo_cleanup
  after delete or update of photo_id on public.kudos
  for each row execute function private.on_reaction_photo_dropped();

-- ---------------------------------------------------------------------------
-- 6. Photos: my saved faces and the photo of a session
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
  join public.feed_photos ph on ph.user_id = me.id and ph.kind = 'saved' and ph.hidden_at is null;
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

  select ph.id into v_old from public.feed_photos ph
  where ph.user_id = v_me and ph.sticker = p_sticker and ph.kind = 'saved' and ph.hidden_at is null
  for update;
  if v_old is not null then
    select array_agg(k.event_id) into v_events from public.kudos k where k.photo_id = v_old;
    delete from public.feed_photos ph where ph.id = v_old;
  end if;
  insert into public.feed_photos (user_id, kind, sticker, image)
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
  if not exists (select 1 from public.feed_photos ph where ph.id = p_photo_id and ph.user_id = v_me and ph.hidden_at is null) then
    perform private.raise_error('not_found', 'Esa foto ya no existe');
  end if;
  -- With an open report it is hidden instead (on_feed_photo_delete), and then no row counts as deleted.
  delete from public.feed_photos ph where ph.id = p_photo_id;
end;
$$;

-- My photo of a post of mine, or of a shared one I trained in. Null removes it.
create or replace function public.set_post_photo(p_event_id uuid, p_image text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_uid();
begin
  perform private.require_event(v_me, p_event_id);
  if not exists (select 1 from private.post_people(p_event_id) x (id) where x.id = v_me) then
    perform private.raise_error('forbidden', 'Solo puedes poner fotos en tus publicaciones');
  end if;
  if p_image is not null then
    perform private.require_photo_quota(v_me, 'post');
  end if;
  delete from public.feed_photos ph where ph.event_id = p_event_id and ph.user_id = v_me and ph.hidden_at is null;
  if p_image is not null then
    insert into public.feed_photos (user_id, kind, event_id, image)
    values (v_me, 'post', p_event_id, private.jpeg_bytes(p_image, 200000, 1100));
  end if;
end;
$$;

-- One photo as a data URL. Null when the caller may not see it.
create or replace function public.get_feed_photo(p_photo_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select private.require_uid() as id)
  select private.photo_data_url(ph.image)
  from me
  join public.feed_photos ph on ph.id = p_photo_id
  where private.can_see_photo(me.id, ph.id);
$$;

-- All but the saved ones are kept 30 days, and a hidden one 30 days more, never before its review.
create or replace function private.purge_feed_photos()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  delete from public.feed_photos ph
  where ((ph.kind <> 'saved' and ph.hidden_at is null and ph.created_at < now() - interval '30 days')
      or ph.hidden_at < now() - interval '30 days')
    and not private.photo_under_review(ph.id);
  get diagnostics v_count = row_count;
  delete from public.feed_usage u where u.day < current_date - 1;
  -- The copy of what was reported is not needed long after the review.
  update public.user_reports r set evidence = null where r.evidence is not null and r.reviewed_at < now() - interval '90 days';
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
    'username', (select p.username from public.profiles p where p.id = c.user_id),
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

-- Refuses offensive words in the columns named by the trigger, when they are new.
create or replace function private.reject_offensive()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_column text;
  v_text text;
begin
  foreach v_column in array tg_argv loop
    v_text := to_jsonb(new) ->> v_column;
    if tg_op = 'UPDATE' then
      continue when v_text is not distinct from to_jsonb(old) ->> v_column;
    end if;
    if private.is_offensive(v_text) then
      perform private.raise_error('validation', case v_column
        when 'body' then 'Ese mensaje no se puede enviar. Cámbialo.' else 'Ese texto no se puede usar. Cámbialo.' end);
    end if;
  end loop;
  return new;
end;
$$;

drop trigger if exists activity_comments_filter on public.activity_comments;
create trigger activity_comments_filter
  before insert on public.activity_comments
  for each row execute function private.reject_offensive('body');
drop trigger if exists joint_session_comments_filter on public.joint_session_comments;
create trigger joint_session_comments_filter
  before insert on public.joint_session_comments
  for each row execute function private.reject_offensive('body');
drop trigger if exists joint_sessions_filter on public.joint_sessions;
create trigger joint_sessions_filter
  before insert or update of title, notes on public.joint_sessions
  for each row execute function private.reject_offensive('title', 'notes');
drop trigger if exists profiles_name_filter on public.profiles;
create trigger profiles_name_filter
  before update of display_name, username on public.profiles
  for each row execute function private.reject_offensive('display_name', 'username');

-- At sign-up the name comes from Apple or the email: an offensive one gives way to the default, without stopping the sign-up.
create or replace function private.neutral_name()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.is_offensive(new.display_name) then
    new.display_name := 'Atleta';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_neutral_name on public.profiles;
create trigger profiles_neutral_name
  before insert on public.profiles
  for each row execute function private.neutral_name();

-- A deleted comment takes its notifications with it: they carry its words.
create index if not exists notifications_comment_idx on public.notifications ((data ->> 'commentId')) where data ? 'commentId';
create or replace function private.on_event_comment_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.notifications n where n.data ? 'commentId' and n.data ->> 'commentId' = old.id::text;
  return null;
end;
$$;

drop trigger if exists activity_comments_forget on public.activity_comments;
create trigger activity_comments_forget
  after delete on public.activity_comments
  for each row execute function private.on_event_comment_delete();

-- At most 5 comments a minute and 100 a day per person, and 300 per post. The author, whoever trained with them,
-- whoever already commented and up to 5 people named with @ hear about it, as long as they can still see
-- the post and have not asked to hear no more of it.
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
  v_named uuid[];
  v_title text;
  v_data jsonb;
  v_note jsonb;
  v_mention boolean;
  v_told int;
  v_to uuid;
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
  perform private.count_today(v_me, 'comment', 100, 'Has escrito muchos comentarios hoy. Inténtalo mañana.');

  insert into public.activity_comments (event_id, user_id, body) values (p_event_id, v_me, v_body) returning * into c;

  select * into e from public.activity_events where id = p_event_id;
  -- A username may end in a dot, and so may a sentence.
  select array_agg(x.id) into v_named
  from (
    select distinct p.id
    from regexp_matches(lower(v_body), '@([a-z0-9_.]{3,24})', 'g') m
    join public.profiles p on p.username in (m[1], rtrim(m[1], '.'))
    limit 5
  ) x;

  -- Type 'joint_comment' (any comment): installed builds know it and open Juntos; this one opens the post by eventId.
  -- While the last one about the post is unread it is rewritten, without another push. A mention only gives way to another by the same person.
  v_data := jsonb_build_object('url', '/together', 'eventId', e.id, 'commentId', c.id, 'fromUserId', v_me);
  for v_to in
    select r.id
    from (
      select x.id from private.post_people(e.id) x (id)
      union
      select x.user_id from public.activity_comments x where x.event_id = e.id
      union
      select unnest(v_named)
    ) r
    where r.id <> v_me and private.wants_news(r.id, e.id, v_me)
  loop
    v_title := left(private.display_name_of(v_me) || case
      when v_to = any (v_named) then ' te ha mencionado en un comentario'
      when v_to = v_author then ' ha comentado ' || private.post_noun(e.type, 'tu')
      when v_me = v_author then ' ha comentado ' || private.post_noun(e.type, 'su')
      else ' ha comentado ' || private.post_noun(e.type, null, private.display_name_of(v_author))
    end, 120);
    v_mention := v_to = any (coalesce(v_named, '{}'));
    v_note := v_data || case when v_mention then '{"mention": true}'::jsonb else '{}'::jsonb end;
    update public.notifications n set title = v_title, body = v_body, data = v_note, created_at = now()
    where n.id = (
      select x.id from public.notifications x
      where x.user_id = v_to and x.type = 'joint_comment' and x.data ->> 'eventId' = e.id::text and x.read_at is null
        and x.data ? 'mention' = v_mention and (not v_mention or x.data ->> 'fromUserId' = v_me::text)
      order by x.created_at desc limit 1
    );
    if not found then
      -- Commenting and deleting again and again must not fill anyone's phone.
      insert into public.feed_usage as u (user_id, what) values (v_me, 'notify ' || v_to)
      on conflict (user_id, what, day) do update set used = u.used + 1
      returning u.used into v_told;
      if v_told <= 20 then
        perform private.notify(v_to, 'joint_comment', v_title, v_body, v_note);
      end if;
    end if;
  end loop;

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
-- 8. Muted friends and muted posts
-- ---------------------------------------------------------------------------
create or replace function public.set_post_muted(p_event_id uuid, p_muted boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_uid();
begin
  perform private.require_event(v_me, p_event_id);
  if coalesce(p_muted, false) then
    insert into public.post_mutes (user_id, event_id) values (v_me, p_event_id) on conflict do nothing;
  else
    delete from public.post_mutes m where m.user_id = v_me and m.event_id = p_event_id;
  end if;
end;
$$;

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
  v_evidence jsonb;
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

  -- What is reported has to be theirs and visible to me, and is kept with the report in case its
  -- author deletes it before the review.
  if p_context = 'photo' then
    if not exists (
      select 1 from public.feed_photos ph where ph.id = p_target and ph.user_id = p_user and private.can_see_photo(v_me, ph.id)
    ) then
      perform private.raise_error('not_found', 'Esa foto ya no existe');
    end if;
    -- It disappears for everyone right away. Only for me when it was already reviewed, or past 5 a
    -- day: reporting must not serve to silence a friend.
    if not exists (select 1 from public.user_reports r where r.context = 'photo' and r.target_id = p_target and r.reviewed_at is not null)
      and (select count(*) from public.user_reports r
           where r.reporter_id = v_me and r.context = 'photo' and r.created_at > now() - interval '1 day') < 5 then
      update public.feed_photos ph set hidden_at = now() where ph.id = p_target;
    end if;
  elsif p_context = 'post' then
    select jsonb_build_object('type', e.type, 'payload', e.payload, 'photoIds', coalesce((
      select jsonb_agg(ph.id) from public.feed_photos ph where ph.event_id = e.id and ph.hidden_at is null
    ), '[]'::jsonb)) into v_evidence
    from public.activity_events e
    where e.id = p_target and e.actor_id = p_user and private.can_see_event(v_me, e.id);
    if v_evidence is null then
      perform private.raise_error('not_found', 'Esa publicación ya no está disponible');
    end if;
  elsif p_context = 'post_comment' then
    select jsonb_build_object('body', c.body, 'eventId', c.event_id) into v_evidence
    from public.activity_comments c
    where c.id = p_target and c.user_id = p_user and private.can_see_event(v_me, c.event_id);
    if v_evidence is null then
      perform private.raise_error('not_found', 'Ese comentario ya no existe');
    end if;
  end if;

  insert into public.user_reports (reporter_id, reported_id, reason, context, target_id, details, evidence)
  values (v_me, p_user, p_reason, p_context, p_target, v_details, v_evidence);
end;
$$;

-- ---------------------------------------------------------------------------
-- 10. Notifications of likes and reactions: once per person and post
-- ---------------------------------------------------------------------------

-- Whether p_user should hear what p_from does on a post.
create or replace function private.wants_news(p_user uuid, p_event uuid, p_from uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.can_see_event(p_user, p_event)
    and not private.is_blocked(p_user, p_from)
    and not exists (select 1 from public.post_mutes m where m.user_id = p_user and m.event_id = p_event);
$$;

-- Everyone in the post hears it. While the last notification about the post is unread it counts one
-- more person instead of sending another push.
create or replace function private.notify_reaction(p_event uuid, p_from uuid, p_title text, p_mark text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  e public.activity_events%rowtype;
  v_name text := private.display_name_of(p_from);
  v_noun text;
  v_what text;
  v_to uuid;
  n record;
begin
  select * into e from public.activity_events where id = p_event;
  if e.id is null then
    return;
  end if;
  v_noun := private.post_noun(e.type, 'tu');
  v_what := coalesce(e.payload ->> 'title', e.payload ->> 'name');
  for v_to in
    select x.id from private.post_people(p_event) x (id) where x.id <> p_from and private.wants_news(x.id, p_event, p_from)
  loop
    continue when exists (
      select 1 from public.notifications x
      where x.user_id = v_to and x.type = 'kudos' and x.data ->> 'eventId' = p_event::text
        and (x.data ->> 'fromUserId' = p_from::text or x.data -> 'fromUserIds' ? p_from::text)
    );
    select x.id, coalesce(x.data -> 'fromUserIds', jsonb_build_array(x.data ->> 'fromUserId')) as people into n
    from public.notifications x
    where x.user_id = v_to and x.type = 'kudos' and x.data ->> 'eventId' = p_event::text and x.read_at is null
    order by x.created_at desc limit 1;
    if n.id is null then
      perform private.notify(
        v_to, 'kudos', format(p_title, v_name, v_noun), concat_ws(' ', p_mark, v_what),
        jsonb_build_object('url', '/together', 'eventId', p_event, 'fromUserId', p_from, 'fromUserIds', jsonb_build_array(p_from))
      );
    else
      update public.notifications x
      set title = left(format('%s y %s más han reaccionado a %s', v_name, jsonb_array_length(n.people), v_noun), 120),
        body = coalesce(v_what, ''),
        created_at = now(),
        data = x.data || jsonb_build_object('fromUserId', p_from, 'fromUserIds', n.people || jsonb_build_array(p_from))
      where x.id = n.id;
    end if;
  end loop;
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
    case when not exists (select 1 from public.feed_photos ph where ph.id = new.photo_id and ph.kind = 'instant') then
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
  private.post_people(uuid),
  private.joint_shares_route(jsonb),
  private.can_see_photo(uuid, uuid),
  private.photo_under_review(uuid),
  private.on_feed_photo_delete(),
  private.on_friendship_end(),
  private.is_offensive(text),
  private.jpeg_side(bytea),
  private.count_today(uuid, text, int, text),
  private.on_event_comment_delete(),
  private.event_social(uuid, uuid),
  private.live_numbers(jsonb),
  private.feed_post(uuid, public.activity_events),
  private.on_activity_event_delete(),
  private.on_activity_event_write(),
  private.require_reactable(uuid, uuid),
  private.jpeg_bytes(text, int, int),
  private.require_photo_quota(uuid, text),
  private.on_reaction_photo_dropped(),
  private.photo_data_url(bytea),
  private.purge_feed_photos(),
  private.reject_offensive(),
  private.neutral_name(),
  private.wants_news(uuid, uuid, uuid),
  private.comment_json(uuid, public.activity_comments),
  private.post_noun(text, text, text),
  private.notify_reaction(uuid, uuid, text, text),
  private.on_like_insert()
from public, anon, authenticated;

revoke all on function
  public.feed_page(timestamptz, uuid, int, text),
  public.get_feed_post(uuid, uuid, uuid),
  public.delete_feed_post(uuid),
  public.publish_workout(uuid),
  public.my_hidden_sports(),
  public.set_hidden_sports(text[]),
  public.like_event(uuid, boolean),
  public.set_event_reaction(uuid, text, uuid, text),
  public.delete_post_reaction(uuid, uuid),
  public.set_post_photo(uuid, text),
  public.my_reaction_photos(),
  public.save_reaction_photo(text, text),
  public.delete_reaction_photo(uuid),
  public.get_feed_photo(uuid),
  public.list_event_comments(uuid),
  public.add_event_comment(uuid, text),
  public.delete_event_comment(uuid),
  public.like_event_comment(uuid, boolean),
  public.set_friend_muted(uuid, boolean),
  public.list_muted_friends(),
  public.set_post_muted(uuid, boolean)
from public, anon;

grant execute on function
  public.feed_page(timestamptz, uuid, int, text),
  public.get_feed_post(uuid, uuid, uuid),
  public.delete_feed_post(uuid),
  public.publish_workout(uuid),
  public.my_hidden_sports(),
  public.set_hidden_sports(text[]),
  public.like_event(uuid, boolean),
  public.set_event_reaction(uuid, text, uuid, text),
  public.delete_post_reaction(uuid, uuid),
  public.set_post_photo(uuid, text),
  public.my_reaction_photos(),
  public.save_reaction_photo(text, text),
  public.delete_reaction_photo(uuid),
  public.get_feed_photo(uuid),
  public.list_event_comments(uuid),
  public.add_event_comment(uuid, text),
  public.delete_event_comment(uuid),
  public.like_event_comment(uuid, boolean),
  public.set_friend_muted(uuid, boolean),
  public.list_muted_friends(),
  public.set_post_muted(uuid, boolean)
to authenticated, service_role;
