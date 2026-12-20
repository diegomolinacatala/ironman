-- Road to Ironman — one pending proposal at a time.
--
-- Proposals used to pile up: every time Claude, the coach or the app proposed changes, the
-- older pending ones stayed (only stale rules proposals of an overlapping window were
-- discarded), and accepting an old one after a newer one mixed two plans. Now:
--
-- 1. A new pending proposal discards every other pending proposal of the athlete, whatever
--    its source or week: the latest one is the plan to review. A proposal stored already
--    applied (Claude's apply_now) does not touch the pending one.
-- 2. Applying a discarded proposal is refused (for example from an old notification).
-- 3. One-time cleanup: only the newest pending proposal of each athlete stays pending.

create or replace function private.on_plan_proposal_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count int := jsonb_array_length(new.changes);
begin
  if new.status = 'pending' then
    update public.plan_proposals pp set status = 'discarded', updated_at = now()
    where pp.user_id = new.user_id
      and pp.id <> new.id
      and pp.status = 'pending'
      and pp.created_at <= new.created_at;
  end if;

  if new.status <> 'pending' or new.source not in ('claude', 'ai_coach') or v_count = 0 then
    return null;
  end if;
  perform private.notify(
    new.user_id, 'plan_updated',
    case when v_count = 1 then 'Tu semana tiene 1 cambio propuesto'
      else format('Tu semana tiene %s cambios propuestos', v_count) end,
    coalesce(
      nullif(left(private.trim_text(new.summary), 300), ''),
      case when new.source = 'claude' then 'Tu Claude ha preparado una propuesta. Revísala y acepta lo que te encaje.'
        else 'Tu entrenador ha preparado una propuesta. Revísala y acepta lo que te encaje.' end
    ),
    jsonb_build_object('url', '/proposal/' || new.id, 'proposalId', new.id, 'source', new.source)
  );
  return null;
end;
$$;

create or replace function public.apply_plan_changes(p_changes jsonb, p_proposal_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_uid();
begin
  if p_proposal_id is not null and exists (
    select 1 from public.plan_proposals pp
    where pp.id = p_proposal_id and pp.user_id = v_me and pp.status = 'discarded'
  ) then
    perform private.raise_error('conflict', 'Esta propuesta ya no está vigente: hay una más reciente. Revisa la última.');
  end if;
  return public.svc_apply_plan_changes(v_me, p_changes, p_proposal_id);
end;
$$;

revoke all on function public.apply_plan_changes(jsonb, uuid) from public, anon;
grant execute on function public.apply_plan_changes(jsonb, uuid) to authenticated;

update public.plan_proposals pp set status = 'discarded', updated_at = now()
where pp.status = 'pending'
  and exists (
    select 1 from public.plan_proposals newer
    where newer.user_id = pp.user_id
      and newer.status = 'pending'
      and (newer.created_at, newer.id) > (pp.created_at, pp.id)
  );
