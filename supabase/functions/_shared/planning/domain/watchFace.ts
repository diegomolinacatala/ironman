// GENERATED MIRROR of src/domain/watchFace.ts — do not edit here.
// Edit the app file and run `node scripts/sync-domain-mirror.mjs` (checked by mirror.test.ts).
/**
 * What the RoadTo watch face draws (docs/ARCHITECTURE.md §40): eight days of sessions with their texts already
 * written, so the watch only picks one and fits it. The `watch-face` function sends it and the preview in the app
 * uses the same builder, so both say the same.
 *
 * PURE and mirrored to the edge functions by scripts/sync-domain-mirror.mjs.
 */
import { addDays, diffDays, formatDuration } from './dates.ts';
import { nextRace, raceShortName } from './periodization.ts';
import { mainTargetLine, stepBlocks } from './prescription.ts';
import { intensityRank } from './restrictions.ts';
import type { ISODate, Race, Sport, Thresholds, Workout } from './types.ts';

export interface WatchFaceSession {
  sport: Sport;
  /** «Carrera · 19:00» */
  head: string;
  title: string;
  /** «1h 10' · Z2 · 145-151 ppm»: the watch drops parts from the end until it fits. */
  info: string;
  done: boolean;
  /** Minute of the day it ends; the watch moves on to the next session after it. 1440 without a start time. */
  end: number;
  /** Its blocks in the ring of the day: level (1-6) × 1000 + degrees. All the rings of a day add up to 360. */
  ring: number[];
}

export interface WatchFacePlan {
  /** Day number (days since 1970-01-01) of `days[0]`. */
  from: number;
  /** One list per day, in order; an empty one is a rest day. */
  days: WatchFaceSession[][];
  race: { name: string; day: number } | null;
}

export interface WatchFaceInput {
  today: ISODate;
  workouts: readonly Workout[];
  races: readonly Race[];
  thresholds?: Thresholds | null;
}

/** From yesterday (the watch may be in an earlier time zone) to six days ahead without a phone. */
const DAYS = 8;
/** Today and the two days after carry every block; the rest one per session, so the answer fits in the watch's memory. */
const DETAILED_DAYS = [1, 2, 3];
const MAX_SESSIONS = 4;
const MAX_TEXT = 40;
/** Degrees of the shortest block, and how many still read as a ring instead of a comb. */
const MIN_DEGREES = 4;
const MAX_BLOCKS = 60;

const SPORT_NAME: Record<Sport, string> = {
  swim: 'Natación',
  bike: 'Bici',
  run: 'Carrera',
  brick: 'Brick',
  strength: 'Fuerza',
  mobility: 'Movilidad',
  other: 'Otro deporte',
  rest: 'Descanso',
};

/** Days since 1970-01-01: what the watch compares with its own date. */
export function dayNumber(date: ISODate): number {
  return diffDays(date, '1970-01-01');
}

const PLAIN: Record<string, string> = { '…': '...', '“': '"', '”': '"', '″': '"', '‘': "'", '’': "'", '′': "'" };

/** Latin-1 text: the fonts of the watch draw an empty box for anything else (emoji, typographic dashes). */
function plain(text: string): string {
  return text
    .normalize('NFC')
    .replace(/\u00ad/g, '')
    .replace(/[…“”″‘’′]/g, (c) => PLAIN[c] ?? '')
    .replace(/[‐-―−→]/g, '-')
    .replace(/[^\x20-\x7e\xa1-\xff]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** 360° shared out by weight, whole degrees, each at least MIN_DEGREES. */
function shareCircle(weights: readonly number[]): number[] {
  const total = weights.reduce((sum, w) => sum + w, 0);
  const free = 360 - MIN_DEGREES * weights.length;
  let sum = 0;
  let edge = 0;
  return weights.map((w) => {
    sum += w;
    const next = Math.round((sum / total) * free);
    const degrees = MIN_DEGREES + next - edge;
    edge = next;
    return degrees;
  });
}

function endMinute(w: Workout): number {
  if (!w.startTime) return 1440;
  const [h = 0, m = 0] = w.startTime.split(':').map(Number);
  return h * 60 + m + w.durationMin;
}

function daySessions(workouts: readonly Workout[], ctx: Parameters<typeof mainTargetLine>[1], detailed: boolean): WatchFaceSession[] {
  const sessions = workouts
    .filter((w) => w.sport !== 'rest' && w.status !== 'skipped')
    .sort((a, b) => (a.startTime ?? '99').localeCompare(b.startTime ?? '99') || a.title.localeCompare(b.title, 'es'))
    .slice(0, MAX_SESSIONS);
  const steps = sessions.map((w) => stepBlocks(w.steps, w.intensity));
  const whole = !detailed || steps.flat().length > MAX_BLOCKS;
  const blocks = sessions.flatMap((w, session) => {
    const split = whole ? [] : (steps[session] ?? []);
    const own = split.length > 0 ? split : [{ intensity: w.intensity, weight: 1 }];
    const total = own.reduce((sum, b) => sum + b.weight, 0);
    return own.map((b) => ({ session, level: intensityRank(b.intensity) + 1, weight: (Math.max(1, w.durationMin) * b.weight) / total }));
  });
  const degrees = shareCircle(blocks.map((b) => b.weight));
  return sessions.map((w, session) => ({
    sport: w.sport,
    head: [SPORT_NAME[w.sport], w.startTime?.slice(0, 5)].filter(Boolean).join(' · '),
    title: plain(w.title).slice(0, MAX_TEXT).trim(),
    info: plain([formatDuration(w.durationMin), mainTargetLine(w, ctx)].filter(Boolean).join(' · ')),
    done: w.status === 'completed',
    end: endMinute(w),
    ring: blocks.flatMap((b, i) => (b.session === session ? [b.level * 1000 + (degrees[i] ?? 0)] : [])),
  }));
}

/** «Ironman 70.3 Vitoria» → «Vitoria»: the place is what tells one race from another when the line is cut. */
export function raceLabel(name: string): string {
  return plain(raceShortName(name)).replace(/^(?:ironman(?: 70\.3)?|challenge) (?![\d. ]+$)/i, '').slice(0, MAX_TEXT).trim();
}

export function buildWatchFace({ today, workouts, races, thresholds }: WatchFaceInput): WatchFacePlan {
  const race = nextRace(races, today);
  const ctx = { thresholds, raceDistance: race?.distance ?? null };
  const from = addDays(today, -1);
  return {
    from: dayNumber(from),
    days: Array.from({ length: DAYS }, (_, i) => {
      const date = addDays(from, i);
      return daySessions(workouts.filter((w) => w.date === date), ctx, DETAILED_DAYS.includes(i));
    }),
    race: race ? { name: raceLabel(race.name), day: dayNumber(race.date) } : null,
  };
}
