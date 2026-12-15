/** Which hour was asked for and where the session fits instead (for a change that fell on a busy hour). Pure. */
import type { PlanChange } from '../types.ts';
import { freeStarts } from './busy-slots.ts';
import type { BusyInfo } from './busy-slots.ts';
import { landing } from './screen.ts';
import type { ValidationScope } from './validate.ts';

export function busyInfo(change: PlanChange | undefined, scope: ValidationScope): BusyInfo | undefined {
  if (!change) return undefined;
  const target = change.op === 'add' ? undefined : scope.workouts.find((w) => w.id === change.workoutId);
  const spot = landing(change, target);
  if (!spot || !spot.startTime) return undefined;
  const others = scope.workouts.filter((w) => w.id !== target?.id);
  return { date: spot.date, time: spot.startTime, slots: freeStarts(spot.date, spot.durationMin, spot.startTime, scope.context, others) };
}
