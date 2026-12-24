/**
 * Fits a bike session to real roads (docs/ARCHITECTURE.md §43). The server gives rides around the
 * athlete's start (`RideTrack`: line, height, traffic lights, stops, roundabouts); here each one is
 * ridden on paper at the athlete's power, second by second of the plan, to find where every interval
 * should start so that nothing cuts it, how long the ride takes and what is in the way. Pure: it runs
 * on the phone, so the session never leaves it.
 */
import { bikeModelFor, flatSpeedMs, speedMs, type BikeModel } from './bikeSpeed';
import { addDays } from './dates';
import { decodePolyline, type LatLng } from './route';
import {
  RIDE_GRID_M,
  type AthleteLevel,
  type Intensity,
  type ISODate,
  type RaceDistance,
  type RideEvent,
  type RideEventKind,
  type RideTrack,
  type Thresholds,
  type Workout,
  type WorkoutStep,
} from './types';
import { isOutdoorSession } from './weather';
import { stepIntensity, stepTargets } from './zones';

// ---------------------------------------------------------------------------
// The session as a ride
// ---------------------------------------------------------------------------

/** An effort that must not be cut. */
export interface RideEffort {
  seconds: number;
  watts: number;
  /** Easy seconds before the next one (0 after the last), and at what power. */
  rest: number;
  restWatts: number;
}

export interface RideSession {
  /** Planned seconds of the whole ride. */
  seconds: number;
  /** Easy riding before the first effort and after the last one. */
  before: number;
  after: number;
  easyWatts: number;
  /** Empty: a steady ride, nothing to protect in particular. */
  efforts: RideEffort[];
  /** The efforts are meant to be climbed. */
  climbs: boolean;
  /** It has efforts, but not written as steps: nobody knows where they fall. */
  vague: boolean;
}

/** FTP assumed until the athlete has one: typical of each level for a 71 kg rider. */
const FTP_BY_LEVEL: Readonly<Record<AthleteLevel, number>> = { beginner: 150, intermediate: 200, advanced: 250 };
const HARD: readonly Intensity[] = ['tempo', 'threshold', 'vo2', 'race'];
const CLIMB_WORDS = /\b(cuestas?|subidas?|subiendo|subir (?:un |el )?puerto|puertos|en (?:un |el )?puerto(?! de (?!monta))|repechos?|escaladas?)\b/i;
const NOT_THAT = /\b(sin|evita\w*|nada de|no|ni|llano)\b/i;
/** "3x10 en subida", "cuestas"; not "llano, sin subidas" nor "hasta el puerto de Sagunto". */
const asksForClimbs = (text: string): boolean =>
  text.split(/[.;:]/).some((clause) => {
    const found = CLIMB_WORDS.exec(clause);
    return found !== null && !NOT_THAT.test(clause.slice(0, found.index));
  });
const VAGUE_WORDS = /\bz[3-5]\b|\d\s*[x×]\s*\d|\b(series|bloques?|umbral|tempo)\b/i;
/** Steps that leave out more than this of the planned time do not tell the whole session. */
const MISSING_SHARE = 0.1;
/** Rests up to this long do not leave time to look for another road: the efforts around them are one. */
const SHORT_REST_S = 60;
/** An easy block is "the block" of the session only when it is not most of it. */
const STEADY_SHARE = 0.7;
const MIN_RIDE_MIN = 30;

export interface RideAthlete {
  thresholds: Thresholds | null;
  raceDistance: RaceDistance | null;
  level: AthleteLevel | null;
}

interface Part {
  seconds: number;
  watts: number;
  hard: boolean;
  /** Written as work, whatever its zone. */
  work: boolean;
}

const isRest = (s: WorkoutStep | undefined): boolean => s?.kind === 'recovery' || s?.kind === 'rest';

/** Consecutive steps that share `repeat` are one series, as in the watch export; also "5 times, with 4 rests". */
function expand(steps: readonly WorkoutStep[]): WorkoutStep[] {
  const times = (s: WorkoutStep | undefined) => Math.max(1, Math.round(s?.repeat ?? 1));
  const out: WorkoutStep[] = [];
  for (let i = 0; i < steps.length; ) {
    let end = i + 1;
    const rounds = times(steps[i]);
    // Four rests for five efforts. With two efforts a rest on its own is also "one fewer": theirs only if they have none.
    const missesRest = () => times(steps[end]) === rounds - 1 && isRest(steps[end]) && (rounds > 2 || !steps.slice(i, end).some(isRest));
    while (rounds > 1 && end < steps.length && (times(steps[end]) === rounds || missesRest())) end += 1;
    for (let round = 0; round < rounds; round += 1) out.push(...steps.slice(i, end).filter((s) => round < times(s)));
    i = end;
  }
  return out;
}

const mean = (parts: readonly Part[], fallback: number): number => {
  const seconds = parts.reduce((sum, p) => sum + p.seconds, 0);
  return seconds > 0 ? parts.reduce((sum, p) => sum + p.watts * p.seconds, 0) / seconds : fallback;
};

const secondsOf = (parts: readonly Part[]): number => parts.reduce((sum, p) => sum + p.seconds, 0);

type SessionInput = Pick<Workout, 'sport' | 'title' | 'intensity' | 'durationMin' | 'steps' | 'description'>;

/** The bike part of the session, or null when it is not a ride to go out for. */
export function rideSession(workout: SessionInput, athlete: RideAthlete): RideSession | null {
  if ((workout.sport !== 'bike' && workout.sport !== 'brick') || !isOutdoorSession(workout)) return null;
  const thresholds = { ...athlete.thresholds, ftpW: athlete.thresholds?.ftpW ?? FTP_BY_LEVEL[athlete.level ?? 'intermediate'] };
  const model = bikeModelFor(athlete.level);
  const wattsOf = (step: WorkoutStep) => {
    const p = stepTargets(step, workout, thresholds, { raceDistance: athlete.raceDistance }).power;
    return p ? (p.min + p.max) / 2 : thresholds.ftpW * 0.6;
  };
  const all = workout.steps ?? [];
  const brick = workout.sport === 'brick';
  // A brick that does not say which part is run cannot be told apart; a rest of neither part is the change of shoes.
  if (brick && !all.some((s) => s.leg === 'run')) return null;
  const steps = all.filter((s) => s.leg !== 'run' && !(brick && s.kind === 'rest' && s.leg !== 'bike')).map((s): WorkoutStep => (s.kind === 'rest' ? { ...s, kind: 'recovery', intensity: 'recovery' } : s));
  const parts: Part[] = expand(steps).map((s) => {
    const watts = wattsOf(s);
    const seconds = s.durationMin !== undefined ? s.durationMin * 60 : (s.distanceM ?? 0) / flatSpeedMs(watts, model);
    return { seconds, watts, hard: HARD.includes(stepIntensity(s, workout.intensity)), work: s.kind === 'work' };
  }).filter((p) => p.seconds > 0);
  if (brick && parts.length === 0) return null;
  // Steps without minutes or metres say as little as none.
  const untold = parts.length === 0;
  const easyWatts = wattsOf({ kind: 'work', intensity: 'endurance' });
  const missing = brick || untold ? 0 : workout.durationMin * 60 - secondsOf(parts);
  if (missing > MISSING_SHARE * workout.durationMin * 60) {
    // "2 h with 4x8": what the steps leave out is easy riding, before and after.
    const easy: Part = { seconds: missing / 2, watts: easyWatts, hard: false, work: false };
    parts.unshift(easy);
    parts.push(easy);
  }
  const planned = parts.length > 0 ? secondsOf(parts) : workout.durationMin * 60;
  if (planned < MIN_RIDE_MIN * 60) return null;
  const work = parts.filter((p) => p.work);
  const isEffort: (p: Part) => boolean = parts.some((p) => p.hard) ? (p) => p.hard : secondsOf(work) < STEADY_SHARE * planned ? (p) => p.work : () => false;

  // Efforts with the parts between them; a rest too short to use joins its neighbours.
  const efforts: RideEffort[] = [];
  let gap: Part[] = [];
  let first = -1;
  let last = -1;
  parts.forEach((part, i) => {
    if (!isEffort(part)) {
      if (first >= 0) gap.push(part);
      return;
    }
    const before = efforts[efforts.length - 1];
    const rest = secondsOf(gap);
    if (before && rest <= SHORT_REST_S) {
      const joined = [{ ...part, seconds: before.seconds, watts: before.watts }, ...gap, part];
      efforts[efforts.length - 1] = { seconds: secondsOf(joined), watts: mean(joined, part.watts), rest: 0, restWatts: easyWatts };
    } else {
      if (before) Object.assign(before, { rest, restWatts: mean(gap, easyWatts) });
      efforts.push({ seconds: part.seconds, watts: part.watts, rest: 0, restWatts: easyWatts });
    }
    gap = [];
    if (first < 0) first = i;
    last = i;
  });
  const lead = first < 0 ? parts : parts.slice(0, first);
  const tail = first < 0 ? [] : parts.slice(last + 1);
  // Not the description, nor "steady on the climbs" in a note: that is about whatever the road brings.
  const text = [workout.title, ...steps.filter((s) => s.kind === 'work').map((s) => (s.note ?? '').replace(/\ben las subidas\b/gi, ''))].join('. ');
  return {
    seconds: planned,
    before: first < 0 ? planned : secondsOf(lead),
    after: secondsOf(tail),
    easyWatts: mean([...lead, ...tail], easyWatts),
    efforts,
    climbs: efforts.length > 0 && asksForClimbs(text),
    vague: untold && (HARD.includes(workout.intensity) || VAGUE_WORDS.test(`${workout.title} ${workout.description ?? ''}`)),
  };
}

// ---------------------------------------------------------------------------
// The athlete's pace
// ---------------------------------------------------------------------------

export interface RidePace {
  model: BikeModel;
  /** The athlete's real speed over the model's (1 = as calculated). */
  factor: number;
}

/** Average speed of a real ride over the speed on the flat without stops: hills, corners and traffic. */
const OUTDOOR_SHARE = 0.88;
const PACE_DAYS = 90;
const PACE_MIN_RIDES = 3;

type PastRide = Pick<Workout, 'sport' | 'title' | 'status' | 'date' | 'completed'>;

/** How fast the athlete really rides, from the last outdoor rides with distance; the model alone without them. */
export function ridePace(workouts: readonly PastRide[], athlete: RideAthlete, today: ISODate): RidePace {
  const model = bikeModelFor(athlete.level);
  const from = addDays(today, -PACE_DAYS);
  const speeds = workouts
    .filter((w) => w.sport === 'bike' && w.status === 'completed' && w.date >= from && w.date <= today && isOutdoorSession(w))
    .map((w) => ((w.completed?.durationMin ?? 0) >= 40 ? (w.completed?.distanceM ?? 0) / ((w.completed?.durationMin ?? 1) * 60) : 0))
    .filter((v) => v > 3.3 && v < 12.5)
    .sort((a, b) => a - b);
  if (speeds.length < PACE_MIN_RIDES) return { model, factor: 1 };
  const ftp = athlete.thresholds?.ftpW ?? FTP_BY_LEVEL[athlete.level ?? 'intermediate'];
  const expected = flatSpeedMs(ftp * 0.65, model) * OUTDOOR_SHARE;
  return { model, factor: Math.max(0.75, Math.min(1.25, speeds[Math.floor(speeds.length / 2)] / expected)) };
}

/** Kilometres to ask the server for: in tens, so one search serves many sessions. */
export function rideKm(session: RideSession, pace: RidePace): number {
  // Repeating a climb takes its time out of the loop that leads to it.
  const repeats = session.climbs ? session.efforts.slice(0, -1).reduce((sum, e) => sum + e.seconds + e.rest, 0) : 0;
  const efforts = session.climbs ? [] : session.efforts;
  const hard = efforts.reduce((sum, e) => sum + e.seconds * flatSpeedMs(e.watts, pace.model), 0);
  const easy = session.seconds - repeats - efforts.reduce((sum, e) => sum + e.seconds, 0);
  const km = ((hard + easy * flatSpeedMs(session.easyWatts, pace.model)) * OUTDOOR_SHARE * pace.factor) / 1000;
  return Math.max(20, Math.min(180, Math.round(km / 10) * 10));
}

// ---------------------------------------------------------------------------
// Riding a route on paper
// ---------------------------------------------------------------------------

export type RideVerdict = 'good' | 'fair' | 'poor';

export interface RideFitEffort {
  /** Metres ridden when it starts and ends. */
  from: number;
  to: number;
  seconds: number;
  /** Average slope, 0.05 = 5 %. */
  grade: number;
  events: RideEvent[];
}

export interface RideFit {
  track: RideTrack;
  /** Stretches of the route in the order they are ridden, in metres of the route; more than one = part of it is repeated. */
  legs: [number, number][];
  distanceM: number;
  seconds: number;
  climbM: number;
  efforts: RideFitEffort[];
  /** Everything met on the way. */
  events: RideEvent[];
  /** Longest stretch without anything that stops, metres. */
  clearM: number;
  /** The same climb once per effort (`times`), or a stretch ridden there and back `times` more times. */
  repeats: { metres: number; times: number; climb: boolean } | null;
  verdict: RideVerdict;
  score: number;
}

/** Can make the rider put a foot down; the rest only slows. */
export const STOPPING: readonly RideEventKind[] = ['signal', 'stop', 'rail', 'yield', 'crossing', 'uturn'];
const WEIGHT: Readonly<Record<RideEventKind, number>> = { signal: 1, stop: 1, rail: 0.7, yield: 0.7, crossing: 0.6, uturn: 0.7, turn: 0.35, roundabout: 0.35 };
/** Seconds each one takes on average, counting the times nobody has to stop. */
const DELAY: Readonly<Record<RideEventKind, number>> = { signal: 15, stop: 8, rail: 4, yield: 5, crossing: 5, uturn: 10, turn: 4, roundabout: 4 };
const TOWN_MS = 25 / 3.6;
const DOWNHILL_MS = 48 / 3.6;
/** Steeper down than this, the power of an interval cannot be held. */
const DESCENT = -0.025;
const MIN_CLIMB = 0.035;
/** Accepted difference between the ride and the plan. */
const TIME_LIMIT = 0.12;
const TIME_FREE = 0.04;

interface Stretch {
  /** Metres of the route at both ends; `b < a` = ridden backwards. */
  a: number;
  b: number;
  grade: number;
  urban: boolean;
  national: boolean;
  unpaved: boolean;
  events: RideEvent[];
}

/** The route as short stretches in riding order, and the index where each leg starts. */
function stretches(track: RideTrack, legs: readonly (readonly [number, number])[]): { list: Stretch[]; starts: number[] } {
  const heightAt = (m: number) => {
    const x = m / RIDE_GRID_M;
    const i = Math.min(track.elevation.length - 1, Math.floor(x));
    const next = track.elevation[Math.min(track.elevation.length - 1, i + 1)];
    return (track.elevation[i] ?? 0) + ((next ?? 0) - (track.elevation[i] ?? 0)) * Math.min(1, x - i);
  };
  const out: Stretch[] = [];
  const starts: number[] = [];
  let heading = 1;
  let at = 0;
  legs.forEach(([from, to]) => {
    const dir = to >= from ? 1 : -1;
    // Turning round is a stretch of its own, without length: it belongs to neither leg.
    if (dir !== heading || from !== at) {
      const kind = track.events.some((e) => e.kind === 'roundabout' && e.m === at) ? 'roundabout' : 'uturn';
      out.push({ a: from, b: from, grade: 0, urban: false, national: false, unpaved: false, events: [{ m: from, kind, dir: 0 }] });
    }
    heading = dir;
    at = to;
    starts.push(out.length);
    const [low, high] = [Math.min(from, to), Math.max(from, to)];
    const cuts = [low];
    for (let m = (Math.floor(low / RIDE_GRID_M) + 1) * RIDE_GRID_M; m < high; m += RIDE_GRID_M) cuts.push(m);
    if (high > low) cuts.push(high);
    const piece: Stretch[] = [];
    let e = 0;
    let r = 0;
    for (let i = 0; i + 1 < cuts.length; i += 1) {
      const [x, y] = [cuts[i], cuts[i + 1]];
      while (r + 1 < track.roads.length && track.roads[r + 1].m <= x) r += 1;
      while (e < track.events.length && track.events[e].m < x) e += 1;
      const events: RideEvent[] = [];
      for (; e < track.events.length && track.events[e].m < y; e += 1) if (track.events[e].dir !== -dir) events.push(track.events[e]);
      const road = track.roads[r];
      const grade = (dir * (heightAt(y) - heightAt(x))) / (y - x);
      piece.push({ a: dir > 0 ? x : y, b: dir > 0 ? y : x, grade, urban: road?.urban === true, national: road?.kind === 'national', unpaved: road?.unpaved === true, events });
    }
    if (dir < 0) {
      piece.reverse();
      for (const s of piece) s.events.reverse();
    }
    out.push(...piece);
  });
  return { list: out, starts };
}

/** Running totals along the ride: any stretch is a subtraction. */
interface Ledger {
  size: number;
  metres: number[];
  /** Weight of what gets in the way. */
  trouble: number[];
  /** Metres where an effort is worth less: town, national road, no asphalt, steep descent. */
  bad: number[];
  seconds: (watts: number) => number[];
}

function ledger(list: readonly Stretch[], pace: RidePace): Ledger {
  const totals = (value: (s: Stretch) => number): number[] => {
    const out = [0];
    for (const s of list) out.push(out[out.length - 1] + value(s));
    return out;
  };
  const length = (s: Stretch) => Math.abs(s.b - s.a);
  const speeds = new Map<number, number>();
  const byWatts = new Map<number, number[]>();
  const speedOf = (watts: number, grade: number): number => {
    const slope = Math.round(grade * 250) / 250;
    const key = Math.round(watts * 10) * 1000 + slope * 250;
    const known = speeds.get(key);
    if (known !== undefined) return known;
    const v = Math.min(DOWNHILL_MS, speedMs(watts, pace.model, slope) * pace.factor);
    speeds.set(key, v);
    return v;
  };
  return {
    size: list.length,
    metres: totals(length),
    trouble: totals((s) => s.events.reduce((sum, e) => sum + WEIGHT[e.kind], 0)),
    bad: totals((s) => length(s) * ((s.urban ? 1 : 0) + (s.national ? 0.5 : 0) + (s.unpaved ? 2 : 0) + (s.grade < DESCENT ? 4 : 0))),
    seconds(watts) {
      const known = byWatts.get(watts);
      if (known) return known;
      const out = totals((s) => {
        const v = Math.max(1.5, speedOf(watts, s.grade));
        return length(s) / (s.urban ? Math.min(TOWN_MS, v) : v) + s.events.reduce((sum, e) => sum + DELAY[e.kind], 0);
      });
      byWatts.set(watts, out);
      return out;
    },
  };
}

/** First index whose running total reaches `value` (the last one when none does). */
function indexAt(totals: readonly number[], value: number): number {
  let lo = 0;
  let hi = totals.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (totals[mid] >= value) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

/** Seconds the whole route may take at easy pace to last what the session does: the efforts cover more ground. */
function easySeconds(session: RideSession, pace: RidePace): number {
  const easy = flatSpeedMs(session.easyWatts, pace.model);
  return session.efforts.reduce((sum, e) => sum + e.seconds * (flatSpeedMs(e.watts, pace.model) / easy - 1), session.seconds);
}

interface Placed {
  /** Start and end of each effort, as indexes of the ledger. */
  spans: [number, number][];
  cost: number;
}

/** Cost of doing an effort between two points: what cuts it, and how much of it is on a bad road. */
function effortCost(book: Ledger, from: number, to: number): number {
  const metres = book.metres[to] - book.metres[from] || 1;
  return book.trouble[to] - book.trouble[from] + (book.bad[to] - book.bad[from]) / metres;
}

/**
 * Best places for the efforts along the ride (dynamic programming, last to first). The easy minutes
 * before them and the rests may grow a little to leave a village or a junction behind; the efforts
 * never change.
 */
function placeEfforts(book: Ledger, session: RideSession): Placed | null {
  const n = session.efforts.length;
  const easy = book.seconds(session.easyWatts);
  const lastEnd = indexAt(easy, easy[book.size] - Math.min(session.after, 300));
  const best: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(book.size + 1).fill(Number.POSITIVE_INFINITY));
  const next: number[][] = Array.from({ length: n }, () => new Array<number>(book.size + 1).fill(-1));
  const ends: number[][] = Array.from({ length: n }, () => new Array<number>(book.size + 1).fill(-1));
  best[n].fill(0);
  for (let k = n - 1; k >= 0; k -= 1) {
    const effort = session.efforts[k];
    const work = book.seconds(effort.watts);
    const rest = book.seconds(effort.restWatts);
    const slack = Math.max(90, Math.min(300, effort.rest * 0.6));
    for (let i = 0; i < lastEnd; i += 1) {
      if (work[book.size] - work[i] < effort.seconds) break;
      const end = indexAt(work, work[i] + effort.seconds);
      if (end > lastEnd) break;
      ends[k][i] = end;
      let onward = k === n - 1 ? 0 : Number.POSITIVE_INFINITY;
      if (k < n - 1) {
        for (let j = indexAt(rest, rest[end] + effort.rest); j <= book.size && rest[j] - rest[end] <= effort.rest + slack; j += 1) {
          const cost = best[k + 1][j] + (0.06 * (rest[j] - rest[end] - effort.rest)) / 60;
          if (cost < onward) {
            onward = cost;
            next[k][i] = j;
          }
        }
      }
      best[k][i] = effortCost(book, i, end) + onward;
    }
  }
  const earliest = Math.max(session.before * 0.7, Math.min(session.before, 480));
  const latest = session.before + Math.max(600, 0.35 * (session.before + session.after));
  let start = -1;
  let cost = Number.POSITIVE_INFINITY;
  for (let i = indexAt(easy, earliest); i <= book.size && easy[i] <= latest; i += 1) {
    const total = best[0][i] + (0.01 * Math.abs(easy[i] - session.before)) / 60;
    if (total < cost) {
      cost = total;
      start = i;
    }
  }
  if (start < 0) return null;
  const spans: [number, number][] = [];
  for (let k = 0, i = start; k < n; k += 1) {
    spans.push([i, ends[k][i]]);
    i = next[k][i];
  }
  return { spans, cost };
}

/** Longest stretch without anything that stops. */
function clearMetres(events: readonly { at: number; kind: RideEventKind }[], total: number): number {
  const stops = [0, ...events.filter((e) => STOPPING.includes(e.kind)).map((e) => e.at), total];
  return Math.round(stops.reduce((best, m, i) => (i > 0 ? Math.max(best, m - stops[i - 1]) : best), 0));
}

function verdictOf(session: RideSession, efforts: readonly RideFitEffort[], events: readonly RideEvent[], metres: number): RideVerdict {
  const stops = (list: readonly RideEvent[]) => list.filter((e) => STOPPING.includes(e.kind)).length;
  if (session.efforts.length === 0) {
    const perKm = stops(events) / (metres / 1000);
    return perKm <= 0.6 ? 'good' : perKm <= 1.2 ? 'fair' : 'poor';
  }
  if (session.climbs && efforts.some((e) => e.grade < MIN_CLIMB * 0.8)) return 'poor';
  const all = efforts.flatMap((e) => e.events);
  const minutes = efforts.reduce((sum, e) => sum + e.seconds, 0) / 60;
  const downhill = efforts.some((e) => e.grade < DESCENT);
  if (stops(all) === 0 && all.length <= Math.max(1, minutes / 12) && !downhill) return 'good';
  return stops(all) <= Math.max(1, minutes / 20) && all.length <= Math.max(3, minutes / 4) ? 'fair' : 'poor';
}

/** Seconds of the whole ride; `rests` when they are not simply the road between two efforts. */
function totalSeconds(book: Ledger, session: RideSession, spans: readonly (readonly [number, number])[], rests?: readonly number[]): number {
  const easy = book.seconds(session.easyWatts);
  if (spans.length === 0) return easy[book.size];
  let seconds = easy[spans[0][0]] + easy[book.size] - easy[spans[spans.length - 1][1]];
  session.efforts.forEach((e, k) => {
    seconds += e.seconds;
    const rest = book.seconds(e.restWatts);
    if (k + 1 < spans.length) seconds += rests?.[k] ?? rest[spans[k + 1][0]] - rest[spans[k][1]];
  });
  return seconds;
}

/** The ride once the efforts have their place; null when it takes too long or too little. */
function finish(track: RideTrack, legs: [number, number][], list: readonly Stretch[], book: Ledger, placed: Placed, session: RideSession, restSeconds?: readonly number[]): RideFit | null {
  const { spans } = placed;
  const seconds = totalSeconds(book, session, spans, restSeconds);
  const off = Math.abs(seconds / session.seconds - 1);
  if (off > TIME_LIMIT) return null;
  const heights = list.map((s) => s.grade * Math.abs(s.b - s.a));
  let up = 0;
  let pending = 0;
  for (const h of heights) {
    // Same rule as the server: ups and downs under 5 m are noise of the terrain model.
    pending += h;
    if (Math.abs(pending) < 5) continue;
    up += Math.max(0, pending);
    pending = 0;
  }
  const events = list.flatMap((s) => s.events);
  const placedEvents = list.flatMap((s, i) => s.events.map((e) => ({ at: book.metres[i] + Math.abs(e.m - s.a), kind: e.kind })));
  const metres = book.metres[book.size];
  const efforts = spans.map(([from, to], k): RideFitEffort => {
    const length = book.metres[to] - book.metres[from];
    return {
      from: Math.round(book.metres[from]),
      to: Math.round(book.metres[to]),
      seconds: session.efforts[k].seconds,
      grade: length > 0 ? heights.slice(from, to).reduce((sum, h) => sum + h, 0) / length : 0,
      events: list.slice(from, to).flatMap((s) => s.events),
    };
  });
  const everywhere = (0.025 * book.trouble[book.size]) + (1.5 * book.bad[book.size]) / metres;
  return {
    track,
    legs,
    distanceM: Math.round(metres),
    seconds: Math.round(seconds),
    climbM: Math.round(up),
    efforts,
    events,
    clearM: clearMetres(placedEvents, metres),
    repeats: null,
    verdict: verdictOf(session, efforts, events, metres),
    score: placed.cost + everywhere + 10 * Math.max(0, off - TIME_FREE),
  };
}

type Turn = RideTrack['turns'][number];

/** The turn that leaves out about `excess` easy seconds without touching `keep` (metres of the route); null when none is close. */
function turnFor(track: RideTrack, book: Ledger, easy: readonly number[], excess: number, limit: number, keep: readonly [number, number] | null): Turn | null {
  let best: Turn | null = null;
  // Better than not turning, and close enough for the ride to be accepted.
  let off = Math.min(excess, limit);
  for (const turn of track.turns) {
    const [out, back] = turn;
    if (keep && out < keep[1] && back > keep[0]) continue;
    const cut = easy[indexAt(book.metres, back)] - easy[indexAt(book.metres, out)];
    if (Math.abs(cut - excess) >= off) continue;
    off = Math.abs(cut - excess);
    best = turn;
  }
  return best;
}

/** The route as it is, or turning round earlier when it would take too long. */
function fitAsItComes(track: RideTrack, session: RideSession, pace: RidePace): RideFit | null {
  let legs: [number, number][] = [[0, track.distanceM]];
  let { list } = stretches(track, legs);
  let book = ledger(list, pace);
  const easy = book.seconds(session.easyWatts);
  const excess = easy[book.size] - easySeconds(session, pace);
  const turn = excess > 0.02 * session.seconds ? turnFor(track, book, easy, excess, TIME_LIMIT * session.seconds, null) : null;
  if (turn) {
    legs = [
      [0, turn[0]],
      [turn[1], track.distanceM],
    ];
    list = stretches(track, legs).list;
    book = ledger(list, pace);
  }
  const placed = session.efforts.length > 0 ? placeEfforts(book, session) : { spans: [], cost: 0 };
  return placed && finish(track, legs, list, book, placed, session);
}

/** Nobody is sent to turn round on a one-way road or in the traffic of a national one. */
const noTurning = (road: RideTrack['roads'][number]): boolean => road.oneWay || road.kind === 'national';

/** Shortest stretch worth riding up and down, and how many are tried per route. */
const SHUTTLE_MIN_M = 2_000;
const SHUTTLES_TRIED = 3;
/** More laps than this up and down the same road is not a ride to propose. */
const SHUTTLE_LAPS = 4;
/** Riding the same stretch again is duller than a loop just as good. */
const SHUTTLE_COST = 0.4;

/** Stretches out of town where it can turn round, with nothing to slow for: the longest first. */
function cleanStretches(track: RideTrack): [number, number][] {
  const cuts = [
    ...track.events.map((e): [number, number] => [e.m, e.m]),
    ...track.roads.flatMap((r, i): [number, number][] => (noTurning(r) || r.urban || r.unpaved ? [[r.m, track.roads[i + 1]?.m ?? track.distanceM]] : [])),
    [track.distanceM, track.distanceM] as [number, number],
  ].sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  let from = 0;
  for (const [a, b] of cuts) {
    if (a - from >= SHUTTLE_MIN_M) out.push([from, a]);
    from = Math.max(from, b);
  }
  return out.sort((a, b) => b[1] - b[0] - (a[1] - a[0])).slice(0, SHUTTLES_TRIED);
}

/** How far past the clean stretch the rider may go to turn round for home. */
const TURN_NEAR_M = 1_500;

/**
 * Repeats the cleanest stretch, there and back, until the ride lasts what the session does: on a short
 * route as it is, or going no farther than that stretch on a long one.
 */
function fitShuttling(track: RideTrack, session: RideSession, pace: RidePace): RideFit[] {
  const book = ledger(stretches(track, [[0, track.distanceM]]).list, pace);
  const easy = book.seconds(session.easyWatts);
  const at = (m: number) => easy[indexAt(book.metres, m)];
  const missing = easySeconds(session, pace) - easy[book.size];
  return cleanStretches(track).flatMap(([a, b]): RideFit[] => {
    const home = track.turns.find(([out]) => out >= b && out <= b + TURN_NEAR_M);
    return [null, home ?? null].flatMap((turn, i): RideFit[] => {
      if (i > 0 && !turn) return [];
      const speed = (b - a) / (at(b) - at(a) || 1);
      const extra = (missing + (turn ? at(turn[1]) - at(turn[0]) : 0)) * speed;
      if (extra < 2 * SHUTTLE_MIN_M) return [];
      const times = Math.ceil(extra / (2 * (b - a)));
      if (times > SHUTTLE_LAPS) return [];
      const from = Math.round(b - extra / (2 * times));
      const legs: [number, number][] = [[0, b]];
      for (let k = 0; k < times; k += 1) legs.push([b, from], [from, b]);
      if (turn) legs.push([b, turn[0]], [turn[1], track.distanceM]);
      else legs.push([b, track.distanceM]);
      const ridden = stretches(track, legs).list;
      const laps = ledger(ridden, pace);
      const placed = placeEfforts(laps, session);
      const fit = placed && finish(track, legs, ridden, laps, { ...placed, cost: placed.cost + SHUTTLE_COST }, session);
      return fit ? [{ ...fit, repeats: { metres: b - from, times, climb: false } }] : [];
    });
  });
}

/** Climbs tried in full per route: the best looking ones. */
const CLIMBS_TRIED = 4;

/**
 * Every effort up the same climb, riding back down to recover: from its foot, up as far as each effort
 * lasts. Only where it can turn round. A climb the route goes down is climbed from the other side.
 */
function fitOnClimb(track: RideTrack, session: RideSession, pace: RidePace): RideFit[] {
  const whole = ledger(stretches(track, [[0, track.distanceM]]).list, pace);
  const wholeEasy = whole.seconds(session.easyWatts);
  const ways = ([1, -1] as const).map((dir) => {
    const { list } = stretches(track, [dir > 0 ? [0, track.distanceM] : [track.distanceM, 0]]);
    return { dir, list, book: ledger(list, pace) };
  });
  const forbidden = (m1: number, m2: number) => {
    const [low, high] = [Math.min(m1, m2), Math.max(m1, m2)];
    return track.roads.some((r, i) => noTurning(r) && r.m < high && (track.roads[i + 1]?.m ?? track.distanceM) > low);
  };
  const feet: Climb[] = [];
  for (const { dir, list, book } of ways) {
    for (let i = 0; i < book.size; i += 1) {
      const tops = session.efforts.map((e) => {
        const work = book.seconds(e.watts);
        return work[book.size] - work[i] >= e.seconds ? indexAt(work, work[i] + e.seconds) : -1;
      });
      const top = Math.max(...tops);
      if (tops.includes(-1)) break;
      const metres = book.metres[top] - book.metres[i];
      const rise = list.slice(i, top).reduce((sum, s) => sum + s.grade * Math.abs(s.b - s.a), 0);
      const grade = rise / metres;
      if (grade < MIN_CLIMB || forbidden(list[i].a, list[top - 1].b)) continue;
      feet.push({ dir, foot: list[i].a, tops: tops.map((t) => list[t - 1].b), cost: effortCost(book, i, top) + 12 * Math.abs(grade - 0.06) });
    }
  }
  const out: RideFit[] = [];
  const tried: number[] = [];
  for (const climb of feet.sort((a, b) => a.cost - b.cost)) {
    if (tried.length >= CLIMBS_TRIED) break;
    if (tried.some((m) => Math.abs(m - climb.foot) < 1_000)) continue;
    tried.push(climb.foot);
    // Without a turn first, to know how much time is left over; then turning round where it fits.
    const ends = [climb.foot, ...climb.tops];
    const keep: [number, number] = [Math.min(...ends), Math.max(...ends)];
    const plain = climbLegs(track, climb, null);
    const excess = climbSeconds(track, plain, session, pace) - session.seconds;
    const turn = excess > 0.02 * session.seconds ? turnFor(track, whole, wholeEasy, excess, TIME_LIMIT * session.seconds, keep) : null;
    const { legs, first } = turn ? climbLegs(track, climb, turn) : plain;
    const { list, starts } = stretches(track, legs);
    const book = ledger(list, pace);
    const { spans, rests } = climbSpans(starts, list, book, first, session);
    const easy = book.seconds(session.easyWatts);
    const late = (0.02 * Math.abs(easy[spans[0][0]] - session.before)) / 60;
    const fit = finish(track, legs, list, book, { spans, cost: climb.cost + late }, session, rests);
    if (fit) out.push(session.efforts.length > 1 ? { ...fit, repeats: { metres: keep[1] - keep[0], times: session.efforts.length, climb: true } } : fit);
  }
  return out;
}

interface Climb {
  dir: 1 | -1;
  foot: number;
  /** Where each effort ends. */
  tops: number[];
  cost: number;
}

/** The way there, each effort followed by its way down, and home; `first` = leg of the first effort. */
function climbLegs(track: RideTrack, climb: Climb, turn: Turn | null): { legs: [number, number][]; first: number } {
  const legs: [number, number][] = [];
  const go = (from: number, to: number) => {
    if (turn && turn[0] >= from && turn[1] <= to) legs.push([from, turn[0]], [turn[1], to]);
    else legs.push([from, to]);
  };
  go(0, climb.foot);
  const first = legs.length;
  climb.tops.forEach((top, k) => {
    legs.push([climb.foot, top]);
    // The last time up the route goes on over the top, unless it came down this way.
    if (k + 1 < climb.tops.length || climb.dir < 0) legs.push([top, climb.foot]);
  });
  go(legs[legs.length - 1][1], track.distanceM);
  return { legs, first };
}

function climbSpans(starts: readonly number[], list: readonly Stretch[], book: Ledger, first: number, session: RideSession): { spans: [number, number][]; rests: number[] } {
  const spans = session.efforts.map((_, k): [number, number] => [starts[first + 2 * k], indexOfEnd(starts, first + 2 * k, list)]);
  return { spans, rests: spans.slice(1).map(([from], k) => {
    const rest = book.seconds(session.efforts[k].restWatts);
    return Math.max(session.efforts[k].rest, rest[from] - rest[spans[k][1]]);
  }) };
}

function climbSeconds(track: RideTrack, { legs, first }: { legs: [number, number][]; first: number }, session: RideSession, pace: RidePace): number {
  const { list, starts } = stretches(track, legs);
  const book = ledger(list, pace);
  const { spans, rests } = climbSpans(starts, list, book, first, session);
  return totalSeconds(book, session, spans, rests);
}

/** Where a leg ends: at the turn before the next one, or right where the next one starts. */
function indexOfEnd(starts: readonly number[], leg: number, list: readonly Stretch[]): number {
  const next = starts[leg + 1];
  return list[next - 1].a === list[next - 1].b ? next - 1 : next;
}

/** Share of a route that runs on the same roads as another. */
function overlap(a: RideTrack, b: RideTrack): number {
  const cells = (t: RideTrack) => new Set(decodePolyline(t.polyline).map((p) => `${Math.round(p.lat * 400)},${Math.round(p.lng * 300)}`));
  const [x, y] = [cells(a), cells(b)];
  return [...x].filter((c) => y.has(c)).length / Math.max(1, Math.min(x.size, y.size));
}

const PROPOSALS = 3;
const SAME_RIDE = 0.7;

/** Every way of doing the session on one route; empty when it cannot last what it should. */
export function fitRide(track: RideTrack, session: RideSession, pace: RidePace): RideFit[] {
  const climbing = session.climbs ? fitOnClimb(track, session, pace) : [];
  if (climbing.length > 0) return climbing;
  const plain = fitAsItComes(track, session, pace);
  return [...(plain ? [plain] : []), ...(session.efforts.length > 0 ? fitShuttling(track, session, pace) : [])];
}

/** The best rides for the session, best first and different from each other; the ones that do not suit it only when there is nothing else. */
export function bestRides(fits: readonly RideFit[]): RideFit[] {
  const order: readonly RideVerdict[] = ['good', 'fair', 'poor'];
  const suits = fits.filter((f) => f.verdict !== 'poor');
  const out: RideFit[] = [];
  for (const fit of [...(suits.length > 0 ? suits : fits)].sort((a, b) => order.indexOf(a.verdict) - order.indexOf(b.verdict) || a.score - b.score)) {
    if (out.length >= PROPOSALS) break;
    if (out.every((o) => o.track.id !== fit.track.id && overlap(o.track, fit.track) < SAME_RIDE)) out.push(fit);
  }
  return out;
}

// ---------------------------------------------------------------------------
// The line on the road
// ---------------------------------------------------------------------------

export interface RidePoint extends LatLng {
  ele: number;
  /** Metres ridden. */
  at: number;
}

function metresBetween(a: LatLng, b: LatLng): number {
  return Math.hypot((b.lng - a.lng) * Math.cos((a.lat * Math.PI) / 180), b.lat - a.lat) * 111_320;
}

/** The line of a route with the metres of each point (scaled to the measured distance). */
function measured(track: RideTrack): { points: LatLng[]; along: number[] } {
  const points = decodePolyline(track.polyline);
  const along = [0];
  for (let i = 1; i < points.length; i += 1) along.push(along[i - 1] + metresBetween(points[i - 1], points[i]));
  const scale = track.distanceM / (along[along.length - 1] || 1);
  return { points, along: along.map((m) => m * scale) };
}

function between({ points, along }: { points: LatLng[]; along: number[] }, m: number): LatLng {
  const i = Math.max(1, Math.min(points.length - 1, indexAt(along, m)));
  const span = along[i] - along[i - 1];
  const t = span > 0 ? Math.max(0, Math.min(1, (m - along[i - 1]) / span)) : 0;
  return { lat: points[i - 1].lat + (points[i].lat - points[i - 1].lat) * t, lng: points[i - 1].lng + (points[i].lng - points[i - 1].lng) * t };
}

/** Every point of the ride in the order it is ridden, repeated stretches included. */
export function rideLine(fit: RideFit): RidePoint[] {
  const line = measured(fit.track);
  const heights = fit.track.elevation;
  const out: RidePoint[] = [];
  let ridden = 0;
  for (const [from, to] of fit.legs) {
    const [low, high] = [Math.min(from, to), Math.max(from, to)];
    const marks = [low, ...line.along.filter((m) => m > low && m < high), high];
    if (to < from) marks.reverse();
    for (const m of marks) out.push({ ...between(line, m), ele: heights[Math.min(heights.length - 1, Math.round(m / RIDE_GRID_M))] ?? 0, at: ridden + Math.abs(m - from) });
    ridden += high - low;
  }
  return out;
}

/** The exact point of the ride at a ridden distance. */
function pointAt(line: readonly RidePoint[], at: number): RidePoint {
  const i = line.findIndex((p) => p.at >= at);
  if (i <= 0) return line[i < 0 ? line.length - 1 : 0];
  const [a, b] = [line[i - 1], line[i]];
  const t = b.at > a.at ? (at - a.at) / (b.at - a.at) : 1;
  return { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t, ele: a.ele + (b.ele - a.ele) * t, at };
}

/** Part of the ride between two ridden distances. */
export function lineBetween(line: readonly RidePoint[], from: number, to: number): RidePoint[] {
  return [pointAt(line, from), ...line.filter((p) => p.at > from && p.at < to), pointAt(line, to)];
}

/** Metres of the route ridden between two ridden distances, one piece per leg. */
function piecesOf(fit: RideFit, from: number, to: number): [number, number][] {
  let ridden = 0;
  return fit.legs.flatMap(([a, b]): [number, number][] => {
    const length = Math.abs(b - a);
    const start = Math.max(0, from - ridden);
    const end = Math.min(length, to - ridden);
    ridden += length;
    if (end <= start) return [];
    return [b >= a ? [a + start, a + end] : [a - end, a - start]];
  });
}

/** The road most of a ridden stretch goes along; empty when it has no name. */
export function mainRoad(fit: RideFit, from: number, to: number): string {
  const { roads, distanceM } = fit.track;
  const metres = new Map<string, number>();
  for (const [low, high] of piecesOf(fit, from, to)) {
    roads.forEach((road, i) => {
      const shared = Math.min(high, roads[i + 1]?.m ?? distanceM) - Math.max(low, road.m);
      if (shared > 0 && road.name) metres.set(road.name, (metres.get(road.name) ?? 0) + shared);
    });
  }
  return [...metres].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
}

/** Share of a ridden stretch on national roads: the ones with most traffic. */
export function nationalShare(fit: RideFit, from: number, to: number): number {
  const { roads, distanceM } = fit.track;
  let metres = 0;
  for (const [low, high] of piecesOf(fit, from, to)) {
    roads.forEach((road, i) => {
      if (road.kind === 'national') metres += Math.max(0, Math.min(high, roads[i + 1]?.m ?? distanceM) - Math.max(low, road.m));
    });
  }
  return metres / (to - from || 1);
}

/** What the ride is called: the town or pass farthest along from both ends, or its main road. */
export function rideName(fit: RideFit): string {
  const passed = piecesOf(fit, 0, fit.distanceM);
  const inside = (m: number) => Math.min(m, fit.track.distanceM - m);
  const place = fit.track.places.filter((p) => passed.some(([a, b]) => p.m >= a && p.m <= b)).sort((a, b) => inside(b.m) - inside(a.m))[0];
  return place && inside(place.m) > 0.1 * fit.track.distanceM ? place.name : mainRoad(fit, 0, fit.distanceM);
}

const xml = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** GPX 1.1: the line with its height and a waypoint where each effort starts and ends. `labels` has one name per effort. */
export function rideGpx(fit: RideFit, name: string, labels: readonly string[]): string {
  const line = rideLine(fit);
  const coords = (p: LatLng) => `lat="${p.lat.toFixed(5)}" lon="${p.lng.toFixed(5)}"`;
  const waypoints = fit.efforts.flatMap((e, i) => [
    `<wpt ${coords(pointAt(line, e.from))}><name>${xml(`${labels[i]}: empieza`)}</name></wpt>`,
    `<wpt ${coords(pointAt(line, e.to))}><name>${xml(`${labels[i]}: acaba`)}</name></wpt>`,
  ]);
  const points = line.map((p) => `<trkpt ${coords(p)}><ele>${p.ele.toFixed(1)}</ele></trkpt>`);
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="RoadTo" xmlns="http://www.topografix.com/GPX/1/1">',
    `<metadata><name>${xml(name)}</name><copyright author="OpenStreetMap contributors"><license>https://www.openstreetmap.org/copyright</license></copyright></metadata>`,
    ...waypoints,
    `<trk><name>${xml(name)}</name><type>cycling</type><trkseg>`,
    ...points,
    '</trkseg></trk>',
    '</gpx>',
  ].join('\n');
}
