-- RoadTo watch face for Garmin (docs/ARCHITECTURE.md §40).
--
-- 1. watch_faces: one row per watch that has asked for data. The watch makes its own secret and only
--    encode(sha256(secret), 'hex') is stored. Without an owner it holds the code the watch shows;
--    typing that code in the app gives it an owner and erases the code.
-- 2. link_watch_face(code): the signed-in athlete takes the watch that shows that code.
-- 3. svc_watch_face(hash, code): service role only. Who owns a watch, or the code it has to show.
--
-- Unlinking = deleting the row: the watch gets a code again on its next request and forgets the plan.

create table if not exists public.watch_faces (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  user_id uuid references public.profiles (id) on delete cascade,
  -- Crockford's base 32 (no I, L, O, U): 40 bits.
  code text unique check (code ~ '^[0-9A-HJKMNP-TV-Z]{8}$'),
  created_at timestamptz not null default now(),
  linked_at timestamptz,
  last_seen_at timestamptz not null default now(),
  check ((user_id is null) = (code is not null)),
  check ((user_id is null) = (linked_at is null))
);
create index if not exists watch_faces_user_idx on public.watch_faces (user_id);
create index if not exists watch_faces_unlinked_idx on public.watch_faces (last_seen_at) where user_id is null;

alter table public.watch_faces enable row level security;
revoke all on public.watch_faces from public, anon, authenticated;
-- The hash and the code never leave the server.
grant select (id, user_id, linked_at, last_seen_at) on public.watch_faces to authenticated;
grant delete on public.watch_faces to authenticated;
grant all on public.watch_faces to service_role;

drop policy if exists watch_faces_select_own on public.watch_faces;
create policy watch_faces_select_own on public.watch_faces
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists watch_faces_delete_own on public.watch_faces;
create policy watch_faces_delete_own on public.watch_faces
  for delete to authenticated using (user_id = (select auth.uid()));

create or replace function public.link_watch_face(p_code text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_uid();
  v_id uuid;
begin
  perform 1 from public.profiles p where p.id = v_me for update;  -- serialize per user
  if (select count(*) from public.watch_faces w where w.user_id = v_me) >= 5 then
    perform private.raise_error('conflict', 'Ya tienes 5 relojes enlazados. Quita uno antes de añadir otro.');
  end if;
  update public.watch_faces w
  set user_id = v_me, code = null, linked_at = now()
  where w.code = p_code and w.user_id is null
  returning w.id into v_id;
  if v_id is null then
    perform private.raise_error('not_found', 'Ese código no existe. Compruébalo en el reloj.');
  end if;
end;
$$;

create or replace function public.svc_watch_face(p_token_hash text, p_code text)
returns table (user_id uuid, code text, created_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  update public.watch_faces w set last_seen_at = now()
  where w.token_hash = p_token_hash and w.last_seen_at < now() - interval '1 minute';

  -- On every request of any watch, as docs/PRIVACY.md promises: an unlinked watch is forgotten after a month.
  delete from public.watch_faces w where w.user_id is null and w.last_seen_at < now() - interval '30 days';

  if not exists (select 1 from public.watch_faces w where w.token_hash = p_token_hash) then
    -- Anyone can ask for a code, so unlinked rows are bounded: the oldest above 5,000 go.
    delete from public.watch_faces w
    where w.id in (select x.id from public.watch_faces x where x.user_id is null order by x.last_seen_at desc offset 4999);
    insert into public.watch_faces (token_hash, code) values (p_token_hash, p_code)
    on conflict (token_hash) do nothing;
  end if;

  return query
    select w.user_id, w.code, w.created_at from public.watch_faces w where w.token_hash = p_token_hash;
end;
$$;

revoke all on function public.link_watch_face(text) from public, anon, authenticated;
grant execute on function public.link_watch_face(text) to authenticated;
revoke all on function public.svc_watch_face(text, text) from public, anon, authenticated;
grant execute on function public.svc_watch_face(text, text) to service_role;
