/** A table for one person (docs/GYM.md §2): warm-up, main work and cooldown that fit the minutes. Pure and deterministic. */
import { diffDays } from '../dates';
import type { AthleteLevel, BodyArea, ISODate } from '../types';
import { EXERCISES } from './catalogue';
import { buildJointPlan } from './pair';
import { startingWeights, versionsFor } from './progression';
import { canDo, excludedIds, GOAL_PATTERNS, itemSeconds, prescribe, regionOf, serves, suits, type JointMember, type JointOptions } from './rules';
import type { Exercise, ExerciseLog, GymGoal, GymTable, Pattern, TableItem } from './types';

export interface TableInput extends JointOptions {
  goal: GymGoal;
  level: AthleteLevel;
  today: ISODate;
  /** Areas with an injury or a niggle: whatever loads them is out. */
  injured?: readonly BodyArea[];
  /** Exercises the athlete does not want. */
  excluded?: readonly string[];
  /** Key bike or run session today or tomorrow. */
  legsEasy?: boolean;
  logs?: readonly ExerciseLog[];
  /** `GymSettings.progress` (default true). */
  progress?: boolean;
  /** «Hoy me siento fuerte». */
  strong?: boolean;
}

const ME = 'me';
/** The table keeps the minutes asked for when it is this close to them. */
const TOLERANCE = 0.1;
const HALVES: readonly (readonly Pattern[])[] = [
  ['squat', 'push', 'row', 'lunge', 'core', 'calf', 'jump'],
  ['hinge', 'press', 'pull', 'glute', 'side_core', 'arms'],
];

/**
 * More than one session a week: today goes the half (A or B) that has waited longest. With nothing in
 * the last six days it is one a week, and everything goes in.
 */
function halfOfToday(goal: GymGoal, logs: readonly ExerciseLog[], today: ISODate, exercises: readonly Exercise[]): readonly Pattern[] | undefined {
  if (goal === 'mobility') return undefined;
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const days = new Map<Pattern, number>();
  for (const log of logs) {
    const exercise = byId.get(log.exerciseId);
    const ago = diffDays(today, log.date);
    if (exercise?.kind === 'strength' && ago >= 0) days.set(exercise.pattern, Math.min(ago, days.get(exercise.pattern) ?? 14));
  }
  const newest = Math.min(14, ...days.values());
  if (newest > 6) return undefined;
  // The middle one of what has been done: a pattern that never or hardly ever fits in the table would wait forever.
  const waited = (half: readonly Pattern[]) => {
    const mine = half.flatMap((p) => (GOAL_PATTERNS[goal].includes(p) ? (days.get(p) ?? []) : [])).sort((a, b) => a - b);
    return mine[Math.floor(mine.length / 2)] ?? 14;
  };
  // As long both: the one the last session did less of.
  const share = (half: readonly Pattern[]) => {
    const mine = half.filter((p) => GOAL_PATTERNS[goal].includes(p));
    return mine.filter((p) => days.get(p) === newest).length / mine.length;
  };
  const [a, b] = [HALVES[0]!, HALVES[1]!];
  return (waited(b) - waited(a) || share(a) - share(b)) > 0 ? b : a;
}

/** The athlete of a table, as the joint plans see them: also the part of their card that is about exercises. */
export function memberOf(id: string, input: TableInput, exercises: readonly Exercise[] = EXERCISES): JointMember {
  const { goal, level, today, legsEasy = false, logs = [], progress = true, strong } = input;
  const excluded = [...(input.excluded ?? []), ...excludedIds(input.injured ?? [], legsEasy, exercises)];
  return {
    id,
    goal,
    level,
    legsEasy,
    excluded,
    kg: startingWeights(goal, logs, { today, progress, strong }, exercises),
    versions: progress ? versionsFor(logs, today, level, exercises.filter((e) => serves(e, goal) && canDo(e, { level, excluded, versions: { [e.id]: 1 } }, input))) : {},
    first: halfOfToday(goal, logs, today, exercises),
  };
}

/** Minutes the table really takes. */
export function tableMinutes(table: Pick<GymTable, 'items'>, exercises: readonly Exercise[] = EXERCISES): number {
  return table.items.reduce((sum, item) => sum + itemSeconds(item, exercises.find((e) => e.id === item.exerciseId)), 0) / 60;
}

/** The minutes asked for, or the real ones when too little could be found to fill them. */
export function withMinutes(goal: GymGoal, minutes: number, items: TableItem[], exercises: readonly Exercise[] = EXERCISES): GymTable {
  const real = tableMinutes({ items }, exercises);
  return { goal, minutes: Math.abs(real - minutes) <= minutes * TOLERANCE ? minutes : Math.max(1, Math.round(real)), items };
}

export function buildTable(input: TableInput, exercises: readonly Exercise[] = EXERCISES): GymTable {
  const plan = buildJointPlan([memberOf(ME, input, exercises)], input, exercises);
  return withMinutes(input.goal, input.minutes, plan.slots.flatMap((slot) => slot.items[ME] ?? []), exercises);
}

/** What can go instead of an exercise of the table, the most alike first. */
export function alternatives(table: GymTable, index: number, input: TableInput, exercises: readonly Exercise[] = EXERCISES): Exercise[] {
  const item = table.items[index];
  const now = exercises.find((e) => e.id === item?.exerciseId);
  if (!item || !now) return [];
  const me = { ...memberOf(ME, input, exercises), goal: table.goal };
  const inTable = new Set(table.items.map((i) => i.exerciseId));
  const alike = (e: Exercise) =>
    (e.pattern === now.pattern ? 20 : 0) + (e.id === now.easier || e.id === now.harder ? 5 : 0) + e.muscles.primary.filter((m) => now.muscles.primary.includes(m)).length * 2 + suits(e, me, input.seed ?? 0);
  return exercises
    .filter((e) => !inTable.has(e.id) && canDo(e, me, input) && (item.block === 'main' ? serves(e, table.goal) : e.kind === now.kind) && regionOf(e) === regionOf(now))
    .sort((a, b) => alike(b) - alike(a));
}

/** The table with another exercise in that place: same sets, its own repetitions and weight. */
export function replaceItem(table: GymTable, index: number, exerciseId: string, input: TableInput, exercises: readonly Exercise[] = EXERCISES): GymTable {
  const old = table.items[index];
  const exercise = exercises.find((e) => e.id === exerciseId);
  if (!old || !exercise) return table;
  const item = { ...prescribe(exercise, { ...memberOf(ME, input, exercises), goal: table.goal }, old.block), sets: old.sets };
  return withMinutes(table.goal, table.minutes, table.items.map((i, at) => (at === index ? item : i)), exercises);
}
