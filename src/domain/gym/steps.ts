/**
 * A table as the steps of a workout and back (docs/GYM.md §2). An app without the guided session reads them as any
 * other exercise (name, sets × dose, cue); the exercise, its rest and its weight travel in them too. Pure.
 */
import type { Intensity, ISODate, Workout, WorkoutDraft, WorkoutStep } from '../types';
import { EXERCISES } from './catalogue';
import { alternatives, buildTable, memberOf, replaceItem, tableMinutes, withMinutes, type TableInput } from './generator';
import { canDo, itemSeconds } from './rules';
import type { BlockKind, Exercise, GymGoal, GymTable, TableItem } from './types';

const KIND: Readonly<Record<BlockKind, WorkoutStep['kind']>> = { warmup: 'warmup', main: 'work', cooldown: 'cooldown' };
const CUE_MAX = 200;
const EFFORT: Readonly<Record<GymGoal, Intensity>> = { strength: 'tempo', muscle: 'tempo', fit: 'endurance', endurance: 'endurance', prevention: 'endurance', mobility: 'recovery' };
const TITLES: Readonly<Record<GymGoal, string>> = {
  strength: 'Fuerza',
  muscle: 'Fuerza para ganar músculo',
  fit: 'Fuerza para estar en forma',
  endurance: 'Fuerza para tu deporte',
  prevention: 'Fuerza para prevenir lesiones',
  mobility: 'Movilidad',
};
/** A stored table whose real time is further than this from the session was resized: it is made again. */
const RESIZED = 0.2;

const doseOf = ({ reps, sec }: TableItem): string => (reps ? (reps.min < reps.max ? `${reps.min}–${reps.max}` : `${reps.max}`) : `${sec ?? 0}"`);

function cueOf(item: TableItem, exercise: Exercise | undefined): string {
  const parts = [item.kg === null ? '' : `Con ${String(item.kg).replace('.', ',')} kg.`, exercise?.perSide ? 'Por cada lado.' : '', exercise?.care ?? ''];
  return parts.filter(Boolean).join(' ').slice(0, CUE_MAX);
}

const cents = (n: number): number => Math.round(n * 100) / 100;

/** The minutes of the steps add up to the ones of the table: what is left over goes to the first exercise of one set. */
export function tableSteps(table: GymTable, exercises: readonly Exercise[] = EXERCISES): WorkoutStep[] {
  const scale = table.minutes / (tableMinutes(table, exercises) || 1);
  const steps = table.items.map((item): WorkoutStep => {
    const exercise = exercises.find((e) => e.id === item.exerciseId);
    const cue = cueOf(item, exercise);
    return {
      kind: KIND[item.block],
      durationMin: cents((itemSeconds(item, exercise) / 60 / item.sets) * scale),
      intensity: item.block === 'main' ? EFFORT[table.goal] : 'recovery',
      ...(item.sets > 1 ? { repeat: item.sets } : {}),
      note: exercise?.name ?? item.exerciseId,
      dose: doseOf(item),
      ...(cue ? { cue } : {}),
      exercise: item.exerciseId,
      restSec: item.restSec,
    };
  });
  const total = steps.reduce((sum, s) => sum + (s.durationMin ?? 0) * (s.repeat ?? 1), 0);
  const single = Math.max(0, steps.findIndex((s) => !s.repeat));
  return steps.map((s, i) => (i === single ? { ...s, durationMin: cents((s.durationMin ?? 0) + (table.minutes - total) / (s.repeat ?? 1)) } : s));
}

/** The exercise of a step, or null when it is not one (a plain warm-up, a session without a table). */
function itemOf(step: WorkoutStep): TableItem | null {
  const dose = /^(\d+)(?:[–-](\d+))?(")?$/.exec(step.dose ?? '');
  if (!step.exercise || !dose) return null;
  const min = Number(dose[1]);
  const kg = /^Con (\d+(?:,\d+)?) kg\./.exec(step.cue ?? '')?.[1];
  return {
    block: step.kind === 'warmup' ? 'warmup' : step.kind === 'cooldown' ? 'cooldown' : 'main',
    exerciseId: step.exercise,
    sets: step.repeat ?? 1,
    reps: dose[3] ? null : { min, max: Number(dose[2] ?? min) },
    sec: dose[3] ? min : null,
    restSec: step.restSec ?? 0,
    kg: kg ? Number(kg.replace(',', '.')) : null,
  };
}

/** The table inside the steps of a workout, null when they have no exercises. */
export function tableFromSteps(steps: readonly WorkoutStep[], goal: GymGoal, minutes: number): GymTable | null {
  const items = steps.flatMap((s) => itemOf(s) ?? []);
  return items.length > 0 ? { goal, minutes, items } : null;
}

export function tableDraft(table: GymTable, date: ISODate, exercises: readonly Exercise[] = EXERCISES): WorkoutDraft {
  return {
    date,
    sport: table.goal === 'mobility' ? 'mobility' : 'strength',
    title: TITLES[table.goal],
    durationMin: table.minutes,
    intensity: EFFORT[table.goal],
    steps: tableSteps(table, exercises),
  };
}

type GymWorkout = Pick<Workout, 'sport' | 'durationMin' | 'intensity' | 'steps'>;

/** What a session of the plan asks for: a heavy one is strength for who trains for a sport, and a light one never is. */
function goalFor(workout: GymWorkout, goal: GymGoal): GymGoal {
  if (workout.sport === 'mobility') return 'mobility';
  if (goal === 'mobility' || workout.intensity === 'recovery') return 'fit';
  const heavy = workout.intensity !== 'endurance';
  if (goal === 'endurance' && heavy) return 'strength';
  return goal === 'strength' && !heavy ? 'endurance' : goal;
}

/**
 * The table of a strength or mobility session: its own, with what cannot be done today changed and the weights of
 * today, or a new one for its minutes and intensity when it has none. `input.goal` is the athlete's.
 */
export function tableForWorkout(workout: GymWorkout, input: Omit<TableInput, 'minutes'>, exercises: readonly Exercise[] = EXERCISES): GymTable {
  const goal = goalFor(workout, input.goal);
  const mine: TableInput = { ...input, goal, minutes: workout.durationMin, legsEasy: input.legsEasy || workout.intensity === 'recovery' };
  const fresh = buildTable(mine, exercises);
  const stored = tableFromSteps(workout.steps, goal, workout.durationMin);
  if (!stored) return fresh;

  const me = memberOf('me', mine, exercises);
  // Whoever chose a harder exercise keeps it.
  const possible = (id: string) => exercises.some((e) => e.id === id && canDo(e, { ...me, level: 'advanced' }, mine));
  let table = stored;
  for (let i = 0; i < stored.items.length; i += 1) {
    const other = possible(stored.items[i]!.exerciseId) ? undefined : alternatives(table, i, mine, exercises)[0];
    if (other) table = replaceItem(table, i, other.id, mine, exercises);
  }
  const mainAndOwn = table.items.filter((item) => possible(item.exerciseId)).map((item) => ({ ...item, kg: me.kg[item.exerciseId] ?? item.kg }));
  /** A warm-up or cooldown that is only minutes gets today's exercises. */
  const plain = (kind: 'warmup' | 'cooldown') =>
    workout.steps.some((s) => s.kind === kind && !s.exercise) ? fresh.items.filter((i) => i.block === kind && !mainAndOwn.some((own) => own.exerciseId === i.exerciseId)) : [];
  const items = [...plain('warmup'), ...mainAndOwn, ...plain('cooldown')];
  const resized = Math.abs(tableMinutes({ items }, exercises) - workout.durationMin) > workout.durationMin * RESIZED;
  return resized ? fresh : withMinutes(goal, workout.durationMin, items, exercises);
}
