/** Which weight to use next (docs/GYM.md §2): double progression from what was logged. Pure. */
import { diffDays } from '../dates';
import type { AthleteLevel, ISODate } from '../types';
import { EXERCISES, exerciseById } from './catalogue';
import { isLegs, LEVEL, repsFor, type Versions } from './rules';
import type { Exercise, ExerciseLog, GymGoal } from './types';

export interface LoadOptions {
  today: ISODate;
  /** Top of the range asked for now; null when it goes by time. */
  topReps: number | null;
  /** `GymSettings.progress`: off = no weight goes up; what goes down for safety still does. */
  progress: boolean;
  /** «Hoy me siento fuerte». */
  strong?: boolean;
}

export interface Load {
  kg: number | null;
  change: 'first' | 'same' | 'up' | 'down';
  why: string | null;
}

/** More days than this without an exercise and it comes back lighter. */
const BREAK_DAYS = 21;
const LONG_BREAK_DAYS = 56;
/** A weight not lifted for longer than this is repeated before going up: in between there may have been an illness. */
const FRESH_DAYS = 14;
const DOWN = 0.9;

const kgText = (kg: number): string => `${String(kg).replace('.', ',')} kg`;

function stepKg(exercise: Exercise, kg: number): number {
  if (exercise.equipment.includes('kettlebell')) return 4;
  if (exercise.equipment.includes('dumbbell')) return kg < 10 ? 1 : 2;
  return isLegs(exercise) ? 5 : 2.5;
}

/** The closest weight that exists. */
function lighter(exercise: Exercise, kg: number, factor: number): { less: number; grid: number } {
  const step = stepKg(exercise, kg * factor);
  // Bars and machines also go down by the smallest plates.
  const grid = step === 5 ? 2.5 : step;
  return { less: Math.max(grid, Math.round((kg * factor) / grid) * grid), grid };
}

const reached = (log: ExerciseLog): boolean => log.targetReps !== null && log.sets.every((s) => (s.reps ?? 0) >= log.targetReps!);
/** The bottom of every range of the goals is two thirds of its top (4-6, 6-10, 8-12, 10-15). */
const missed = (log: ExerciseLog): boolean => log.targetReps !== null && log.sets.some((s) => s.reps !== undefined && s.reps < Math.floor((log.targetReps! * 2) / 3));

const lastKg = (log: ExerciseLog): number | undefined => log.sets.filter((s) => s.kg).at(-1)?.kg;

const newestFirst = (logs: ExerciseLog[]): ExerciseLog[] => logs.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));

/** What each log was asked for and got, newest first, only the ones with a weight. */
const history = (exerciseId: string, logs: readonly ExerciseLog[]): ExerciseLog[] => newestFirst(logs.filter((l) => l.exerciseId === exerciseId && lastKg(l) !== undefined));

export function recommendLoad(exercise: Exercise, logs: readonly ExerciseLog[], opts: LoadOptions): Load {
  const all = exercise.load ? history(exercise.id, logs) : [];
  const newest = all[0];
  if (!newest) return { kg: null, change: 'first', why: null };
  const { topReps } = opts;
  const away = diffDays(opts.today, newest.date);
  // Heavy and light days alternate: each one follows its own weights while they are recent.
  const last = all.find((l) => l.targetReps === topReps && diffDays(opts.today, l.date) <= BREAK_DAYS) ?? newest;
  const before = all.slice(all.indexOf(last) + 1).find((l) => l.targetReps === last.targetReps);
  const kg = lastKg(last)!;
  const same: Load = { kg, change: 'same', why: null };
  /** `always`: at least one step, even if the closest weight is the same. */
  const down = (factor: number, why: string, always = true): Load => {
    const closest = lighter(exercise, kg, factor);
    const less = always ? Math.max(closest.grid, Math.min(closest.less, kg - closest.grid)) : closest.less;
    return less < kg ? { kg: less, change: 'down', why } : same;
  };
  const rest = away > LONG_BREAK_DAYS ? 0.8 : away > BREAK_DAYS ? DOWN : 1;
  // Other repetitions than last time, the same effort (Epley).
  const reps = topReps !== null && last.targetReps !== null ? (1 + last.targetReps / 30) / (1 + topReps / 30) : 1;
  if (rest < 1) {
    // Fewer repetitions do not raise the weight on the day somebody comes back.
    return down(rest * Math.min(1, reps), away > LONG_BREAK_DAYS ? 'Hace más de dos meses que no lo haces: vuelve con bastante menos.' : 'Hace más de tres semanas que no lo haces: vuelve con algo menos.');
  }
  if (reps < 1) return down(reps, 'Hoy son más repeticiones que la última vez: usa algo menos de peso.', false);
  const big = (from: number): boolean => stepKg(exercise, from) > from / 10;
  // The sessions like today's. One cut short has no target (`resultsOf`): it counts here unless it was lighter.
  const series = all.filter((l) => l.targetReps === last.targetReps || (l.targetReps === null && lastKg(l)! >= kg));
  if (topReps !== null && reps === 1) {
    // A big step up goes back to where it came from until every set has reached the bottom of the range once.
    const tried = lastKg(series[0]!)!;
    const from = series.find((l) => lastKg(l) !== tried || (l.targetReps !== null && !missed(l)));
    const previous = from ? lastKg(from)! : tried;
    if (previous < tried && big(previous)) return { kg: previous, change: 'down', why: `Con ${kgText(tried)} te faltaron series o repeticiones: vuelve a ${kgText(previous)}.` };
    if (series[0] !== last && big(kg)) return same;
  }
  if (missed(last) && before && missed(before)) return down(DOWN, 'Las dos últimas veces no llegaste a las repeticiones: baja un poco y hazlas bien.');
  if (!opts.progress || diffDays(opts.today, last.date) > FRESH_DAYS) return same;
  const step = stepKg(exercise, kg);
  if (reps > 1) {
    const more = kg + Math.floor((kg * (reps - 1)) / step) * step;
    return more > kg && !missed(last) && last.feel !== 'hard' ? { kg: more, change: 'up', why: 'Hoy son menos repeticiones que la última vez: usa algo más de peso.' } : same;
  }
  if (last.feel === 'hard') return same;
  const up = (steps: number, why: string): Load => ({ kg: kg + step * steps, change: 'up', why: `${why}: sube ${kgText(step * steps)}.` });
  const huge = step > kg / 4;
  // Two steps only when together they are at most a tenth of the weight.
  if (last.feel === 'easy' && (!huge || (before?.feel === 'easy' && lastKg(before) === kg))) return up(step * 2 <= kg / 10 ? 2 : 1, 'La última vez te resultó fácil');
  if (big(kg)) {
    // Without «fácil» a big step is earned with several complete sessions in a row at this weight.
    const broken = series.findIndex((l) => lastKg(l) !== kg || l.feel === 'hard' || !reached(l));
    return (broken < 0 ? series.length : broken) >= (huge ? 5 : 3) ? up(1, 'Llevas varias sesiones seguidas completándolo todo') : same;
  }
  if (reached(last)) return up(1, 'La última vez completaste todas las repeticiones');
  return opts.strong ? up(1, 'Hoy te sientes fuerte') : same;
}

/** Whether «fácil, bien, duro» changes the next table: there is a weight, or a harder version that needs nothing else. */
export function feelMatters(exercise: Exercise): boolean {
  const harder = exercise.harder ? exerciseById(exercise.harder) : undefined;
  return Boolean(exercise.load) || Boolean(harder?.equipment.every((q) => exercise.equipment.includes(q)));
}

/**
 * How the work without weight goes up: what was easy or complete the last time gives way to its harder version,
 * and nothing goes back to an easier one than the last. `reachable` = what this person can do today, and what
 * they could do if they earned it (`canDo`).
 */
export function versionsFor(logs: readonly ExerciseLog[], today: ISODate, level: AthleteLevel, reachable: readonly Exercise[]): Versions {
  const latest = new Map<string, ExerciseLog>();
  for (const log of newestFirst(logs.filter((l) => diffDays(today, l.date) <= BREAK_DAYS))) if (!latest.has(log.exerciseId)) latest.set(log.exerciseId, log);
  const versions: Record<string, Versions[string]> = {};
  // A hold, or a set cut short, has no target to miss: what was tried above their level and felt hard is not theirs yet.
  const failed = (e: Exercise, log: ExerciseLog) => missed(log) || (e.level > LEVEL[level] && log.targetReps === null && log.feel === 'hard');
  const outgrown = (id: string) => {
    for (const e of reachable) {
      if (e.harder !== id || e.load || versions[e.id] === -1) continue;
      versions[e.id] = -1;
      outgrown(e.id);
    }
  };
  for (const e of reachable) {
    const last = latest.get(e.id);
    if (!last || failed(e, last)) continue;
    // Earned before and still going well.
    if (e.level > LEVEL[level]) versions[e.id] ??= 1;
    if (e.load) continue;
    outgrown(e.id);
    if (last.feel === 'hard' || !(last.feel === 'easy' || reached(last))) continue;
    const next = reachable.find((x) => x.id === e.harder);
    const tried = next && latest.get(next.id);
    if (tried && failed(next, tried)) continue;
    versions[e.id] = next ? -1 : 2;
    if (next) versions[next.id] ??= 1;
  }
  return versions;
}

/** The weights of today for everything logged with one: what the tables use and what a joint session shares. */
export function startingWeights(goal: GymGoal, logs: readonly ExerciseLog[], opts: Omit<LoadOptions, 'topReps'>, exercises: readonly Exercise[] = EXERCISES): Record<string, number> {
  const weights: Record<string, number> = {};
  for (const exercise of exercises) {
    const { kg } = recommendLoad(exercise, logs, { ...opts, topReps: exercise.measure === 'reps' ? repsFor(exercise, goal).max : null });
    if (kg !== null) weights[exercise.id] = kg;
  }
  return weights;
}
