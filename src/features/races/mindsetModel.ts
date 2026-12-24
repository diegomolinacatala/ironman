/**
 * The five minutes of mental preparation before an important race (pure): what the athlete has trained, what went
 * well, and a plan for the wall. Breathing, imagery, if-then plans and a short phrase are the usual tools of sport
 * psychology (Gollwitzer 1999, implementation intentions; Hatzigeorgiadis 2011, self-talk). Every figure comes from
 * the athlete's own sessions: what is not there is not said.
 */
import { addDays, diffDays, formatDayMedium, formatDistance, formatDuration, startOfWeek } from '@/domain/dates';
import { workoutLoad } from '@/domain/load';
import type { DateRange, ISODate, Race, RaceDistance, Sport, Workout } from '@/domain/types';
import { displayDistanceM, displayDurationMin } from '@/features/workouts/format';

export const MINDSET_ROUTE = '/mindset';

export const mindsetHref = (race: Pick<Race, 'id'>) => `${MINDSET_ROUTE}?race=${encodeURIComponent(race.id)}` as const;

/** With the date: a race that is moved is prepared again. */
export const mindsetKey = (race: Pick<Race, 'id' | 'date'>): string => `${race.id}:${race.date}`;

/** The season goal (A), or an important race (B) with a goal written down. */
export function isImportantRace(race: Pick<Race, 'priority' | 'goal'>): boolean {
  return race.priority === 'A' || (race.priority === 'B' && Boolean(race.goal?.trim()));
}

/** The day before and race day. */
export function mindsetDue(race: Pick<Race, 'priority' | 'goal' | 'date'>, today: ISODate): boolean {
  const days = diffDays(race.date, today);
  return isImportantRace(race) && (days === 0 || days === 1);
}

export type MindsetStepId = 'breathe' | 'work' | 'best' | 'wall' | 'see' | 'phrase';

/** Each step lasts at least this long: five minutes in all. */
export const MINDSET_STEPS: readonly { id: MindsetStepId; title: string; sec: number }[] = [
  { id: 'breathe', title: 'Respira', sec: 60 },
  { id: 'work', title: 'Lo que has entrenado', sec: 50 },
  { id: 'best', title: 'Lo que has hecho bien', sec: 50 },
  { id: 'wall', title: 'Cuando llegue el muro', sec: 70 },
  { id: 'see', title: 'Vívela antes', sec: 60 },
  { id: 'phrase', title: 'Tu frase', sec: 10 },
];

export const PHRASES = ['Paso a paso', 'He entrenado para esto', 'Fuerte y en calma', 'Un kilómetro más'] as const;

/** What counts as the preparation of the race. */
const PREPARATION_DAYS = 16 * 7;

export function preparationRange(today: ISODate): DateRange {
  return { from: addDays(today, -PREPARATION_DAYS), to: today };
}

const SPORTS = ['swim', 'bike', 'run', 'brick', 'strength'] as const satisfies readonly Sport[];

export interface SportWork {
  sport: Sport;
  sessions: number;
  minutes: number;
  /** 0 when no session has a distance. */
  distanceM: number;
}

export interface Preparation {
  sessions: number;
  minutes: number;
  /** Weeks since the first session of the period. */
  weeks: number;
  bySport: SportWork[];
  /** What went well, as label and figure. */
  best: { label: string; value: string }[];
  /** The session with the most load: proof for the wall. */
  toughest: { title: string; detail: string } | null;
}

const LONGEST: Readonly<Partial<Record<Sport, string>>> = { swim: 'Natación más larga', bike: 'Bici más larga', run: 'Carrera más larga' };
const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);

function workOf(sport: Sport, done: readonly Workout[]): SportWork[] {
  const mine = done.filter((w) => w.sport === sport);
  if (mine.length === 0) return [];
  return [{ sport, sessions: mine.length, minutes: sum(mine.map(displayDurationMin)), distanceM: sum(mine.map((w) => w.completed?.distanceM ?? 0)) }];
}

/** Duration, and the distance when it was measured: «3h 10' · 92 km». */
function sizeOf(w: Workout): string {
  const distance = w.completed?.distanceM ? displayDistanceM(w) : null;
  return [formatDuration(displayDurationMin(w)), distance ? formatDistance(distance, w.sport) : null].filter(Boolean).join(' · ');
}

function longest(sport: Sport, done: readonly Workout[]): { label: string; value: string }[] {
  const label = LONGEST[sport];
  const top = done.filter((w) => w.sport === sport).sort((a, b) => displayDurationMin(b) - displayDurationMin(a))[0];
  return label && top ? [{ label, value: sizeOf(top) }] : [];
}

function bestWeek(done: readonly Workout[]): number {
  const weeks = new Map<ISODate, number>();
  for (const w of done) weeks.set(startOfWeek(w.date), (weeks.get(startOfWeek(w.date)) ?? 0) + displayDurationMin(w));
  return Math.max(0, ...weeks.values());
}

export function preparationOf(workouts: readonly Workout[], today: ISODate, greatScore: number): Preparation {
  const done = workouts.filter((w) => w.status === 'completed' && w.sport !== 'rest' && w.date <= today).sort((a, b) => a.date.localeCompare(b.date));
  const first = done[0];
  const keys = done.filter((w) => w.isKey).length;
  const great = done.filter((w) => (w.completed?.score ?? 0) >= greatScore).length;
  const toughest = [...done].sort((a, b) => workoutLoad(b) - workoutLoad(a))[0];
  return {
    sessions: done.length,
    minutes: sum(done.map(displayDurationMin)),
    weeks: first ? Math.floor(diffDays(today, first.date) / 7) + 1 : 0,
    bySport: SPORTS.flatMap((sport) => workOf(sport, done)),
    best: [
      ...(['swim', 'bike', 'run'] as const).flatMap((sport) => longest(sport, done)),
      ...(done.length > 0 ? [{ label: 'Tu semana más grande', value: formatDuration(bestWeek(done)) }] : []),
      ...(keys > 0 ? [{ label: 'Sesiones clave hechas', value: String(keys) }] : []),
      ...(great > 0 ? [{ label: 'Sesiones clavadas', value: String(great) }] : []),
    ],
    toughest: toughest ? { title: toughest.title, detail: `${formatDayMedium(toughest.date)} · ${sizeOf(toughest)}` } : null,
  };
}

/** Where it usually gets hard, by distance [H]. */
const WALL: Readonly<Record<RaceDistance, string>> = {
  sprint: 'en los últimos 2 km a pie',
  olympic: 'hacia el km 6 a pie',
  half: 'hacia el km 14 a pie',
  full: 'hacia el km 30 a pie',
  run_5k: 'hacia el km 3',
  run_10k: 'hacia el km 7',
  run_half: 'hacia el km 16',
  run_marathon: 'hacia el km 30',
  other: 'en el último tercio',
};

export function wallLine(distance: RaceDistance): string {
  return `Suele llegar ${WALL[distance]}. Le pasa a todo el mundo, y pasa.`;
}

/** If-then plans: decided today, so there is nothing to decide when it hurts. */
export const WALL_PLANS: readonly { when: string; then: string }[] = [
  { when: 'Si las piernas pesan', then: 'acorta el paso y suelta los hombros.' },
  { when: 'Si se te va el ritmo', then: 'afloja un minuto, bebe y vuelve a empezar.' },
  { when: 'Si piensas en parar', then: 'llega solo hasta el próximo avituallamiento. Allí decides el siguiente.' },
];

/** The wall is tiredness; this is not. */
export const WALL_SAFETY = 'Dolor en el pecho, un mareo o la vista borrosa no son el muro: para y pide ayuda.';

export function visionLines(distance: RaceDistance, goal: string | null): string[] {
  const finish = goal?.trim() ? `La meta. Tu objetivo: ${goal.trim()}.` : 'La meta. Levantas la vista y la cruzas.';
  if (distance.startsWith('run_') || distance === 'other') {
    return ['La salida. Nervios, y una respiración larga.', 'La primera mitad. Con calma, guardas fuerzas.', 'El muro. Aparece, y ya sabes qué hacer.', finish];
  }
  return ['El agua. Una respiración larga y encuentras tu ritmo.', 'La bici. Firme, comiendo y bebiendo a tu hora.', 'A pie. El muro aparece, y ya sabes qué hacer.', finish];
}
