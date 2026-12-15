/**
 * An update that changes how long (or what kind) a session is must not leave
 * the rest of it behind: «la tirada larga a 60 minutos» kept 15 km, the steps of
 * 85 minutes and «1h 25' (unos 15 km)…». Both writers of proposals (the in-app
 * coach and Claude's `propose_plan_changes`) pass their valid changes through
 * here. What the author of the change wrote always wins; only what is missing is
 * filled in. Pure.
 */
import type { PlanChange, Workout, WorkoutDraft } from '../types.ts';
import { resizedCoaching, resizedSteps, resizedText, scaledDistanceM } from './domain/stepScale.ts';

type Patch = Partial<WorkoutDraft>;

const changes = <K extends keyof WorkoutDraft & keyof Workout>(patch: Patch, target: Workout, key: K): boolean =>
  patch[key] !== undefined && patch[key] !== target[key];

/** Another sport or intensity: the old structure, distance and load do not describe it, and nothing can be scaled. */
function forAnotherSession(patch: Patch, target: Workout, sportChanges: boolean): Patch {
  return {
    ...(patch.steps === undefined && target.steps.length > 0 ? { steps: [] } : {}),
    ...(sportChanges && patch.distanceM === undefined && target.distanceM !== null ? { distanceM: null } : {}),
    ...(patch.tss === undefined && target.tss !== null ? { tss: null } : {}),
  };
}

/** The same session, longer or shorter: steps, distance, load and what its texts say of length and repetitions follow. */
function forAnotherLength(patch: Patch, target: Workout, durationMin: number): Patch {
  const distanceM = patch.distanceM === undefined ? scaledDistanceM(target, durationMin) : patch.distanceM;
  const to = { durationMin, distanceM };
  // Steps written by the author of the change: only they know how many repetitions are left.
  const from = patch.steps === undefined ? target : { ...target, steps: [] };
  const description = target.description ? resizedText(target.description, from, to) : target.description;
  const title = resizedText(target.title, from, to);
  const coaching = resizedCoaching(target.coaching, from, durationMin);
  return {
    ...(patch.steps === undefined && target.steps.length > 0 ? { steps: resizedSteps(target, durationMin) } : {}),
    ...(distanceM !== target.distanceM && patch.distanceM === undefined ? { distanceM } : {}),
    ...(patch.title === undefined && title !== target.title ? { title } : {}),
    ...(patch.coaching === undefined && coaching && coaching !== target.coaching ? { coaching } : {}),
    ...(patch.description === undefined && description !== target.description ? { description } : {}),
    ...(patch.tss === undefined && target.tss !== null ? { tss: Math.round((target.tss * durationMin * 10) / target.durationMin) / 10 } : {}),
  };
}

function missingFields(patch: Patch, target: Workout): Patch {
  const sportChanges = changes(patch, target, 'sport');
  const { durationMin } = patch;
  const lengthChanges = durationMin !== undefined && durationMin > 0 && target.durationMin > 0 && durationMin !== target.durationMin;
  const resized = lengthChanges && !sportChanges ? forAnotherLength(patch, target, durationMin) : {};
  if (!sportChanges && !changes(patch, target, 'intensity')) return resized;
  return { ...resized, ...forAnotherSession(patch, target, sportChanges) };
}

/** Fills in what each update leaves stale (immutable; other changes untouched). */
export function withResizedSessions(list: readonly PlanChange[], workouts: readonly Workout[]): PlanChange[] {
  return list.map((change) => {
    if (change.op !== 'update') return change;
    const target = workouts.find((w) => w.id === change.workoutId);
    if (!target) return change;
    return { ...change, patch: { ...change.patch, ...missingFields(change.patch, target) } };
  });
}
