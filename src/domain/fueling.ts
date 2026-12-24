/**
 * What to eat and drink around a session: the icons of its card and the detail behind them
 * (rules and sources in docs/research/02 §12.1, contract in docs/ARCHITECTURE.md §44), and the
 * intake schedule of a race. General guidance for healthy adults, not medical or dietetic advice.
 */
import { todayISO } from './dates';
import { FUEL_FOODS, type FoodId, type FuelFoodId } from './foods';
import { referenceKg } from './nutritionTargets';
import { raceFamily, type RaceFamily } from './raceDay';
import { canEatFood, foodOf, type Restrictions } from './recipeMatch';
import type { RecipeIngredient } from './recipeTypes';
import type { Intensity, NutritionProfile, Race, Sport, Workout } from './types';
import { hoursOn, isOutdoorSession, minToTime, sessionWindow, timeToMin, type WeatherHour } from './weather';

/** One drawing each: what to eat or drink. */
export type FuelIconName = 'meal' | FuelFoodId | 'electrolytes' | 'water' | 'recovery';
export type FuelPhase = 'before' | 'during' | 'after';

/** A food of the example plate; no grams while the athlete's weight is unknown. */
export interface FuelPart {
  food: FoodId;
  grams: number | null;
}

export interface FuelItem {
  icon: FuelIconName;
  phase: FuelPhase;
  /** How many to carry (gels, guava pieces); 1 for the rest. */
  count: number;
  /** The icon in words: «2 geles». */
  name: string;
  /** «Antes, a las 18:00», «Durante, en los min 30 y 60». */
  when: string;
  /** «70 g de hidratos», «1,5 l de bebida isotónica». */
  what: string;
  /** Grams of each, concentration, why; null when `what` says it all. */
  how: string | null;
  /** A plate the athlete can eat that brings `what`; empty when there is none to offer. */
  example: readonly FuelPart[];
}

export interface FuelingInput {
  sport: Sport;
  durationMin: number;
  intensity: Intensity;
  startTime?: string | null;
}

/** «Tu alimentación», as far as these rules read it. */
export type Eater = Restrictions & Pick<NutritionProfile, 'weightKg'>;
/** Why the athlete will sweat more than usual. */
export type FuelHeat = 'outside' | 'indoors';

export interface FuelContext {
  /** Null = not known: amounts only, never a food that could carry an allergen. */
  profile?: Eater | null;
  heat?: FuelHeat | null;
  /** Minute of the day another session ends right before this one: no meal in the middle of it. */
  busyUntil?: number | null;
  /** Another demanding session within 8 h. */
  again?: { time: string; gapMin: number } | null;
}

// ---------------------------------------------------------------------------
// The rules
// ---------------------------------------------------------------------------

type Effort = 'easy' | 'hard';
const HARD: readonly Intensity[] = ['tempo', 'threshold', 'vo2', 'race'];

/** Session minutes from which each thing is worth it. An easy session spends less, so everything comes later. */
const FROM = {
  meal: { easy: 75, hard: 45 },
  carbs: { easy: 90, hard: 60 },
  recovery: { easy: 90, hard: 45 },
  water: { mild: 90, hot: 45 },
  electrolytes: { mild: 120, hot: 60 },
} as const;
const STRENGTH_RECOVERY_FROM = 30;
/** From here the bottle carries carbs too and the meal before doubles. */
const LONG_MIN = 150;
/** One 25 g piece every so often. */
const EVERY_MIN: Readonly<Record<Effort, number>> = { easy: 45, hard: 30 };
/** No intake in the last minutes: it would not be absorbed before finishing. */
const LAST_INTAKE_MARGIN_MIN = 15;

const ML_PER_HOUR = { mild: 500, hot: 700 } as const;
/** Ordinary isotonic drinks: 6 g of carbs per 100 ml. */
const ISOTONIC_G_PER_ML = 0.06;
const SODIUM = '300-600 mg de sodio';
/** Average sweat goes over 1.2 l/h from about here. */
const HOT_C = 25;
const HEAT_REASON: Readonly<Record<FuelHeat, string>> = { outside: 'Hará calor: ', indoors: 'Bajo techo sudas más: ' };

/** A meal needs about an hour per g/kg to sit well. */
const MEALS = { long: [{ lead: 120, perKg: 2 }, { lead: 60, perKg: 1 }], normal: [{ lead: 90, perKg: 1 }, { lead: 60, perKg: 1 }] } as const;
const SNACK_LEAD_MIN = 30;
/** Nobody gets up before to have breakfast: only something light. */
const EARLIEST_MEAL_MIN = 6 * 60 + 30;

const PROTEIN_PER_KG = 0.3;
const RECOVERY_WINDOW_MIN = 120;
const REFUEL_GAP_MIN = 8 * 60;
const REFUEL_HOURS = 4;

// ---------------------------------------------------------------------------
// Example plates
// ---------------------------------------------------------------------------

/** Groups of a plate for 70 kg: of each one, the first food the athlete can eat. */
type Plate = readonly (readonly RecipeIngredient<FoodId>[])[];
const PLATE_KG = 70;

const FRUIT: readonly RecipeIngredient<FoodId>[] = [{ food: 'banana', grams: 120 }, { food: 'orange', grams: 180 }, { food: 'apple', grams: 170 }];
/** 1 g of carbs per kg, low in fat and fibre. */
const MEAL_PLATE: Plate = [
  [{ food: 'bread', grams: 60 }, { food: 'riceCakes', grams: 40 }, { food: 'potato', grams: 200 }],
  [{ food: 'honey', grams: 15 }, { food: 'dates', grams: 16 }, { food: 'pear', grams: 160 }],
  FRUIT,
];
const SNACK_PLATE: Plate = [[...FRUIT, { food: 'riceCakes', grams: 24 }]];
/** 0.3 g of protein and 1 g of carbs per kg, good at any time of the day. */
const RECOVERY_PLATE: Plate = [
  [{ food: 'bread', grams: 80 }, { food: 'potato', grams: 300 }, { food: 'riceCakes', grams: 56 }],
  [
    { food: 'egg', grams: 110 },
    { food: 'quark', grams: 175 },
    { food: 'cannedTuna', grams: 56 },
    { food: 'tofu', grams: 100 },
    { food: 'chickpeas', grams: 180 },
    { food: 'pumpkinSeeds', grams: 45 },
  ],
  FRUIT,
];

/** Whole units («2 huevos») or steps of 5 g: nobody weighs 63 g of bread. */
function serving({ food, grams }: RecipeIngredient<FoodId>, scale: number): number {
  const unit = foodOf(food).unit?.grams;
  return unit ? Math.max(1, Math.round((grams * scale) / unit)) * unit : Math.max(5, roundTo5(grams * scale));
}

/** Empty when a whole group is out: a plate with a hole would not bring what it says. */
function plateFor(plate: Plate, scale: number | null, profile: Eater | null): FuelPart[] {
  if (!profile) return [];
  const chosen = plate.flatMap((group) => group.find(({ food }) => canEatFood(foodOf(food), profile)) ?? []);
  if (chosen.length < plate.length) return [];
  return chosen.map((part) => ({ food: part.food, grams: scale === null ? null : serving(part, scale) }));
}

// ---------------------------------------------------------------------------
// Before, during, after
// ---------------------------------------------------------------------------

function meal(w: FuelingInput, profile: Eater | null, earliest: number): FuelItem {
  const start = timeToMin(w.startTime);
  const fits = MEALS[w.durationMin >= LONG_MIN ? 'long' : 'normal'].find(({ lead }) => start === null || start - lead >= earliest);
  const lead = fits?.lead ?? SNACK_LEAD_MIN;
  const when = start === null ? `${lead === 120 ? '2 h' : `${lead} min`} antes` : `Antes, a las ${minToTime(start - lead)}`;
  const base = { icon: 'meal', phase: 'before', count: 1, when, how: null } as const;
  if (!fits) return { ...base, name: 'algo ligero', what: 'Algo ligero, 25 g de hidratos', example: plateFor(SNACK_PLATE, 1, profile) };
  const kg = referenceKg(profile?.weightKg);
  return {
    ...base,
    name: 'comida con hidratos',
    what: kg ? `${roundTo5(kg * fits.perKg)} g de hidratos` : `${fits.perKg} g de hidratos por kg de peso`,
    example: plateFor(MEAL_PLATE, kg ? (kg * fits.perKg) / PLATE_KG : null, profile),
  };
}

function pieceMinutes(durationMin: number, effort: Effort): number[] {
  if (durationMin < FROM.carbs[effort]) return [];
  const every = EVERY_MIN[effort];
  return Array.from({ length: Math.floor((durationMin - LAST_INTAKE_MARGIN_MIN) / every) }, (_, i) => (i + 1) * every);
}

/** Gels go down at any effort; chewing guava is for easy riding. If the athlete cannot eat one, the other; if neither, null. */
function pieceFor(sport: Sport, effort: Effort, profile: Eater | null): FuelFoodId | null {
  if (!profile) return 'gel';
  const chews = effort === 'easy' && sport !== 'run' && sport !== 'swim';
  const order: readonly FuelFoodId[] = chews ? ['guava', 'gel'] : ['gel', 'guava'];
  return order.find((id) => canEatFood(FUEL_FOODS[id], profile)) ?? null;
}

function pieces(w: FuelingInput, id: FuelFoodId, minutes: readonly number[], effort: Effort): FuelItem {
  const { unit, per100 } = FUEL_FOODS[id];
  const n = minutes.length;
  const what = `${n} ${n === 1 ? unit.one : unit.many}`;
  const each = n === 1 ? '' : ' cada uno';
  const carbs = `${Math.round((unit.grams * per100[1]) / 100)} g de hidratos`;
  const mix = effort === 'hard' && w.durationMin >= LONG_MIN ? ', con glucosa y fructosa' : '';
  const how = id === 'guava' ? `${unit.grams} g${each}, con ${carbs}, como un gel` : `${carbs}${each}${mix}`;
  return {
    icon: id,
    phase: 'during',
    count: n,
    name: what,
    when: n === 1 ? `Durante, en el min ${minutes[0]}` : n <= 3 ? `Durante, en los min ${minutesList(minutes)}` : `Durante, cada ${minutes[0]} min`,
    what,
    how: w.intensity === 'race' ? `${how}. Usa los mismos que en carrera` : how,
    example: [],
  };
}

function litres(ml: number): string {
  return ml < 1000 ? `${ml} ml` : `${String(ml / 1000).replace('.', ',')} l`;
}

/** `isotonic`: the bottle also carries carbs. */
function drink(w: FuelingInput, heat: FuelHeat | null, isotonic: boolean): FuelItem | null {
  const climate = heat ? 'hot' : 'mild';
  const salty = isotonic || w.durationMin >= FROM.electrolytes[climate];
  if (!salty && w.durationMin < FROM.water[climate]) return null;
  const perHour = ML_PER_HOUR[climate];
  const total = litres(Math.round((perHour * w.durationMin) / 60 / 50) * 50);
  const [name, what, carries] = isotonic
    ? ['bebida isotónica', `${total} de bebida isotónica`, `, con ${roundTo5(perHour * ISOTONIC_G_PER_ML)} g de hidratos y ${SODIUM}`]
    : salty
      ? ['electrolitos', `${total} con electrolitos`, `, con ${SODIUM}`]
      : ['agua', `${total} de agua`, ''];
  return {
    icon: salty ? 'electrolytes' : 'water',
    phase: 'during',
    count: 1,
    name,
    when: 'Durante, a sorbos',
    what,
    how: `${heat ? HEAT_REASON[heat] : ''}${perHour} ml por hora${carries}`,
    example: [],
  };
}

function recovery(profile: Eater | null, again: FuelContext['again']): FuelItem {
  const kg = referenceKg(profile?.weightKg);
  const refuel = again
    ? `Vuelves a entrenar a las ${again.time}: ${kg ? `${roundTo5(kg)} g de hidratos` : '1 g de hidratos por kg de peso'} por hora ${again.gapMin > REFUEL_HOURS * 60 ? `durante ${REFUEL_HOURS} horas` : 'hasta entonces'}`
    : null;
  return {
    icon: 'recovery',
    phase: 'after',
    count: 1,
    name: 'proteína e hidratos',
    when: 'Después, en menos de 2 h',
    what: `${kg ? roundTo5(kg * PROTEIN_PER_KG) : '15-25'} g de proteína e hidratos`,
    how: refuel,
    example: plateFor(RECOVERY_PLATE, kg ? kg / PLATE_KG : null, profile),
  };
}

/** What a session asks for, in the order of the session. Empty = nothing special, just eat and drink as usual. */
export function sessionFuel(w: FuelingInput, { profile = null, heat = null, busyUntil = null, again = null }: FuelContext = {}): FuelItem[] {
  const min = w.durationMin;
  if (w.sport === 'rest' || w.sport === 'mobility') return [];
  if (w.sport === 'strength') return min >= STRENGTH_RECOVERY_FROM ? [recovery(profile, again)] : [];
  const effort: Effort = HARD.includes(w.intensity) || w.sport === 'brick' ? 'hard' : 'easy';
  // Series in the pool rest at the wall and nobody chews in the water: a swim takes pieces like an easy session.
  const pace: Effort = w.sport === 'swim' ? 'easy' : effort;
  const minutes = pieceMinutes(min, pace);
  const piece = minutes.length > 0 ? pieceFor(w.sport, pace, profile) : null;
  return [
    min >= FROM.meal[effort] ? meal(w, profile, Math.max(EARLIEST_MEAL_MIN, busyUntil ?? 0)) : null,
    piece ? pieces(w, piece, minutes, pace) : null,
    drink(w, heat, min >= LONG_MIN || (minutes.length > 0 && !piece)),
    min >= FROM.recovery[effort] ? recovery(profile, again) : null,
  ].filter((item) => item !== null);
}

/** Over before carbs matter: water is enough, as their race plan says. */
const WATER_RACES: readonly RaceFamily[] = ['sprint', 'run_5k', 'run_10k'];

/** Race day: the amounts live in the race plan and in what has been tried, so the icons only remind what to carry. */
function raceFuel(race: Race, profile: Eater | null): FuelItem[] | null {
  const family = raceFamily(race.distance);
  if (!family) return null;
  const short = WATER_RACES.includes(family);
  // The figures of the race plan (`fuelBefore`) without its foods or its gel: not everyone can have them.
  const breakfast = short ? '2-3 h antes, ligero y rico en hidratos' : '3 h antes: 2-3 g de hidratos por kg de peso, con poca fibra y poca grasa';
  const how = race.priority === 'A' ? 'Nada nuevo hoy: los minutos están en el plan de tu carrera' : 'Nada nuevo hoy: las marcas y cantidades que ya has probado';
  const during = { phase: 'during', count: 1, when: 'Durante la carrera', example: [] } as const;
  const piece = pieceFor('run', 'hard', profile);
  const many = piece && FUEL_FOODS[piece].unit.many;
  return [
    { icon: 'meal', phase: 'before', count: 1, name: 'desayuno de carrera', when: 'Antes de la salida', what: 'Desayuno de carrera', how: breakfast, example: [] },
    ...(piece && !short ? [{ ...during, icon: piece, name: `tus ${many}`, what: `Tus ${many}`, how }] : []),
    ...(short ? [] : [{ ...during, icon: 'electrolytes', name: 'electrolitos', what: 'Tu bebida con electrolitos', how: piece ? null : how } as const]),
    recovery(profile, null),
  ];
}

// ---------------------------------------------------------------------------
// A workout of the calendar
// ---------------------------------------------------------------------------

export interface FuelDay {
  /** Null = could not be read. */
  profile: Eater | null;
  /** Hourly forecast; empty without a city. */
  hours: readonly WeatherHour[];
  races: readonly Race[];
  /** The sessions known for that day. */
  sessions: readonly Workout[];
}

/** Hot at any hour of the session, or indoors without wind to cool down. */
export function sessionHeat(w: Pick<Workout, 'date' | 'startTime' | 'durationMin' | 'sport' | 'title'>, hours: readonly WeatherHour[]): FuelHeat | null {
  if (!isOutdoorSession(w)) return isOutdoorSession({ sport: w.sport, title: '' }) ? 'indoors' : null;
  const { start, end } = sessionWindow(w);
  return hoursOn(hours, w.date).some((h) => h.hour * 60 < end && (h.hour + 1) * 60 > start && (h.tempC ?? -Infinity) >= HOT_C) ? 'outside' : null;
}

function justDone(w: Workout, now: Date): boolean {
  const at = w.status === 'completed' ? Date.parse(w.completed?.completedAt ?? '') : NaN;
  return now.getTime() - at < RECOVERY_WINDOW_MIN * 60_000;
}

/** What is left to eat and drink: everything while the session is ahead, only the recovery during the two hours after it. */
export function workoutFuel(w: Workout, day: FuelDay, now: Date = new Date()): FuelItem[] {
  const ahead = w.status === 'planned' && w.date >= todayISO(now);
  if (!ahead && !justDone(w, now)) return [];
  const durationMin = w.completed?.durationMin ?? w.durationMin;
  const race = w.intensity === 'race' ? day.races.find((r) => r.date === w.date) : undefined;
  const items = (race && raceFuel(race, day.profile)) ?? sessionFuel({ ...w, durationMin }, { profile: day.profile, heat: sessionHeat(w, day.hours), ...neighbours(w, day.sessions) });
  return ahead ? items : items.filter((i) => i.phase === 'after');
}

/** The session that ends before this one and the demanding one that comes soon after it, the same day. */
function neighbours(w: Workout, sessions: readonly Workout[]): Pick<FuelContext, 'busyUntil' | 'again'> {
  const start = timeToMin(w.startTime);
  if (start === null) return {};
  const end = start + w.durationMin;
  const others = sessions
    .filter((o) => o.id !== w.id && o.date === w.date && o.status !== 'skipped')
    .map((o) => ({ session: o, start: timeToMin(o.startTime) ?? -1 }))
    .filter((o) => o.start >= 0)
    .sort((a, b) => a.start - b.start);
  const before = others.filter((o) => o.start < start).map((o) => o.start + o.session.durationMin);
  const next = others.find((o) => o.start >= end && o.start - end < REFUEL_GAP_MIN && sessionFuel(o.session).some((i) => i.phase === 'before'));
  return { busyUntil: before.length > 0 ? Math.max(...before) : null, again: next ? { time: minToTime(next.start), gapMin: next.start - end } : null };
}

const PHASES: readonly (readonly [FuelPhase, string])[] = [['before', 'antes'], ['during', 'durante'], ['after', 'después']];

/** The icons as one sentence: «Nutrición: antes, comida con hidratos; durante, 2 geles y electrolitos; después, proteína e hidratos.» */
export function fuelSentence(items: readonly FuelItem[]): string {
  const parts = PHASES.flatMap(([phase, label]) => {
    const names = items.filter((i) => i.phase === phase).map((i) => i.name);
    return names.length > 0 ? [`${label}, ${names.join(' y ')}`] : [];
  });
  return `Nutrición: ${parts.join('; ')}.`;
}

// ---------------------------------------------------------------------------
// Race day: the g/h of the race plan turned into "when to eat what"
// ---------------------------------------------------------------------------

/** Carbs in one standard gel; the schedule counts in these units. */
export const DEFAULT_SERVING_G = 25;
/** First intake: the stomach tolerates food earlier on the bike than running. */
const FIRST_INTAKE_MIN: Partial<Record<Sport, number>> = { bike: 20, brick: 20, other: 20, run: 30, swim: 30 };
/** Closer intakes are hard to follow and to stomach: carry the rest in the bottle. */
const MIN_GAP_MIN = 15;
const FLUID_ML_PER_HOUR = 500;

export interface FuelingSchedule {
  /** Minutes from the start, rounded to 5, ascending. */
  minutes: number[];
  gramsPerServing: number;
  totalCarbsG: number;
  /** Carbs the intakes leave out (drink them as sports drink), 0 when they cover it all. */
  drinkCarbsG: number;
  fluidMl: number;
}

function roundTo5(n: number): number {
  return Math.round(n / 5) * 5;
}

export interface IntakeOptions {
  /** Carbohydrate target, g/h (0 = water only → no schedule). */
  carbsPerHour: number;
  /** Carbs per serving (default a 25 g gel). */
  gramsPerServing?: number;
  /** Fluid target, ml/h (default 500). */
  fluidMlPerHour?: number;
}

/**
 * Intakes for `durationMin` of `sport` at an explicit g/h (the race plan uses the
 * race-day targets): total carbs split into servings, spread between the first
 * intake and 15 min before the end, never closer than 15 min. Null without carbs.
 */
export function intakeSchedule(sport: Sport, durationMin: number, opts: IntakeOptions): FuelingSchedule | null {
  const gramsPerServing = opts.gramsPerServing ?? DEFAULT_SERVING_G;
  if (sport === 'rest' || sport === 'strength' || sport === 'mobility' || durationMin <= 0) return null;
  if (opts.carbsPerHour <= 0 || gramsPerServing <= 0) return null;
  const totalCarbsG = Math.round((opts.carbsPerHour * durationMin) / 60);
  const first = FIRST_INTAKE_MIN[sport] ?? 20;
  const last = Math.max(first, roundTo5(durationMin - LAST_INTAKE_MARGIN_MIN));
  const wanted = Math.max(1, Math.round(totalCarbsG / gramsPerServing));
  const fits = Math.floor((last - first) / MIN_GAP_MIN) + 1;
  const count = Math.min(wanted, fits);
  const minutes =
    count === 1 ? [first] : Array.from({ length: count }, (_, i) => roundTo5(first + ((last - first) * i) / (count - 1)));
  const fluidPerHour = opts.fluidMlPerHour ?? FLUID_ML_PER_HOUR;
  return {
    minutes,
    gramsPerServing,
    totalCarbsG,
    drinkCarbsG: Math.max(0, totalCarbsG - count * gramsPerServing),
    fluidMl: Math.round((fluidPerHour * durationMin) / 60 / 100) * 100,
  };
}

function minutesList(minutes: readonly number[]): string {
  const parts = minutes.map(String);
  if (parts.length <= 1) return parts.join('');
  return `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}`;
}

/** "3 geles de 25 g: min 20, 45 y 70." (+ drink and fluid), Spanish. */
export function fuelingScheduleText(s: FuelingSchedule): string {
  const n = s.minutes.length;
  const what = n === 1 ? `1 gel de ${s.gramsPerServing} g` : `${n} geles de ${s.gramsPerServing} g`;
  const when = n === 1 ? `en el min ${s.minutes[0]}` : `min ${minutesList(s.minutes)}`;
  const drink = s.drinkCarbsG >= 10 ? ` Los otros ${s.drinkCarbsG} g, en bebida isotónica.` : '';
  const liters = (s.fluidMl / 1000).toFixed(s.fluidMl % 1000 === 0 ? 0 : 1).replace('.', ',');
  return `${what}: ${when}.${drink} Bebe alrededor de ${liters} l en total.`;
}
