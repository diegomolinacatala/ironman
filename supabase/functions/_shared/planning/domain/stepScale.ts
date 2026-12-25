// GENERATED MIRROR of src/domain/stepScale.ts — do not edit here.
// Edit the app file and run `node scripts/sync-domain-mirror.mjs` (checked by mirror.test.ts).
/**
 * Shortens a session's steps to a new duration the way a coach would: interval
 * sets lose repetitions (never below one) and the continuous blocks (warm-up,
 * steady work, cool-down) shrink in proportion, so the timed steps never add up
 * to more than the new duration. Distance steps (swim) scale their repetitions
 * and metres the same way. Pure.
 */
import type { WorkoutCoaching, WorkoutStep } from './types.ts';

const SWIM_ROUND_M = 50;
const MIN_SET_STEP_MIN = 0.5;

function repsOf(step: WorkoutStep): number {
  return step.repeat && step.repeat > 1 ? step.repeat : 1;
}

/** Continuous time that can shrink or stretch; one set of an exercise (`dose`) cannot. */
function isBlock(step: WorkoutStep): boolean {
  return repsOf(step) === 1 && (step.durationMin ?? 0) > 0 && !step.dose;
}

/** Fewer repetitions for sets (floor, at least one); fewer metres for single distance steps. */
function cutStep(step: WorkoutStep, factor: number): WorkoutStep {
  if (repsOf(step) > 1) {
    const repeat = Math.max(1, Math.floor(repsOf(step) * factor));
    return repeat === repsOf(step) ? step : { ...step, repeat };
  }
  if (step.durationMin || !step.distanceM) return step;
  const distanceM = Math.max(SWIM_ROUND_M, Math.round((step.distanceM * factor) / SWIM_ROUND_M) * SWIM_ROUND_M);
  return distanceM === step.distanceM ? step : { ...step, distanceM };
}

function setMinutes(steps: readonly WorkoutStep[]): number {
  return steps.reduce((sum, s) => (isBlock(s) ? sum : sum + (s.durationMin ?? 0) * repsOf(s)), 0);
}

/** When even one repetition of every set is too long, shorten each repetition (to 30" steps). */
function shrinkSets(steps: readonly WorkoutStep[], toMin: number): WorkoutStep[] {
  const total = setMinutes(steps);
  if (total <= toMin) return [...steps];
  const ratio = toMin / total;
  return steps.map((s) => {
    if (isBlock(s) || !s.durationMin) return s;
    const durationMin = Math.max(MIN_SET_STEP_MIN, Math.floor(s.durationMin * ratio * 2) / 2);
    return { ...s, durationMin };
  });
}

/** Block durations shrunk to fit `budget`: floored to whole minutes, the remainder on the longest block. */
function fitBlocks(blocks: readonly number[], budget: number): number[] {
  const total = blocks.reduce((sum, m) => sum + m, 0);
  if (total <= 0 || budget <= 0) return blocks.map(() => 0);
  const scale = Math.min(1, budget / total);
  const floored = blocks.map((m) => Math.floor(m * scale));
  const leftover = Math.min(budget, total) - floored.reduce((sum, m) => sum + m, 0);
  const longest = blocks.indexOf(Math.max(...blocks));
  return floored.map((m, i) => (i === longest ? Math.round((m + leftover) * 100) / 100 : m));
}

/**
 * Steps of a session shortened from `fromMin` to `toMin` (a copy; unchanged
 * when there is nothing to shorten). Blocks that end up at 0' are dropped.
 */
export function scaleSteps(steps: readonly WorkoutStep[], fromMin: number, toMin: number): WorkoutStep[] {
  if (steps.length === 0 || !(fromMin > 0) || !(toMin > 0) || toMin >= fromMin) return [...steps];
  const cut = shrinkSets(
    steps.map((s) => cutStep(s, toMin / fromMin)),
    toMin,
  );
  const blocks = cut.filter(isBlock).map((s) => s.durationMin ?? 0);
  const fitted = fitBlocks(blocks, toMin - setMinutes(cut));
  // Position of each block among the blocks (-1 for interval sets).
  const blockIndex = cut.map((s, i) => (isBlock(s) ? cut.slice(0, i).filter(isBlock).length : -1));
  const scaled = cut.flatMap((s, i) => {
    if (!isBlock(s)) return [s];
    const durationMin = fitted[blockIndex[i] ?? -1] ?? 0;
    if (durationMin <= 0) return [];
    return [durationMin === s.durationMin ? s : { ...s, durationMin }];
  });
  return scaled.length > 0 ? scaled : [{ kind: 'work', durationMin: toMin, intensity: steps[0]?.intensity ?? 'endurance' }];
}

/** Minutes the steps add up to (repeats included), or null when some step goes by distance. */
export function stepsTotal(steps: readonly { durationMin?: number | null; repeat?: number | null }[]): number | null {
  if (steps.some((s) => !s.durationMin)) return null;
  return steps.reduce((sum, s) => sum + (s.durationMin ?? 0) * (s.repeat && s.repeat > 1 ? s.repeat : 1), 0);
}

/** The structure of a longer session: the extra minutes go to the longest continuous block. */
function stretchSteps(steps: readonly WorkoutStep[], toMin: number): WorkoutStep[] {
  const total = stepsTotal(steps);
  if (total === null || total >= toMin) return [...steps];
  const blocks = steps.map((s, i) => ({ i, m: isBlock(s) ? (s.durationMin ?? 0) : 0 }));
  const longest = blocks.reduce((a, b) => (b.m > a.m ? b : a), blocks[0]);
  if (!longest || longest.m <= 0) return [...steps];
  return steps.map((s, i) => (i === longest.i ? { ...s, durationMin: Math.round((longest.m + toMin - total) * 100) / 100 } : s));
}

/** The steps of `target` fitted to `toMin` minutes (shorter or longer). */
export function resizedSteps(target: { steps: readonly WorkoutStep[]; durationMin: number }, toMin: number): WorkoutStep[] {
  return toMin < target.durationMin ? scaleSteps(target.steps, target.durationMin, toMin) : stretchSteps(target.steps, toMin);
}

/**
 * Sets whose repetitions `scaleSteps` cuts going from `fromMin` to `toMin`: old count → new count
 * (what `cutStep` does to every set, so the texts can follow the steps).
 */
export function cutRepetitions(steps: readonly WorkoutStep[], fromMin: number, toMin: number): ReadonlyMap<number, number> {
  const cuts = new Map<number, number>();
  if (!(fromMin > 0) || !(toMin > 0) || toMin >= fromMin) return cuts;
  const factor = toMin / fromMin;
  for (const step of steps) {
    const from = repsOf(step);
    const to = Math.max(1, Math.floor(from * factor));
    if (from > 1 && to !== from) cuts.set(from, to);
  }
  return cuts;
}

const SET_TIME = String.raw`\d+'(?: \d+")?|\d+"`;
const ONE_BLOCK_SUMMARY = new RegExp(`^(${SET_TIME}) en (.+?) con (?:${SET_TIME}) (?:suaves|de trote) entre series\\.`);

/**
 * Our titles and summaries name the sets ("Bici tempo 3×20'", "3×20' en tempo (Z3) con 5' suaves entre series.",
 * "10 subidas de 75"", "2 bloques de 20'"). After `cutRepetitions` they say the new count (one set: "20'",
 * "Un bloque de 20' en tempo (Z3), con calentamiento y vuelta a la calma suaves."). A count that is not one of
 * the cut sets is left alone.
 */
export function rewriteCutSets(text: string, cuts: ReadonlyMap<number, number>): string {
  if (cuts.size === 0) return text;
  const counted = (n: string, to: (count: number) => string) => {
    const count = cuts.get(Number(n));
    return count === undefined ? null : to(count);
  };
  return text
    .replace(/(\d+)×(?=\d)/g, (m, n: string) => counted(n, (c) => (c > 1 ? `${c}×` : '')) ?? m)
    .replace(
      /(\d+) (subidas|bloques) de/g,
      (m, n: string, what: string) => counted(n, (c) => (c > 1 ? `${c} ${what} de` : `1 ${what === 'subidas' ? 'subida' : 'bloque'} de`)) ?? m,
    )
    .replace(ONE_BLOCK_SUMMARY, (_m, work: string, zone: string) => `Un bloque de ${work} en ${zone}, con calentamiento y vuelta a la calma suaves.`);
}

/** Shape `scaledDistanceM` reads (a Workout or a draft). */
export interface ScalableSession {
  sport: string;
  durationMin: number;
  distanceM?: number | null;
  steps?: readonly WorkoutStep[];
}

const ROUND_M = 100;

function stepsDistanceM(steps: readonly WorkoutStep[]): number {
  return steps.reduce((sum, s) => sum + (s.distanceM ?? 0) * repsOf(s), 0);
}

/**
 * Distance of a session changed to `toMin`: null stays null; a swim whose steps carry metres is the sum of its
 * scaled steps (a longer one keeps them); anything else keeps its pace (proportional, to 100 m, swim to 50 m).
 */
export function scaledDistanceM(session: ScalableSession, toMin: number): number | null {
  const distance = session.distanceM ?? null;
  if (distance === null) return null;
  if (!(session.durationMin > 0) || !(toMin > 0) || toMin === session.durationMin) return distance;
  if (session.sport === 'swim' && session.steps && stepsDistanceM(session.steps) > 0) {
    if (toMin > session.durationMin) return distance;
    const sum = stepsDistanceM(scaleSteps(session.steps, session.durationMin, toMin));
    if (sum > 0) return sum;
  }
  const round = session.sport === 'swim' ? SWIM_ROUND_M : ROUND_M;
  return Math.max(round, Math.round((distance * toMin) / session.durationMin / round) * round);
}

/** Same as `formatDuration` of dates.ts ("1h 25'"), kept here so this file stays dependency-free. */
function durationText(min: number): string {
  const total = Number.isFinite(min) ? Math.max(0, Math.round(min)) : 0;
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m}'`;
  return m === 0 ? `${h}h` : `${h}h ${m}'`;
}

function kmText(distanceM: number): string {
  return ` (unos ${Math.round(distanceM / 100) / 10} km)`.replace('.', ',');
}

/**
 * Our own texts start with the duration ("1h 25' (unos 15 km) a ritmo cómodo…"). Rewrites ONLY that leading
 * duration, and the "(unos N km)" right after it, when they match the old values exactly; any other text is
 * returned unchanged.
 */
export function rewriteShortenedText(
  text: string,
  from: { durationMin: number; distanceM?: number | null },
  to: { durationMin: number; distanceM?: number | null },
): string {
  const oldDuration = durationText(from.durationMin);
  if (!text.startsWith(oldDuration)) return text;
  const after = text.slice(oldDuration.length);
  // "1h" is also how «1h 25'…» starts: that text speaks of another length.
  if (/^ ?\d+'/.test(after) || /^\d/.test(after)) return text;
  const hasOldKm = typeof from.distanceM === 'number' && after.startsWith(kmText(from.distanceM));
  if (hasOldKm && typeof to.distanceM === 'number') {
    return `${durationText(to.durationMin)}${kmText(to.distanceM)}${after.slice(kmText(from.distanceM as number).length)}`;
  }
  return `${durationText(to.durationMin)}${after}`;
}

/**
 * A title or description of `from` after its length changes to `to`: its leading duration and the number of
 * repetitions follow what `resizedSteps` does. Pass no steps when somebody else wrote the new structure.
 */
export function resizedText(
  text: string,
  from: { durationMin: number; distanceM?: number | null; steps?: readonly WorkoutStep[] },
  to: { durationMin: number; distanceM?: number | null },
): string {
  return rewriteCutSets(rewriteShortenedText(text, from, to), cutRepetitions(from.steps ?? [], from.durationMin, to.durationMin));
}

const COUNT_WORDS = [
  '', 'una', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez',
  'once', 'doce', 'trece', 'catorce', 'quince', 'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte',
] as const;
const THE_SETS = new RegExp(String.raw`\b([Ll])(as|os) (${COUNT_WORDS.slice(2).join('|')}) (series|subidas|bloques)(?![a-záéíóúñ])`, 'g');
/** What our coaching says of the last of several sets, as it reads once a single one is left. */
const LAST_SET_PHRASES: readonly [RegExp, string][] = [
  [/: la última serie es la que cuenta\./g, ' y ve de menos a más.'],
  [/repetible: todas las series deben salir parecidas\./g, 'controlado: no salgas a tope en el primer minuto.'],
  [/, la última igual que la primera/g, ', sin aflojar al final'],
  [/, la última tan fluida como la primera/g, ', fluido hasta el final'],
  [/, el último tan sólido como el primero/g, ', sólido hasta el final'],
  [/, sin pasarte en el primero ni hundirte en el último/g, ', sin hundirte al final'],
  [/,? y la última no es la más lenta/g, ''],
  [/al final de cada una/g, 'al final'],
  [/ en la última/g, ''],
];

/** "Las tres series en Z4…" → "Las dos series en Z4…" (one left: "El bloque en Z4…", without «la última…»). */
function rewriteSetWords(text: string, cuts: ReadonlyMap<number, number>): string {
  const counted = text.replace(THE_SETS, (m, l: string, article: string, word: string, noun: string) => {
    const count = cuts.get(COUNT_WORDS.indexOf(word as (typeof COUNT_WORDS)[number]));
    if (count === undefined) return m;
    if (count > 1) return `${l}${article} ${COUNT_WORDS[count] ?? count} ${noun}`;
    const capital = l === 'L';
    return noun === 'subidas' ? `${capital ? 'La' : 'la'} subida` : `${capital ? 'El' : 'el'} bloque`;
  });
  const onlyOneLeft = [...cuts.values()].every((count) => count === 1);
  return onlyOneLeft ? LAST_SET_PHRASES.reduce((out, [phrase, to]) => out.replace(phrase, to), counted) : counted;
}

/** The keys and the success line of a session changed to `toMin`, with the sets it has left (the same object when nothing changes). */
export function resizedCoaching(
  coaching: WorkoutCoaching | null | undefined,
  from: { durationMin: number; steps?: readonly WorkoutStep[] },
  toMin: number,
): WorkoutCoaching | null | undefined {
  if (!coaching) return coaching;
  const cuts = cutRepetitions(from.steps ?? [], from.durationMin, toMin);
  if (cuts.size === 0) return coaching;
  const keys = coaching.keys.map((key) => rewriteSetWords(key, cuts));
  const success = rewriteSetWords(coaching.success, cuts);
  const unchanged = success === coaching.success && keys.every((key, i) => key === coaching.keys[i]);
  return unchanged ? coaching : { ...coaching, keys, success };
}
