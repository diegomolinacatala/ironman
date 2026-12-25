// GENERATED MIRROR of src/domain/nutritionTargets.ts — do not edit here.
// Edit the app file and run `node scripts/sync-domain-mirror.mjs` (checked by mirror.test.ts).
/**
 * What a day of training asks for: a RANGE of carbs, protein and kcal from the
 * athlete's weight and the sessions of the day. General guidance for healthy
 * adults who train, not a weight-loss plan: on the longest days it can still fall short of what was spent.
 *
 * Bands: ACSM/AND/DC joint position (Thomas, Erdman & Burke 2016): carbs 3–5
 * g/kg on light days, 5–7 around one hour, 6–10 for 1–3 h, 8–12 above 4 h, 10–12
 * when loading before a long race (8–10 here, easier to eat); protein 1.2–2.0 g/kg. kcal follow from the
 * macros, so the numbers always add up.
 *
 * PURE and mirrored to supabase/functions/_shared/planning/domain: import only types and dates.
 */
import { addDays } from './dates.ts';
import type { Allergen, Diet, FuelLevel, ISODate, Intensity, RaceDistance, Sport } from './types.ts';

export interface Range {
  min: number;
  max: number;
}

export interface DayTarget {
  level: FuelLevel;
  carbsG: Range;
  proteinG: Range;
  kcal: Range;
}

/** The part of a workout the target reads. */
export interface FuelSession {
  date: ISODate;
  sport: Sport;
  durationMin: number;
  intensity: Intensity;
  status: string;
  completed: { durationMin?: number } | null;
}

export interface FuelRace {
  date: ISODate;
  distance: RaceDistance;
}

export const FUEL_LEVEL_LABEL: Readonly<Record<FuelLevel, string>> = {
  rest: 'Día de descanso',
  easy: 'Día suave',
  moderate: 'Día medio',
  long: 'Día largo',
  very_long: 'Día muy largo',
  load: 'Carga de hidratos',
};

export const DIET_LABEL: Readonly<Record<Diet, string>> = {
  omnivore: 'De todo',
  pescatarian: 'Pescado, sin carne',
  vegetarian: 'Vegetariana',
  vegan: 'Vegana',
};

/** The 14 allergens of EU rules, as Spanish labels name them. */
export const ALLERGEN_LABEL: Readonly<Record<Allergen, string>> = {
  gluten: 'Gluten',
  crustaceans: 'Crustáceos',
  eggs: 'Huevos',
  fish: 'Pescado',
  peanuts: 'Cacahuetes',
  soy: 'Soja',
  milk: 'Lácteos',
  nuts: 'Frutos secos',
  celery: 'Apio',
  mustard: 'Mostaza',
  sesame: 'Sésamo',
  sulphites: 'Sulfitos',
  lupin: 'Altramuces',
  molluscs: 'Moluscos',
};

/** Weight accepted by the app and the database. */
export const WEIGHT_MIN_KG = 35;
export const WEIGHT_MAX_KG = 200;
/** g/kg over the whole body weight overshoots for big bodies: the tables stop here. */
const REFERENCE_WEIGHT_MAX_KG = 100;
/** And it falls short for small ones, whose resting needs do not shrink as much. */
const REFERENCE_WEIGHT_MIN_KG = 45;

const CARBS_PER_KG: Readonly<Record<FuelLevel, readonly [number, number]>> = {
  rest: [3.5, 5],
  easy: [4, 5.5],
  moderate: [5, 7],
  long: [7, 9],
  very_long: [8, 12],
  load: [8, 10],
};
const PROTEIN_PER_KG: readonly [number, number] = [1.6, 2];
const FAT_PER_KG: readonly [number, number] = [1, 1.3];

/** Minutes of easy endurance one minute of each intensity counts as. */
const INTENSITY_FACTOR: Readonly<Record<Intensity, number>> = {
  recovery: 0.8,
  endurance: 1,
  tempo: 1.2,
  threshold: 1.3,
  vo2: 1.3,
  race: 1.4,
};
/** Strength and mobility spend less glycogen than their minutes say. */
const SPORT_FACTOR: Partial<Record<Sport, number>> = { rest: 0, mobility: 0, strength: 0.6 };

/** Races long enough to arrive with the stores full, and how many days before. */
const LOADING_DAYS: Partial<Record<RaceDistance, number>> = { half: 1, full: 2, run_marathon: 2 };

/** Race day asks for its own effort even if nobody planned the session. */
const RACE_DAY_LEVEL: Partial<Record<RaceDistance, FuelLevel>> = { olympic: 'moderate', half: 'very_long', full: 'very_long', run_half: 'moderate', run_marathon: 'long' };

function sessionLoad(w: FuelSession): number {
  if (w.status === 'skipped') return 0;
  const minutes = w.completed?.durationMin ?? w.durationMin;
  return Math.max(0, minutes) * (SPORT_FACTOR[w.sport] ?? 1) * INTENSITY_FACTOR[w.intensity];
}

const FUEL_LEVELS_UP: readonly FuelLevel[] = ['rest', 'easy', 'moderate', 'long', 'very_long'];

function levelOfLoad(load: number): FuelLevel {
  if (load < 20) return 'rest';
  if (load < 60) return 'easy';
  if (load < 120) return 'moderate';
  if (load < 240) return 'long';
  return 'very_long';
}

export function fuelLevel(date: ISODate, sessions: readonly FuelSession[], races: readonly FuelRace[] = []): FuelLevel {
  const loading = races.some((r) => {
    const days = LOADING_DAYS[r.distance] ?? 0;
    return date < r.date && date >= addDays(r.date, -days);
  });
  if (loading) return 'load';
  const load = sessions.filter((w) => w.date === date).reduce((sum, w) => sum + sessionLoad(w), 0);
  const trained = levelOfLoad(load);
  return races
    .filter((r) => r.date === date)
    .map((r) => RACE_DAY_LEVEL[r.distance] ?? 'easy')
    .reduce((top, level) => (FUEL_LEVELS_UP.indexOf(level) > FUEL_LEVELS_UP.indexOf(top) ? level : top), trained);
}

const to5 = (n: number): number => Math.round(n / 5) * 5;
const to50 = (n: number): number => Math.round(n / 50) * 50;

function perKg(weight: number, [min, max]: readonly [number, number]): Range {
  return { min: to5(weight * min), max: to5(weight * max) };
}

/** The weight the g/kg rules count with. Null without a usable one: no target is better than one made up. */
export function referenceKg(weightKg: number | null | undefined): number | null {
  if (weightKg == null || !(weightKg >= WEIGHT_MIN_KG && weightKg <= WEIGHT_MAX_KG)) return null;
  return Math.min(Math.max(weightKg, REFERENCE_WEIGHT_MIN_KG), REFERENCE_WEIGHT_MAX_KG);
}

export function dayTarget(weightKg: number | null | undefined, level: FuelLevel): DayTarget | null {
  const weight = referenceKg(weightKg);
  if (weight === null) return null;
  const carbsG = perKg(weight, CARBS_PER_KG[level]);
  const proteinG = perKg(weight, PROTEIN_PER_KG);
  const fat = perKg(weight, FAT_PER_KG);
  const kcal = (end: 'min' | 'max') => to50(4 * carbsG[end] + 4 * proteinG[end] + 9 * fat[end]);
  return { level, carbsG, proteinG, kcal: { min: kcal('min'), max: kcal('max') } };
}
