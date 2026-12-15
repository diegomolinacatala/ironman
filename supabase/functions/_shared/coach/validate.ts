/**
 * Model changes → validated plan changes (short ids → UUIDs, loose matching,
 * strict schema, window / past / ownership / busy-hour checks, defaults). Every
 * change that falls is kept as a `DroppedChange` (what it was, and why in plain
 * Spanish), so the reply can say what could not be done instead of hiding it.
 */
import { isIsoDate, startOfWeek } from '../dates.ts';
import { checkChanges, withSource } from '../planning/changes.ts';
import { relativeDay } from '../planning/agenda.ts';
import type { PlanningContext } from '../planning/context.ts';
import type { ISODate, PlanChange, Workout } from '../types.ts';
import { withDefaultCoaching } from './defaults.ts';
import { fitSport } from './sport-fit.ts';
import { busyInfo } from './busy-info.ts';
import type { BlockedSlot } from './blocked.ts';
import type { SportOff } from './sport-off.ts';
import { aDay, describeChange } from './narrate.ts';
import type { DroppedChange } from './narrate.ts';
import { toPlanChanges } from './output.ts';
import type { CoachOutput, FlatChange } from './output.ts';
import { resolveWorkoutId, shortenUuids } from './short-ids.ts';
import { screenChanges } from './screen.ts';
import { tidyChanges } from './tidy.ts';
import { withResizedSessions } from '../planning/resize.ts';
import type { ShortIds } from './short-ids.ts';

/** The part of the preparation the validation needs. */
export interface ValidationScope {
  context: PlanningContext;
  ids: ShortIds;
  /** Planned + done workouts of the 14-day window. */
  workouts: Workout[];
  /** plan_week never adds on top of an imported week. */
  mode?: 'plan_week' | 'replan' | 'chat';
  /** Days or hours the athlete said they cannot train: nothing is placed there. */
  blocked?: readonly BlockedSlot[];
  /** Sports the athlete cannot do for a while (a broken bike, a closed pool). */
  sportsOff?: readonly SportOff[];
}

export interface Validated {
  changes: PlanChange[];
  /** The changes that fell, each with what it was and why. */
  dropped: DroppedChange[];
  /** The same failures for the repair message (short ids instead of UUIDs). */
  issues: string[];
  loose: number;
}

/** The reason of a move or update that leaves the session as it is. */
export const NO_CHANGE_REASON = 'ese cambio dejaba la sesión como estaba';

/** One plain reason from a validation error. */
export function friendlyReason(error: string): string {
  if (/no existe\b.*fecha|la fecha .* no existe/.test(error)) return 'esa fecha no existe';
  if (/ya ha pasado/.test(error)) return 'esa fecha ya ha pasado';
  if (/fuera de la ventana/.test(error)) return 'solo puedo tocar esta semana y la siguiente';
  if (/completado|saltado/.test(error)) return 'esa sesión ya está hecha o saltada';
  if (/franja ocupada/.test(error)) return 'esa hora choca con algo ocupado de tu calendario';
  if (/ya se elimina/.test(error)) return 'esa sesión ya se quita en otro cambio';
  if (/no cambia nada/.test(error)) return NO_CHANGE_REASON;
  if (/patch vac/.test(error)) return 'el cambio no decía qué cambiar';
  if (/demasiados/.test(error)) return 'son demasiados cambios a la vez';
  if (/no existe|workoutId|UUID/.test(error)) return 'no he encontrado esa sesión en tu plan';
  return 'el cambio no encajaba con tu calendario';
}

/** What to do instead, for the repair message (a change that changes nothing). */
export function dropHint(error: string): string | undefined {
  return /no cambia nada/.test(error) ? 'Un move al mismo día y hora no cambia nada: para pasarla a otro tipo de sesión (por ejemplo a rodillo) usa update con title/description.' : undefined;
}

/** One reason for several issues (first match wins): kept for callers that report a single failure. */
export function friendlyIssue(issues: readonly string[]): string {
  return friendlyReason(issues.join(' '));
}

function resolveIds(output: CoachOutput, scope: ValidationScope): { changes: FlatChange[]; loose: number } {
  let loose = 0;
  const changes = output.changes.map((c): FlatChange => {
    if (c.op === 'add') return { ...c, workoutId: null };
    const resolved = resolveWorkoutId(c.workoutId, { op: c.op, title: c.title, sport: c.sport, date: c.date }, scope.ids, scope.workouts, scope.context.today);
    if (resolved.loose) loose += 1;
    return resolved.id ? { ...c, workoutId: resolved.id } : c;
  });
  return { changes, loose };
}

/** plan_week: the plan the athlete imported (their coach) is the base of its weeks, nothing is added on top. */
export function dropAddsInImportedWeeks(changes: readonly PlanChange[], workouts: readonly Workout[]): { changes: PlanChange[]; dropped: number } {
  const imported = new Set(workouts.filter((w) => w.source === 'imported' && w.status !== 'skipped').map((w) => startOfWeek(w.date)));
  const kept = changes.filter((c) => c.op !== 'add' || !imported.has(startOfWeek(c.workout.date)));
  return { changes: kept, dropped: changes.length - kept.length };
}

/** A change the schema rejected, in words («pasar «Rodaje suave» a «2026-12-32»»). */
function describeFlat(c: FlatChange, workouts: readonly Workout[], today: ISODate): string {
  const target = c.workoutId ? workouts.find((w) => w.id === c.workoutId) : undefined;
  const name = target ? `«${target.title}»` : c.title ? `«${c.title}»` : 'una sesión';
  const when = c.date ? (isIsoDate(c.date) ? ` ${aDay(relativeDay(c.date, today))}` : ` a «${c.date}»`) : '';
  switch (c.op) {
    case 'add':
      return `añadir ${name}${when}`;
    case 'move':
      return `pasar ${name}${when}`;
    case 'delete':
      return `quitar ${name}`;
    case 'update':
      return `cambiar ${name}`;
  }
}

function rejectedDrops(rejected: readonly { index: number; error: string }[], flat: readonly FlatChange[], scope: ValidationScope): DroppedChange[] {
  return rejected.map(({ index, error }) => {
    const change = flat[index];
    const badDate = change?.date && !isIsoDate(change.date);
    return {
      text: change ? describeFlat(change, scope.workouts, scope.context.today) : 'preparar uno de los cambios',
      reason: badDate ? 'esa fecha no existe' : friendlyReason(error),
    };
  });
}

export function validateOutput(output: CoachOutput, scope: ValidationScope): Validated {
  const { context, workouts } = scope;
  const withIds = resolveIds(output, scope);
  const resolved = { ...withIds, changes: tidyChanges(withIds.changes, workouts) };
  const converted = toPlanChanges(resolved.changes);
  const guarded = scope.mode === 'plan_week' ? dropAddsInImportedWeeks(converted.changes, workouts) : { changes: converted.changes, dropped: 0 };
  const screened = screenChanges(guarded.changes, scope);
  const checked = checkChanges(screened.kept, { weekStart: context.weekStart, today: context.today, workouts, busy: context.busy });
  const busy = (index: number, error: string) => (/franja ocupada/.test(error) ? busyInfo(screened.kept[index], scope) : undefined);
  // Adds dropped by the imported-week guard are not issues: no repair re-prompt for them.
  const slotsHint = (i: { index: number; error: string }): string | undefined => {
    const info = busy(i.index, i.error);
    return info && info.slots.length > 0 ? `Horas libres en las que cabe: ${info.slots.join(', ')}.` : undefined;
  };
  const issues = [...converted.rejected, ...checked.issues.map((i) => ({ ...i, error: [i.error, slotsHint(i)].filter(Boolean).join(' ') }))].map((i) => shortenUuids([i.error, dropHint(i.error)].filter(Boolean).join(' '), scope.ids));
  const dropped: DroppedChange[] = [
    ...rejectedDrops(converted.rejected, resolved.changes, scope),
    ...screened.dropped,
    ...checked.issues.map((i) => ({ text: describeChange(screened.kept[i.index], workouts, context.today, true), reason: friendlyReason(i.error), hint: dropHint(i.error), busy: busy(i.index, i.error) })),
    ...Array.from({ length: output.malformedChanges }, () => ({ text: 'preparar uno de los cambios', reason: 'no estaba bien formado' })),
  ];
  const valid = withDefaultCoaching(fitSport(withResizedSessions(withSource(checked.valid, 'ai_coach'), workouts), workouts, context.athlete.zones), context.athlete.zones);
  const extra = [...screened.issues, ...Array.from({ length: output.malformedChanges }, () => 'un cambio con formato inválido')];
  return { changes: valid, dropped, issues: [...issues, ...extra], loose: resolved.loose };
}
