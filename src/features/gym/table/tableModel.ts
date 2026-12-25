/** What the table says of each exercise, and what the athlete changes of it. Pure. */
import { replaceItem, type TableInput } from '@/domain/gym/generator';
import { GYM_GOALS, type Exercise, type GymTable, type Prescription } from '@/domain/gym/types';

export const kgText = (kg: number): string => `${String(kg).replace('.', ',')} kg`;

/** «22,5 kg», «10 kg por mano». */
export const loadText = (kg: number, exercise: Exercise): string => `${kgText(kg)}${exercise.load === 'each' ? ' por mano' : ''}`;

type Dose = Pick<Prescription, 'sets' | 'reps' | 'sec'>;

const range = ({ reps }: Dose, to: string): string => (reps ? (reps.min < reps.max ? `${reps.min}${to}${reps.max}` : `${reps.max}`) : '');

/** «3 × 8-10», «2 × 30" por lado», «10 repeticiones». */
export function doseText(dose: Dose, perSide = false): string {
  const amount = dose.reps ? range(dose, '-') : `${dose.sec ?? 0}"`;
  const text = dose.sets > 1 ? `${dose.sets} × ${amount}` : dose.reps ? `${amount} repeticiones` : amount;
  return perSide ? `${text} por lado` : text;
}

/** The same for VoiceOver. */
export function doseSpoken(dose: Dose, perSide = false): string {
  const amount = dose.reps ? `${range(dose, ' a ')} repeticiones` : `${dose.sec ?? 0} segundos`;
  return `${dose.sets > 1 ? `${dose.sets} series de ` : ''}${amount}${perSide ? ' por lado' : ''}`;
}

/** Kilos as typed: null = none, undefined = not a weight. */
export function parseKg(text: string): number | null | undefined {
  const typed = text.trim();
  if (!typed) return null;
  const kg = Math.round(Number(typed.replace(',', '.')) * 100) / 100;
  return kg > 0 && kg <= 500 ? kg : undefined;
}

export interface TableEdits {
  /** Exercise that was there → the one instead, in the order they were changed. */
  swaps: readonly (readonly [from: string, to: string])[];
  /** Weights written by hand, by exercise. */
  kg: Readonly<Record<string, number | null>>;
}
export const NO_EDITS: TableEdits = { swaps: [], kg: {} };

/** The changes go on top of the table, so that «Hoy me siento fuerte» can make it again without losing them. */
export function editedTable(table: GymTable, { swaps, kg }: TableEdits, input: TableInput): GymTable {
  const swapped = swaps.reduce((now, [from, to]) => replaceItem(now, now.items.findIndex((i) => i.exerciseId === from), to, input), table);
  return { ...swapped, items: swapped.items.map((item) => (item.exerciseId in kg ? { ...item, kg: kg[item.exerciseId] ?? null } : item)) };
}

/** `/gym/table?workoutId=` or `?goal=&place=&minutes=`. */
export interface TableParams {
  workoutId?: string;
  goal?: string;
  place?: string;
  minutes?: string;
}

/** What the address asks for; anything it does not say, or says wrong, is the athlete's. An easy day stays easy. */
export function askedFor({ goal, place, minutes }: TableParams, input: TableInput & { easy?: boolean }): TableInput {
  const asked = Number(minutes);
  const wanted = GYM_GOALS.find((g) => g === goal) ?? input.goal;
  return {
    ...input,
    goal: input.easy && wanted !== 'mobility' ? 'fit' : wanted,
    place: place === 'home' || place === 'gym' ? place : input.place,
    minutes: Number.isInteger(asked) && asked >= 5 && asked <= 180 ? asked : input.minutes,
  };
}
