/**
 * What to eat and drink around a session: the icons of its card and the detail behind them
 * (rules and sources in docs/research/02 §12.1, contract in docs/ARCHITECTURE.md §44), and the
 * intake schedule of a race. General guidance for healthy adults, not medical or dietetic advice.
 */
import { parseISODate, todayISO } from './dates';
import { FUEL_FOODS, type FoodId, type FuelFoodId } from './foods';
import { allergenLabel } from './labels';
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
  /** «Antes, a las 18:00», «Durante, en los minutos 30 y 60». */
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
  /** Null = never told or not read: amounts only, no plate that could carry an allergen. */
  profile?: Eater | null;
  heat?: FuelHeat | null;
  /** Minute of the day the session before this one ends: no meal in the middle of it. */
  busyUntil?: number | null;
  /** Another session with its own recovery starts right after: eat then. */
  recoverLater?: boolean;
  /** Another session that empties the stores, within 8 h. */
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

/** The hot figure is a ceiling: drinking more than that for hours is what brings hyponatraemia. */
const ML_PER_HOUR = { mild: 500, hot: 700 } as const;
/** Ordinary isotonic drinks: 6 g of carbs per 100 ml. */
const ISOTONIC_G_PER_ML = 0.06;
const SODIUM = '300-600 mg de sodio';
/** Average sweat goes over 1.2 l/h from about here. */
const HOT_C = 25;
const HEAT_REASON: Readonly<Record<FuelHeat, string>> = { outside: 'Hará calor', indoors: 'Bajo techo sudas más' };

/** A meal needs about an hour per g/kg to sit well. */
const MEALS = { long: [{ lead: 120, perKg: 2 }, { lead: 60, perKg: 1 }], normal: [{ lead: 90, perKg: 1 }, { lead: 60, perKg: 1 }] } as const;
const SNACK_LEAD_MIN = 30;
/** Nobody gets up before to have breakfast: only something light. */
const EARLIEST_MEAL_MIN = 6 * 60 + 30;

const PROTEIN_PER_KG = 0.3;
const RECOVERY_WINDOW_MIN = 120;
const REFUEL_GAP_MIN = 8 * 60;
const REFUEL_HOURS = 4;
/** Two sessions closer than this are one for the stomach. */
const BACK_TO_BACK_MIN = 60;
/** `completed` comes from watches and imports: a broken duration must not break the card. */
const MAX_SESSION_MIN = 24 * 60;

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
/** 25 g of carbs. */
const SNACK_PLATE: Plate = [[{ food: 'banana', grams: 120 }, { food: 'dates', grams: 40 }, { food: 'riceCakes', grams: 32 }, { food: 'apple', grams: 170 }]];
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

function effortOf(w: FuelingInput): Effort {
  return HARD.includes(w.intensity) || w.sport === 'brick' ? 'hard' : 'easy';
}

/** Null = straight from another session, no time to eat. */
function meal(w: FuelingInput, profile: Eater | null, busyUntil: number | null): FuelItem | null {
  const start = timeToMin(w.startTime);
  if (start !== null && busyUntil !== null && busyUntil >= start) return null;
  const free = busyUntil ?? 0;
  const earliest = Math.max(EARLIEST_MEAL_MIN, free);
  const fits = MEALS[w.durationMin >= LONG_MIN ? 'long' : 'normal'].find(({ lead }) => start === null || start - lead >= earliest);
  const lead = fits?.lead ?? SNACK_LEAD_MIN;
  const when = start === null ? `${lead === 120 ? '2 h' : `${lead} min`} antes` : `Antes, a las ${minToTime(Math.max(start - lead, free))}`;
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

/** Minutes of each piece; none in a session that does not empty the stores. */
function pieceMinutes(w: FuelingInput): number[] {
  if (w.sport === 'rest' || w.sport === 'mobility' || w.sport === 'strength') return [];
  const pace = paceOf(w);
  if (w.durationMin < FROM.carbs[pace]) return [];
  const every = EVERY_MIN[pace];
  return Array.from({ length: Math.floor((w.durationMin - LAST_INTAKE_MARGIN_MIN) / every) }, (_, i) => (i + 1) * every);
}

/** Series in the pool rest at the wall and nobody chews in the water: a swim takes pieces like an easy session. */
function paceOf(w: FuelingInput): Effort {
  return w.sport === 'swim' ? 'easy' : effortOf(w);
}

/** Gels go down at any effort; chewing guava is for easy riding. If the athlete cannot eat one, the other; if neither, null. */
function pieceFor(sport: Sport, effort: Effort, profile: Eater | null): FuelFoodId | null {
  if (!profile) return 'gel';
  const chews = effort === 'easy' && sport !== 'run' && sport !== 'swim';
  const order: readonly FuelFoodId[] = chews ? ['guava', 'gel'] : ['gel', 'guava'];
  return order.find((id) => canEatFood(FUEL_FOODS[id], profile)) ?? null;
}

/** Some brands of gels, guava paste and sports drinks warn of what others do not carry. */
function brandWithout(profile: Eater | null): string | null {
  const allergens = profile?.allergens ?? [];
  // Peanuts go with nuts, as in `canEatFood`.
  const avoid = allergens.some((a) => a === 'nuts' || a === 'peanuts') ? [...new Set([...allergens, 'nuts' as const, 'peanuts' as const])] : allergens;
  const names = avoid.map((a) => allergenLabel(a).toLowerCase());
  const last = names.pop();
  if (!last) return null;
  return `Elige una marca sin ${names.length > 0 ? `${names.join(', ')} ni ` : ''}${last}`;
}

const sentences = (parts: readonly (string | null)[]): string => parts.filter(Boolean).join('. ');

function pieces(w: FuelingInput, id: FuelFoodId, minutes: readonly number[], heat: FuelHeat | null, profile: Eater | null): FuelItem {
  const { unit, per100 } = FUEL_FOODS[id];
  const n = minutes.length;
  const what = `${n} ${n === 1 ? unit.one : unit.many}`;
  const each = n === 1 ? '' : ' cada uno';
  const carbs = `${Math.round((unit.grams * per100[1]) / 100)} g de hidratos`;
  // With the bottle it goes over 60 g an hour: one sugar alone is not absorbed that fast, and the stomach needs practice.
  const lots = w.durationMin >= LONG_MIN && (paceOf(w) === 'hard' || heat !== null);
  return {
    icon: id,
    phase: 'during',
    count: n,
    name: what,
    when: n === 1 ? `Durante, en el minuto ${minutes[0]}` : n <= 3 ? `Durante, en los minutos ${minutesList(minutes)}` : `Durante, cada ${minutes[0]} min`,
    what,
    how: sentences([
      id === 'guava' ? `${unit.grams} g${each}, con ${carbs}, como un gel` : `${carbs}${each}${lots ? ', con glucosa y fructosa' : ''}`,
      lots ? 'Si nunca has tomado tanto, empieza con menos' : null,
      w.intensity === 'race' ? `Usa ${n === 1 ? 'el mismo' : 'los mismos'} que en carrera` : null,
      brandWithout(profile),
    ]),
    example: [],
  };
}

/** In steps of 50 ml, or 0.1 l from a litre up; a ceiling rounds down. */
function litres(ml: number, round: (n: number) => number): string {
  const rounded = round(ml / 50) * 50;
  return rounded < 1000 ? `${rounded} ml` : `${String(round(ml / 100) / 10).replace('.', ',')} l`;
}

/** `isotonic`: the bottle also carries carbs. */
function drink(w: FuelingInput, heat: FuelHeat | null, isotonic: boolean, profile: Eater | null): FuelItem | null {
  const climate = heat ? 'hot' : 'mild';
  const salty = isotonic || w.durationMin >= FROM.electrolytes[climate];
  if (!salty && w.durationMin < FROM.water[climate]) return null;
  const perHour = ML_PER_HOUR[climate];
  const total = `${heat ? 'Hasta ' : ''}${litres((perHour * w.durationMin) / 60, heat ? Math.floor : Math.round)}`;
  const [name, what, carries] = isotonic
    ? ['bebida isotónica', `${total} de bebida isotónica`, `, con ${roundTo5(perHour * ISOTONIC_G_PER_ML)} g de hidratos y ${SODIUM}`]
    : salty
      ? ['electrolitos', `${total} de agua con electrolitos`, `, con ${SODIUM}`]
      : ['agua', `${total} de agua`, ''];
  return {
    icon: salty ? 'electrolytes' : 'water',
    phase: 'during',
    count: 1,
    name,
    when: 'Durante, a sorbos',
    what,
    how: sentences([`${heat ? `${HEAT_REASON[heat]}: hasta` : 'Unos'} ${perHour} ml por hora, según tu sed${carries}`, salty ? brandWithout(profile) : null]),
    example: [],
  };
}

/** `emptied`: endurance spends the carbs that strength barely touches. */
function recovery(profile: Eater | null, emptied: boolean, again: FuelContext['again'] = null): FuelItem {
  const kg = referenceKg(profile?.weightKg);
  const protein = `${kg ? roundTo5(kg * PROTEIN_PER_KG) : '15-25'} g de proteína`;
  const perHour = kg ? `${roundTo5(kg)} g de hidratos por hora` : '1 g de hidratos por kg de peso y hora';
  return {
    icon: 'recovery',
    phase: 'after',
    count: 1,
    name: 'proteína e hidratos',
    when: 'Después, en menos de 2 h',
    what: kg && emptied ? `${protein} y ${roundTo5(kg)} g de hidratos` : `${protein}, con hidratos`,
    how: again
      ? `Vuelves a entrenar a las ${again.time}. Toma ${perHour} ${again.gapMin > REFUEL_HOURS * 60 ? `durante ${REFUEL_HOURS} horas` : 'hasta entonces, contando la comida de antes'}`
      : null,
    example: plateFor(RECOVERY_PLATE, kg ? kg / PLATE_KG : null, profile),
  };
}

/** What a session asks for, in the order of the session. Empty = nothing special, just eat and drink as usual. */
export function sessionFuel(w: FuelingInput, { profile = null, heat = null, busyUntil = null, recoverLater = false, again = null }: FuelContext = {}): FuelItem[] {
  const min = w.durationMin;
  if (w.sport === 'rest' || w.sport === 'mobility') return [];
  if (w.sport === 'strength') return min >= STRENGTH_RECOVERY_FROM && !recoverLater ? [recovery(profile, false)] : [];
  const effort = effortOf(w);
  const minutes = pieceMinutes(w);
  const piece = minutes.length > 0 ? pieceFor(w.sport, paceOf(w), profile) : null;
  return [
    min >= FROM.meal[effort] ? meal(w, profile, busyUntil) : null,
    piece ? pieces(w, piece, minutes, heat, profile) : null,
    drink(w, heat, min >= LONG_MIN || (minutes.length > 0 && !piece), profile),
    // Refuelling by the hour is for two sessions that empty the stores, not for one short tempo after another.
    min >= FROM.recovery[effort] && !recoverLater ? recovery(profile, true, minutes.length > 0 ? again : null) : null,
  ].filter((item) => item !== null);
}

/** Over before carbs matter: water is enough, as their race plan says. */
const WATER_RACES: readonly RaceFamily[] = ['sprint', 'run_5k', 'run_10k'];

/**
 * Race day: the amounts live in the race plan and in what has been tried, so the icons only remind what to carry.
 * Same figures as the plan (`fuelBefore`, `fuelNotes`) without its gel before the start: not everyone can have it.
 */
function raceFuel(race: Race, profile: Eater | null): FuelItem[] | null {
  const family = raceFamily(race.distance);
  if (!family) return null;
  const before = { icon: 'meal', phase: 'before', count: 1, name: 'comida con hidratos', when: 'Antes de la salida', example: [] } as const;
  const during = { phase: 'during', count: 1, when: 'Durante la carrera', example: [] } as const;
  if (WATER_RACES.includes(family)) {
    return [
      { ...before, what: 'Comida ligera y rica en hidratos', how: '2-3 h antes' },
      { ...during, icon: 'water', name: 'agua', what: 'Agua', how: 'Con eso basta. Si hace calor, bebida isotónica' },
      recovery(profile, true),
    ];
  }
  const kg = referenceKg(profile?.weightKg);
  const tried = race.priority === 'A' ? 'Nada nuevo ese día. Los minutos, en Carreras, en «Día de carrera»' : 'Nada nuevo ese día: las marcas y cantidades que ya has probado';
  const piece = pieceFor('run', 'hard', profile);
  const many = piece && FUEL_FOODS[piece].unit.many;
  return [
    { ...before, what: kg ? `${roundTo5(2 * kg)}-${roundTo5(3 * kg)} g de hidratos` : '2-3 g de hidratos por kg de peso', how: '3 h antes, con poca fibra y poca grasa' },
    ...(piece ? [{ ...during, icon: piece, name: `tus ${many}`, what: `Tus ${many}`, how: tried }] : []),
    { ...during, icon: 'electrolytes', name: 'electrolitos', what: 'Tu bebida con electrolitos', how: piece ? null : tried },
    recovery(profile, true),
  ];
}

// ---------------------------------------------------------------------------
// A workout of the calendar
// ---------------------------------------------------------------------------

export interface FuelDay {
  /** Null = never told, or could not be read. */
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

/** shortcut: a watch session counts from when it synced; use its real end once the sync stores it. */
function justDone(w: Workout, now: Date): boolean {
  const from = new Date(now.getTime() - RECOVERY_WINDOW_MIN * 60_000);
  // By its date too: yesterday's session that syncs this morning is not one just finished.
  return w.status === 'completed' && w.date >= todayISO(from) && Date.parse(w.completed?.completedAt ?? '') > from.getTime();
}

/** What is left to eat and drink: everything while the session is ahead, only the recovery during the two hours after it. */
export function workoutFuel(w: Workout, day: FuelDay, now: Date = new Date()): FuelItem[] {
  const ahead = w.status === 'planned' && w.date >= todayISO(now);
  if (!ahead && !justDone(w, now)) return [];
  const durationMin = Math.min(w.completed?.durationMin ?? w.durationMin, MAX_SESSION_MIN);
  const race = w.intensity === 'race' ? day.races.find((r) => r.date === w.date) : undefined;
  const items = (race && raceFuel(race, day.profile)) ?? sessionFuel({ ...w, durationMin }, { profile: day.profile, heat: sessionHeat(w, day.hours), ...neighbours(w, day.sessions, now) });
  return ahead ? items : items.filter((i) => i.phase === 'after');
}

/** What the other sessions of the day change: the one that ends before this one and the ones that come after. */
function neighbours(w: Workout, sessions: readonly Workout[], now: Date): Pick<FuelContext, 'busyUntil' | 'recoverLater' | 'again'> {
  const start = timeToMin(w.startTime);
  if (start === null) return {};
  const end = start + w.durationMin;
  const others = sessions
    .filter((o) => o.id !== w.id && o.date === w.date && o.status !== 'skipped')
    .map((o) => ({ session: o, start: timeToMin(o.startTime) ?? -1 }))
    .filter((o) => o.start >= 0)
    .sort((a, b) => a.start - b.start);
  const before = others.filter((o) => o.start < start).map((o) => o.start + o.session.durationMin);
  // Once this one is done, a later one whose time has gone by was not done: it no longer takes the recovery with it.
  const missed = (o: (typeof others)[number]) =>
    w.status === 'completed' && o.session.status === 'planned' && parseISODate(w.date).setHours(0, o.start + o.session.durationMin) < now.getTime();
  const after = others.filter((o) => o.start >= end && !missed(o));
  const [next] = after;
  const again = after.find((o) => o.start - end < REFUEL_GAP_MIN && pieceMinutes(o.session).length > 0);
  return {
    busyUntil: before.length > 0 ? Math.max(...before) : null,
    recoverLater: next !== undefined && next.start - end < BACK_TO_BACK_MIN && sessionFuel(next.session).some((i) => i.phase === 'after'),
    again: again ? { time: minToTime(again.start), gapMin: again.start - end } : null,
  };
}

export const PHASE_LABEL: Readonly<Record<FuelPhase, string>> = { before: 'Antes', during: 'Durante', after: 'Después' };
const PHASES: readonly FuelPhase[] = ['before', 'during', 'after'];

/** The icons as one sentence: «Nutrición: antes, comida con hidratos; durante, 2 geles y electrolitos; después, proteína e hidratos.» */
export function fuelSentence(items: readonly FuelItem[]): string {
  const parts = PHASES.flatMap((phase) => {
    const names = items.filter((i) => i.phase === phase).map((i) => i.name);
    return names.length > 0 ? [`${PHASE_LABEL[phase].toLowerCase()}, ${names.join(' y ')}`] : [];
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
