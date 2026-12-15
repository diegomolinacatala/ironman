/** The athlete's plan after applying a proposal, computed here so the checks do not depend on the code under test. */
import type { PlanChange, Workout } from '../../supabase/functions/_shared/types.ts';

export interface PlanItem {
  id: string;
  date: string;
  startTime: string | null;
  sport: string;
  title: string;
  description: string;
  durationMin: number;
  status: string;
  /** True when a change of the proposal created or touched it. */
  touched: boolean;
}

const fromWorkout = (w: Workout): PlanItem => ({
  id: w.id,
  date: w.date,
  startTime: w.startTime,
  sport: w.sport,
  title: w.title,
  description: w.description ?? '',
  durationMin: w.durationMin,
  status: w.status,
  touched: false,
});

function applyOne(items: readonly PlanItem[], change: PlanChange, index: number): PlanItem[] {
  switch (change.op) {
    case 'add':
      return [
        ...items,
        {
          id: `added-${index}`,
          date: change.workout.date,
          startTime: change.workout.startTime ?? null,
          sport: change.workout.sport,
          title: change.workout.title,
          description: change.workout.description ?? '',
          durationMin: change.workout.durationMin,
          status: 'planned',
          touched: true,
        },
      ];
    case 'delete':
      return items.filter((i) => i.id !== change.workoutId);
    case 'move':
      return items.map((i) =>
        i.id === change.workoutId
          ? { ...i, date: change.toDate, startTime: change.toStartTime === undefined ? i.startTime : change.toStartTime, touched: true }
          : i,
      );
    case 'update':
      return items.map((i) =>
        i.id === change.workoutId
          ? {
              ...i,
              date: change.patch.date ?? i.date,
              startTime: change.patch.startTime === undefined ? i.startTime : change.patch.startTime,
              sport: change.patch.sport ?? i.sport,
              title: change.patch.title ?? i.title,
              description: change.patch.description === undefined ? i.description : (change.patch.description ?? ''),
              durationMin: change.patch.durationMin ?? i.durationMin,
              touched: true,
            }
          : i,
      );
  }
}

export function finalPlan(baseline: readonly Workout[], changes: readonly PlanChange[]): PlanItem[] {
  return changes.reduce<PlanItem[]>(applyOne, baseline.map(fromWorkout));
}

export const beforePlan = (baseline: readonly Workout[]): PlanItem[] => baseline.map(fromWorkout);

/** Id of the existing session a change refers to (null for an add). */
export function targetOf(change: PlanChange): string | null {
  return change.op === 'add' ? null : change.workoutId;
}

export function minutesIn(items: readonly PlanItem[], from: string, to: string, sport?: string): number {
  return items
    .filter((i) => i.status !== 'skipped' && i.date >= from && i.date <= to && (!sport || i.sport === sport))
    .reduce((sum, i) => sum + i.durationMin, 0);
}

export function addDaysIso(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
