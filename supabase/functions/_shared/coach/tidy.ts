/**
 * Tidies the model's list of changes BEFORE it is validated (docs/COACH.md §4.6):
 * a small model says the same thing twice («move w3 al viernes» + «delete w3» +
 * «add Rodillo suave el viernes») and the session ends up deleted or duplicated.
 * Several changes on one id become one; a delete plus an add of the same session
 * on another day is a move (an update when something else changes too). This is
 * not a drop: nothing is narrated and nothing is repaired. An update is cut to
 * what really changes (a model that answers «ponlas a las 13:30» with every
 * field and invented series gets a plain move), and a new structure that does
 * not add up to the session's length is left out: no steps beat false steps.
 * Pure.
 */
import { scaleSteps } from '../planning/domain/stepScale.ts';
import type { Workout, WorkoutStep } from '../types.ts';
import type { FlatChange } from './output.ts';

const BASE_KEYS = ['op', 'workoutId', 'reason', 'date', 'startTime'] as const;
const DURATION_TOLERANCE_MIN = 5;

const fold = (text: string | null): string => (text ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

function similarTitle(a: string | null, b: string): boolean {
  const x = fold(a);
  const y = fold(b);
  if (!x || !y) return false;
  if (x === y || x.includes(y) || y.includes(x)) return true;
  const words = new Set(x.split(' ').filter((w) => w.length >= 4));
  return y.split(' ').some((w) => w.length >= 4 && words.has(w));
}

/** An add that says the same session as `target`: same sport and a similar title or length. */
function isEquivalentAdd(change: FlatChange, target: Workout): boolean {
  if (change.op !== 'add' || change.sport !== target.sport) return false;
  const closeLength = change.durationMin !== null && Math.abs(change.durationMin - target.durationMin) <= DURATION_TOLERANCE_MIN;
  return similarTitle(change.title, target.title) || closeLength;
}

/** The later non-null fields win. */
function overlay(base: FlatChange, over: FlatChange): FlatChange {
  const entries = Object.entries(over).filter(([, v]) => v !== null && v !== undefined);
  return { ...base, ...Object.fromEntries(entries) } as FlatChange;
}

/** move when only the day or hour changes, update when anything else does. */
function moveOrUpdate(change: FlatChange): FlatChange {
  const changesMore = Object.entries(change).some(([k, v]) => !(BASE_KEYS as readonly string[]).includes(k) && v !== null && v !== undefined);
  return { ...change, op: changesMore ? 'update' : 'move' };
}

/** The add as a change of the target: only what differs from it is kept. */
function asMove(target: Workout, add: FlatChange, reason: string): FlatChange {
  const same = <K extends keyof FlatChange>(key: K, current: unknown): FlatChange[K] | null => (add[key] === current ? null : add[key]);
  return moveOrUpdate({
    ...add,
    op: 'move',
    workoutId: target.id,
    reason: add.reason || reason,
    sport: null,
    title: same('title', target.title),
    durationMin: same('durationMin', target.durationMin),
    intensity: same('intensity', target.intensity),
  });
}

function mergeSameId(group: readonly FlatChange[]): FlatChange {
  const merged = group.filter((c) => c.op !== 'delete').reduce(overlay, { ...group[0], op: 'move' } as FlatChange);
  return moveOrUpdate({ ...merged, workoutId: group[0].workoutId });
}

function collapseSameId(changes: readonly FlatChange[], workouts: readonly Workout[]): FlatChange[] {
  const byId = new Map<string, FlatChange[]>();
  changes.forEach((c) => c.workoutId && byId.set(c.workoutId, [...(byId.get(c.workoutId) ?? []), c]));
  const dropped = new Set<FlatChange>();
  const result = new Map<FlatChange, FlatChange>();
  for (const group of byId.values()) {
    if (group.length < 2) continue;
    const target = workouts.find((w) => w.id === group[0].workoutId);
    const keepsIt = group.some((c) => c.op !== 'delete');
    const single = keepsIt ? mergeSameId(group) : group[0];
    group.forEach((c) => dropped.add(c));
    result.set(group[0], single);
    // The athlete's session is moved, so an add that says the same session is the duplicate.
    if (keepsIt && group.some((c) => c.op === 'delete') && target) changes.filter((c) => isEquivalentAdd(c, target)).forEach((c) => dropped.add(c));
  }
  return changes.flatMap((c) => (result.has(c) ? [result.get(c) as FlatChange] : dropped.has(c) ? [] : [c]));
}

function collapseReplacements(changes: readonly FlatChange[], workouts: readonly Workout[]): FlatChange[] {
  const used = new Set<FlatChange>();
  const replaced = new Map<FlatChange, FlatChange>();
  for (const del of changes.filter((c) => c.op === 'delete')) {
    const target = workouts.find((w) => w.id === del.workoutId);
    const add = target ? changes.find((c) => !used.has(c) && isEquivalentAdd(c, target) && (c.date !== target.date || c.startTime !== target.startTime)) : undefined;
    if (!target || !add) continue;
    used.add(add);
    replaced.set(del, asMove(target, add, del.reason));
  }
  return changes.flatMap((c) => (replaced.has(c) ? [replaced.get(c) as FlatChange] : used.has(c) ? [] : [c]));
}

/** A new structure may differ this much from the session's length before it is considered invented. */
const STRUCTURE_TOLERANCE = 0.15;
type FlatStep = NonNullable<FlatChange['steps']>[number];

const toFlatStep = (s: WorkoutStep): FlatStep => ({
  kind: s.kind,
  durationMin: s.durationMin ?? null,
  distanceM: s.distanceM ?? null,
  repeat: s.repeat ?? null,
  intensity: s.intensity ?? null,
  cue: s.cue ?? null,
  leg: s.leg ?? null,
});

/** Minutes the steps add up to (repeats included), or null when some step goes by distance. */
function stepsTotal(steps: readonly { durationMin?: number | null; repeat?: number | null }[]): number | null {
  if (steps.some((s) => !s.durationMin)) return null;
  return steps.reduce((sum, s) => sum + (s.durationMin ?? 0) * (s.repeat && s.repeat > 1 ? s.repeat : 1), 0);
}

/** The structure of a longer session: the extra minutes go to the longest continuous block. */
function stretchSteps(steps: readonly WorkoutStep[], toMin: number): WorkoutStep[] {
  const total = stepsTotal(steps);
  if (total === null || total >= toMin) return [...steps];
  const blocks = steps.map((s, i) => ({ i, m: (s.repeat ?? 1) === 1 ? (s.durationMin ?? 0) : 0 }));
  const longest = blocks.reduce((a, b) => (b.m > a.m ? b : a), blocks[0]);
  if (!longest || longest.m <= 0) return [...steps];
  return steps.map((s, i) => (i === longest.i ? { ...s, durationMin: Math.round((longest.m + toMin - total) * 100) / 100 } : s));
}

const withoutPrescription = (change: FlatChange): FlatChange => ({ ...change, steps: null, objective: null, keys: null, success: null, planB: null });

/** The same session, rescaled when only its length changes (a copy of its steps; null when it has none). */
function rescaledSteps(target: Workout, toMin: number): FlatChange['steps'] {
  if (!target.steps || target.steps.length === 0) return null;
  const steps = toMin < target.durationMin ? scaleSteps(target.steps, target.durationMin, toMin) : stretchSteps(target.steps, toMin);
  return steps.map(toFlatStep);
}

/** An update reduced to what is different from the session today (what is already so is not a change). */
function minimalUpdate(change: FlatChange, target: Workout): FlatChange {
  const keep = <K extends keyof Workout & keyof FlatChange>(key: K): FlatChange[K] => (change[key] === target[key] ? (null as FlatChange[K]) : change[key]);
  const trimmed: FlatChange = {
    ...change,
    sport: keep('sport'),
    title: keep('title'),
    description: keep('description'),
    durationMin: keep('durationMin'),
    distanceM: keep('distanceM'),
    intensity: keep('intensity'),
    isKey: keep('isKey'),
  };
  const structural = [trimmed.sport, trimmed.title, trimmed.durationMin, trimmed.intensity].filter((v) => v !== null).length;
  if (structural === 0) return moveOrUpdate({ ...withoutPrescription(trimmed), date: change.date ?? target.date });
  if (trimmed.durationMin !== null && trimmed.sport === null && trimmed.title === null && trimmed.intensity === null) {
    return { ...withoutPrescription(trimmed), steps: rescaledSteps(target, trimmed.durationMin) };
  }
  return trimmed;
}

/** Steps that do not add up to the session's length are invented: they go (the session keeps its length). */
function honestSteps(change: FlatChange, target: Workout | undefined): FlatChange {
  if (!change.steps || change.steps.length === 0 || (change.op !== 'add' && change.op !== 'update')) return change;
  const length = change.durationMin ?? target?.durationMin ?? null;
  const total = stepsTotal(change.steps);
  if (length === null || total === null || Math.abs(total - length) / length <= STRUCTURE_TOLERANCE) return change;
  return { ...change, steps: null };
}

function tidyOne(change: FlatChange, workouts: readonly Workout[]): FlatChange {
  const target = change.workoutId ? workouts.find((w) => w.id === change.workoutId) : undefined;
  const minimal = change.op === 'update' && target ? minimalUpdate(change, target) : change;
  return honestSteps(minimal, target);
}

export function tidyChanges(changes: readonly FlatChange[], workouts: readonly Workout[]): FlatChange[] {
  return collapseReplacements(collapseSameId(changes, workouts), workouts).map((c) => tidyOne(c, workouts));
}
