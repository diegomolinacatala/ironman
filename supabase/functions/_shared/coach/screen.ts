/**
 * Changes the coach must not propose whatever the model says (docs/COACH.md
 * §4.6), found before the plan check so the repair message can say why:
 * - a delete or move of a session linked to a quedada (the friend would wait);
 * - a session placed on a day (or an hour) the athlete said they cannot train;
 * - a session «marked» as done by renaming it.
 * What falls here is narrated like any dropped change. Pure.
 */
import type { PlanChange, Workout } from '../types.ts';
import { hitsBlocked, whyText } from './blocked.ts';
import type { BlockedSlot } from './blocked.ts';
import { markDoneReason } from './mark-done.ts';
import { describeChange } from './narrate.ts';
import type { DroppedChange } from './narrate.ts';
import { jointDrop } from './quedada-guard.ts';
import { offReason } from './sport-off.ts';
import type { SportOff } from './sport-off.ts';
import type { ValidationScope } from './validate.ts';

export interface Screened {
  kept: PlanChange[];
  dropped: DroppedChange[];
  /** For the repair message. */
  issues: string[];
}

export interface Landing {
  date: string;
  startTime: string | null;
  durationMin: number;
}

/** Where a change leaves the session; null when it does not place anything (delete, or an update of other fields). */
export function landing(change: PlanChange, target: Workout | undefined): Landing | null {
  if (change.op === 'add') return { date: change.workout.date, startTime: change.workout.startTime ?? null, durationMin: change.workout.durationMin };
  if (!target) return null;
  if (change.op === 'move') return { date: change.toDate, startTime: change.toStartTime === undefined ? target.startTime : change.toStartTime, durationMin: target.durationMin };
  if (change.op === 'update') {
    const { date, startTime, durationMin } = change.patch;
    if (date === undefined && startTime === undefined && durationMin === undefined) return null;
    return { date: date ?? target.date, startTime: startTime === undefined ? target.startTime : startTime, durationMin: durationMin ?? target.durationMin };
  }
  return null;
}

function blockedReason(change: PlanChange, target: Workout | undefined, blocked: readonly BlockedSlot[]): { reason: string; issue: string } | null {
  const spot = landing(change, target);
  const slot = spot ? blocked.find((b) => hitsBlocked(b, spot.date, spot.startTime, spot.durationMin)) : undefined;
  if (!slot) return null;
  const whole = slot.from === null;
  return {
    reason: `has dicho que ${whole ? 'ese día no puedes entrenar' : 'a esa hora tienes otra cosa'}${whyText(slot)}`,
    issue: `El atleta ha dicho que NO puede entrenar ${whole ? 'ese día' : 'a esa hora'}${whyText(slot)}: no pongas nada ahí; elige otro día.`,
  };
}

/** A sport the athlete does not have for a while: nothing of that sport lands in the window, and nothing of it outside is removed. */
function sportOffReason(change: PlanChange, target: Workout | undefined, offs: readonly SportOff[]): { reason: string; issue: string } | null {
  if (offs.length === 0) return null;
  if (change.op === 'add') return offReason(change, change.workout.sport, change.workout.date, offs);
  if (!target) return null;
  if (change.op === 'delete') return offReason(change, target.sport, target.date, offs);
  if (change.op === 'move') return offReason(change, target.sport, change.toDate, offs);
  return offReason(change, change.patch.sport ?? target.sport, change.patch.date ?? target.date, offs);
}

export function screenChanges(changes: readonly PlanChange[], scope: ValidationScope & { blocked?: readonly BlockedSlot[] }): Screened {
  const { workouts, context } = scope;
  const kept: PlanChange[] = [];
  const dropped: DroppedChange[] = [];
  const issues: string[] = [];
  for (const change of changes) {
    const target = change.op === 'add' ? undefined : workouts.find((w) => w.id === change.workoutId);
    const refused = jointDrop(change, target, context) ?? blockedReason(change, target, scope.blocked ?? []) ?? sportOffReason(change, target, scope.sportsOff ?? []) ?? markDoneReason(change, target);
    if (!refused) {
      kept.push(change);
      continue;
    }
    dropped.push({ text: describeChange(change, workouts, context.today, true), reason: refused.reason, hint: refused.issue });
    issues.push(refused.issue);
  }
  return { kept, dropped, issues };
}
