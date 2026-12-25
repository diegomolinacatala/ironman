/**
 * The training rules every table follows, alone or with others (docs/GYM.md §2): what each goal asks for,
 * which exercises somebody can do and how much time one takes. Pure.
 */
import type { AthleteLevel, BodyArea } from '../types';
import { PREVENTION, PREVENTS } from './exercises/prevention';
import type { BlockKind, Equipment, Exercise, GymGoal, GymPlace, Muscle, Pattern, TableItem } from './types';

/** One person, as the tables see them. Injuries arrive already as exercises that are out (`excludedIds`). */
export interface JointMember {
  id: string;
  goal: GymGoal;
  level: AthleteLevel;
  excluded: readonly string[];
  /** Weight to use by exercise id (`startingWeights`); the exercises in it are also preferred, so that the weight can go up. */
  kg: Readonly<Record<string, number>>;
  /** How the work without weight goes up (`versionsFor`). */
  versions?: Versions;
  /** Hard bike or run today or tomorrow: fewer sets of legs (the taxing ones go out with `excludedIds`). */
  legsEasy?: boolean;
  /** Patterns whose turn it is (the A/B rotation). */
  first?: readonly Pattern[];
}

/** By exercise id: 1 = the version whose turn it is, 2 = mastered with nothing harder to go to (more of it), -1 = already too easy. */
export type Versions = Readonly<Record<string, 1 | 2 | -1>>;

export interface JointOptions {
  minutes: number;
  place: GymPlace;
  /** At home. At the gym everything counts. */
  equipment: readonly Equipment[];
  /** No jumps or knocks on the floor. */
  quiet?: boolean;
  seed?: number;
}

/** Seconds to put one thing away and get in place for the next. */
const CHANGE_SEC = 20;
export const LEVEL: Readonly<Record<AthleteLevel, number>> = { beginner: 1, intermediate: 2, advanced: 3 };

type Range = readonly [number, number];
const SCHEMES: Readonly<Record<GymGoal, { sets: Range; reps: Range; rest: Range; exercises: number }>> = {
  strength: { sets: [3, 5], reps: [4, 6], rest: [120, 180], exercises: 6 },
  muscle: { sets: [3, 4], reps: [8, 12], rest: [60, 90], exercises: 7 },
  fit: { sets: [2, 3], reps: [10, 15], rest: [30, 60], exercises: 8 },
  endurance: { sets: [3, 3], reps: [6, 10], rest: [60, 120], exercises: 7 },
  prevention: { sets: [2, 3], reps: [10, 15], rest: [30, 45], exercises: 9 },
  mobility: { sets: [1, 3], reps: [6, 10], rest: [10, 20], exercises: 12 },
};

/** What serves each goal, the most important first. */
export const GOAL_PATTERNS: Readonly<Record<GymGoal, readonly Pattern[]>> = {
  strength: ['squat', 'push', 'hinge', 'row', 'core', 'press', 'lunge', 'pull', 'side_core', 'glute', 'calf', 'arms'],
  muscle: ['squat', 'push', 'row', 'hinge', 'press', 'pull', 'arms', 'core', 'lunge', 'glute', 'calf', 'side_core'],
  fit: ['squat', 'push', 'hinge', 'row', 'core', 'lunge', 'press', 'pull', 'side_core', 'glute', 'jump', 'calf', 'arms'],
  endurance: ['squat', 'core', 'hinge', 'row', 'lunge', 'calf', 'side_core', 'glute', 'pull', 'jump', 'push'],
  // Swimming, cycling and running are all in the first ones, and in the first two of each half of the rotation.
  prevention: ['calf', 'arms', 'glute', 'row', 'core', 'hinge', 'side_core', 'lunge', 'push', 'press', 'squat'],
  mobility: ['mobility', 'stretch'],
};

export type Region = 'legs' | 'push' | 'pull' | 'arms' | 'core' | 'mobility' | 'stretch';
const REGIONS: Readonly<Record<Pattern, Region>> = {
  squat: 'legs', hinge: 'legs', lunge: 'legs', glute: 'legs', calf: 'legs', jump: 'legs',
  push: 'push', press: 'push', row: 'pull', pull: 'pull', arms: 'arms', core: 'core', side_core: 'core',
  warmup: 'mobility', mobility: 'mobility', stretch: 'stretch',
};
export const regionOf = (exercise: Exercise): Region => REGIONS[exercise.pattern];
const SMALL = new Set<Pattern>(['calf', 'arms', 'core', 'side_core']);
/** Exercises that complement: never the heavy work of the day while there is another. */
export const ACCESSORIES: ReadonlySet<string> = new Set([
  'wall-sit', 'leg-extension', 'leg-curl', 'good-morning', 'kettlebell-swing', 'tibialis-raise', 'dumbbell-fly', 'wall-slide', 'lateral-raise', 'prone-ytw', 'band-pull-apart',
  'renegade-row', 'face-pull', 'reverse-fly', 'dead-hang', 'straight-arm-pulldown', 'dumbbell-pullover', 'kettlebell-pullover', 'band-external-rotation',
  ...PREVENTION.map((e) => e.id),
]);

export const isLegs = (exercise: Exercise): boolean => regionOf(exercise) === 'legs';

/** Few repetitions, and never next to a hard session of legs: the jumps, and what leaves the hamstrings or the groin sore for days. */
const NORDIC = 'nordic-curl';
const isTaxing = (exercise: Exercise): boolean => exercise.pattern === 'jump' || exercise.id === NORDIC || exercise.id === 'copenhagen-plank';

/** Ids that are out for somebody: what loads an injured area and, before or after a hard session of legs, the taxing ones. */
export function excludedIds(injured: readonly BodyArea[], legsEasy: boolean, exercises: readonly Exercise[]): string[] {
  return exercises.filter((e) => e.stress.some((area) => injured.includes(area)) || (legsEasy && isTaxing(e))).map((e) => e.id);
}

/** Whether this person can do it here: equipment, level, exclusions and noise. A version they have earned may be one level above theirs, never a jump. */
export function canDo(exercise: Exercise, member: Pick<JointMember, 'level' | 'excluded' | 'versions'>, opts: JointOptions): boolean {
  const earned = (member.versions?.[exercise.id] ?? 0) > 0 && exercise.pattern !== 'jump';
  return (
    exercise.level <= LEVEL[member.level] + (earned ? 1 : 0) &&
    (opts.place === 'gym' || exercise.equipment.every((e) => opts.equipment.includes(e))) &&
    !(opts.quiet && exercise.loud) &&
    !member.excluded.includes(exercise.id)
  );
}

/** Whether it is main work for this goal. */
export const serves = (exercise: Exercise, goal: GymGoal): boolean =>
  exercise.kind === (goal === 'mobility' ? 'mobility' : 'strength') && GOAL_PATTERNS[goal].includes(exercise.pattern) && (goal !== 'prevention' || exercise.id in PREVENTS);

/** Needs neither few repetitions nor long rests: small muscles, complements, and four squats without weight are not strength work. */
const isLight = (exercise: Exercise): boolean => SMALL.has(exercise.pattern) || ACCESSORIES.has(exercise.id) || (!exercise.load && exercise.level < 3 && exercise.pattern !== 'jump');

/** The range of repetitions of an exercise in the main work. */
export function repsFor(exercise: Exercise, goal: GymGoal): { min: number; max: number } {
  const [min, max] = SCHEMES[goal].reps;
  if (goal === 'mobility') return exercise.perSide ? { min: 6, max: 6 } : { min: 8, max: 8 };
  if (isTaxing(exercise)) return { min: 4, max: 6 };
  return isLight(exercise) ? { min: Math.max(8, min), max: Math.max(12, max) } : { min, max };
}

/** How far an exercise can grow to fill the time. */
export interface Limits {
  sets: number;
  restSec: number;
  sec: number;
}

export function limitsOf(exercise: Exercise, member: Pick<JointMember, 'goal' | 'level' | 'legsEasy' | 'versions'>, block: BlockKind): Limits {
  if (block !== 'main') return { sets: 2, restSec: 0, sec: block === 'cooldown' ? 45 : 40 };
  const { sets, rest } = SCHEMES[member.goal];
  if (member.goal === 'mobility') return { sets: sets[1], restSec: rest[1], sec: 60 };
  return {
    sets: member.legsEasy && isLegs(exercise) ? 2 : member.level === 'beginner' ? Math.min(sets[1], member.versions?.[exercise.id] === 2 ? 4 : 3) : sets[1],
    restSec: isLight(exercise) ? Math.max(60, rest[0] / 2) : rest[1],
    sec: exercise.perSide ? 40 : 60,
  };
}

/** What this person does of an exercise, at its shortest: the plan grows it afterwards if there is time. */
export function prescribe(exercise: Exercise, member: Pick<JointMember, 'goal' | 'level' | 'kg' | 'legsEasy' | 'versions'>, block: BlockKind): TableItem {
  const base = { block, exerciseId: exercise.id };
  const timed = exercise.measure === 'time';
  if (block !== 'main') {
    const reps = exercise.perSide ? 6 : 10;
    return { ...base, sets: 1, reps: timed ? null : { min: reps, max: reps }, sec: timed ? (block === 'cooldown' ? 30 : exercise.perSide ? 20 : 30) : null, restSec: 0, kg: null };
  }
  const { sets, rest } = SCHEMES[member.goal];
  const hold = member.goal === 'mobility' ? 30 : exercise.perSide ? 20 + 5 * (LEVEL[member.level] - 1) : 20 + 10 * (LEVEL[member.level] - 1);
  return {
    ...base,
    sets: member.legsEasy && isLegs(exercise) ? Math.min(2, sets[0]) : sets[0],
    reps: timed ? null : repsFor(exercise, member.goal),
    sec: timed ? (member.versions?.[exercise.id] === 2 ? limitsOf(exercise, member, block).sec : hold) : null,
    // Each repetition of it is a maximal one, whatever the goal.
    restSec: exercise.id === NORDIC ? Math.max(90, rest[0]) : isLight(exercise) ? Math.min(60, rest[0]) : rest[0],
    kg: exercise.load ? (member.kg[exercise.id] ?? null) : null,
  };
}

export const exerciseCap = (goal: GymGoal, level: AthleteLevel): number => {
  const { exercises } = SCHEMES[goal];
  return level === 'beginner' ? Math.round(exercises * 0.7) : exercises;
};

/** Real seconds of an item: every set with its rest, both sides, and getting in place. */
export function itemSeconds(item: TableItem, exercise: Exercise | undefined): number {
  const once = item.reps ? ((item.reps.min + item.reps.max) / 2) * (exercise?.repSec ?? 3) : (item.sec ?? 0);
  return item.sets * (once * (exercise?.perSide ? 2 : 1) + item.restSec) + CHANGE_SEC;
}

/** 0-1, always the same for the same seed and id (FNV-1a with a final mix). */
function jitter(seed: number, id: string): number {
  let h = 2166136261;
  for (const char of `${seed}:${id}`) h = Math.imul(h ^ char.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

/** How well a main exercise suits somebody; the seed only decides between similar ones. */
export function suits(exercise: Exercise, member: JointMember, seed: number): number {
  const prevention = member.goal === 'prevention';
  const weights = member.goal === 'fit' || prevention ? 1 : 2.5;
  const { primary, secondary } = exercise.muscles;
  const version = member.versions?.[exercise.id] ?? 0;
  const barbellNovice = member.level === 'beginner' && exercise.equipment.includes('barbell');
  return (
    (exercise.load && regionOf(exercise) !== 'core' ? weights : 0) +
    // Several muscles at once before one alone.
    Math.min(3, primary.length + secondary.length) -
    (ACCESSORIES.has(exercise.id) && !prevention ? 6 : 0) +
    ((member.goal === 'endurance' || prevention) && exercise.perSide && isLegs(exercise) ? 1 : 0) +
    // Work with weight gets harder with the weight: from intermediate on, a rarer lift is not better than the basic ones.
    (exercise.level >= (exercise.load ? Math.min(2, LEVEL[member.level]) : LEVEL[member.level]) ? 0.7 : 0) +
    // With a bench the press goes all the way down, on the floor only half.
    (exercise.pattern === 'push' && exercise.equipment.includes('bench') ? 1 : 0) +
    // Heavy on one leg, the balance gives up before the strength.
    (member.goal === 'strength' && exercise.pattern === 'hinge' && exercise.equipment.includes('barbell') ? 1.5 : 0) +
    (exercise.id in member.kg ? 1 : 0) +
    // Between both, more than anything the seed can say.
    (version === 2 ? 0 : 2 * version) -
    (barbellNovice ? 2 : 0) +
    jitter(seed, exercise.id) * 2
  );
}

export const primaryOf = (exercises: readonly Exercise[]): Set<Muscle> => new Set(exercises.flatMap((e) => e.muscles.primary));

/** Preference for the warm-up and the cooldown: the muscles of the day, without repeating. */
export function prepares(exercise: Exercise, worked: ReadonlySet<Muscle>, done: ReadonlySet<Muscle>, seed: number): number {
  const { primary, secondary } = exercise.muscles;
  const count = (muscles: readonly Muscle[], set: ReadonlySet<Muscle>) => muscles.filter((m) => set.has(m)).length;
  return Math.min(2, count(primary, worked)) + 0.3 * count(secondary, worked) - 1.5 * count(primary, done) + jitter(seed, exercise.id);
}
