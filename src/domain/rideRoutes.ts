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
  /** Easy seconds before the next one (0 after the last). */
  rest: number;
}

export interface RideSession {
  /** Planned seconds of the whole ride. */
  seconds: number;
  /** Easy riding before the first effort and after the last one. */
  before: number;
  after: number;
  easyWatts: number;
  restWatts: number;
  /** Empty: a steady ride, nothing to protect in particular. */
  efforts: RideEffort[];
  /** The efforts are meant to be climbed. */
  climbs: boolean;
}

/** FTP assumed until the athlete has one: typical of each level for a 71 kg rider. */
const FTP_BY_LEVEL: Readonly<Record<AthleteLevel, number>> = { beginner: 150, intermediate: 200, advanced: 250 };
const HARD: readonly Intensity[] = ['tempo', 'threshold', 'vo2', 'race'];
const CLIMB_WORDS = /\b(cuestas?|subidas?|subiendo|puertos?|repechos?|escalada|montaña)\b/i;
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

/** Consecutive steps that share `repeat` are one series, as in the watch export. */
function expand(steps: readonly WorkoutStep[]): WorkoutStep[] {
  const times = (s: WorkoutStep | undefined) => Math.max(1, Math.round(s?.repeat ?? 1));
  const out: WorkoutStep[] = [];
  for (let i = 0; i < steps.length; ) {
    let end = i + 1;
    while (times(steps[i]) > 1 && end < steps.length && times(steps[end]) === times(steps[i])) end += 1;
    for (let round = 0; round < times(steps[i]); round += 1) out.push(...steps.slice(i, end));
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
  const steps = (workout.steps ?? []).filter((s) => s.leg !== 'run' && s.kind !== 'rest');
  if (workout.sport === 'brick' && steps.length === (workout.steps ?? []).length) return null;
  const parts: Part[] = expand(steps).map((s) => {
    const watts = wattsOf(s);
    const seconds = s.durationMin !== undefined ? s.durationMin * 60 : (s.distanceM ?? 0) / flatSpeedMs(watts, model);
    return { seconds, watts, hard: HARD.includes(stepIntensity(s, workout.intensity)), work: s.kind === 'work' };
  });
  const easyWatts = wattsOf({ kind: 'work', intensity: 'endurance' });
  const restWatts = wattsOf({ kind: 'recovery', intensity: 'recovery' });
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
      efforts[efforts.length - 1] = { seconds: secondsOf(joined), watts: mean(joined, part.watts), rest: 0 };
    } else {
      if (before) before.rest = rest;
      efforts.push({ seconds: part.seconds, watts: part.watts, rest: 0 });
    }
    gap = [];
    if (first < 0) first = i;
    last = i;
  });
  const lead = first < 0 ? parts : parts.slice(0, first);
  const tail = first < 0 ? [] : parts.slice(last + 1);
  const text = [workout.title, workout.description ?? '', ...steps.map((s) => s.note ?? '')].join(' ');
  return {
    seconds: planned,
    before: first < 0 ? planned : secondsOf(lead),
    after: secondsOf(tail),
    easyWatts: mean([...lead, ...tail], easyWatts),
    restWatts,
    efforts,
    climbs: efforts.length > 0 && CLIMB_WORDS.test(text),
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

/** Kilometres to ask the server for: steps of 5 up to 60 and of 10 beyond, so one search serves many sessions. */
export function rideKm(session: RideSession, pace: RidePace): number {
  // Repeating a climb takes its time out of the loop that leads to it.
  const repeats = session.climbs ? session.efforts.slice(0, -1).reduce((sum, e) => sum + e.seconds + e.rest, 0) : 0;
  const efforts = session.climbs ? [] : session.efforts;
  const hard = efforts.reduce((sum, e) => sum + e.seconds * flatSpeedMs(e.watts, pace.model), 0);
  const easy = session.seconds - repeats - efforts.reduce((sum, e) => sum + e.seconds, 0);
  const km = ((hard + easy * flatSpeedMs(session.easyWatts, pace.model)) * 0.95 * pace.factor) / 1000;
  return Math.max(15, Math.min(180, km <= 60 ? Math.round(km / 5) * 5 : Math.round(km / 10) * 10));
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
const DESCENT = -0.03;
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
  legs.forEach(([from, to]) => {
    const dir = to >= from ? 1 : -1;
    // Turning round is a stretch of its own, without length: it belongs to neither leg.
    if (dir !== heading) out.push({ a: from, b: from, grade: 0, urban: false, national: false, unpaved: false, events: [{ m: from, kind: 'uturn', dir: 0 }] });
    heading = dir;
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
  const speeds = new Map<string, number>();
  const byWatts = new Map<number, number[]>();
  const speedOf = (watts: number, grade: number): number => {
    const slope = Math.round(grade * 250) / 250;
    const key = `${watts}|${slope}`;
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
    bad: totals((s) => length(s) * ((s.urban ? 1 : 0) + (s.national ? 0.5 : 0) + (s.unpaved ? 2 : 0) + (s.grade < DESCENT ? 1 : 0))),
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
  const rest = book.seconds(session.restWatts);
  const lastEnd = indexAt(easy, easy[book.size] - Math.min(session.after, 300));
  const best: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(book.size + 1).fill(Number.POSITIVE_INFINITY));
  const next: number[][] = Array.from({ length: n }, () => new Array<number>(book.size + 1).fill(-1));
  const ends: number[][] = Array.from({ length: n }, () => new Array<number>(book.size + 1).fill(-1));
  best[n].fill(0);
  for (let k = n - 1; k >= 0; k -= 1) {
    const effort = session.efforts[k];
    const work = book.seconds(effort.watts);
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
  if (stops(all) === 0 && all.length <= Math.max(1, minutes / 12)) return 'good';
  return stops(all) <= Math.max(1, minutes / 20) ? 'fair' : 'poor';
}

/** The ride once the efforts have their place; null when it takes too long or too little. */
function finish(track: RideTrack, legs: [number, number][], list: readonly Stretch[], book: Ledger, placed: Placed, session: RideSession, restSeconds?: readonly number[]): RideFit | null {
  const easy = book.seconds(session.easyWatts);
  const rest = book.seconds(session.restWatts);
  const { spans } = placed;
  let seconds = easy[book.size];
  if (spans.length > 0) {
    seconds = easy[spans[0][0]] + easy[book.size] - easy[spans[spans.length - 1][1]];
    session.efforts.forEach((e, k) => {
      seconds += e.seconds;
      if (k + 1 < spans.length) seconds += restSeconds?.[k] ?? rest[spans[k + 1][0]] - rest[spans[k][1]];
    });
  }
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
    verdict: verdictOf(session, efforts, events, metres),
    score: placed.cost + everywhere + 10 * Math.max(0, off - TIME_FREE),
  };
}

function fitAsItComes(track: RideTrack, session: RideSession, pace: RidePace): RideFit | null {
  const legs: [number, number][] = [[0, track.distanceM]];
  const { list } = stretches(track, legs);
  const book = ledger(list, pace);
  const placed = session.efforts.length > 0 ? placeEfforts(book, session) : { spans: [], cost: 0 };
  return placed && finish(track, legs, list, book, placed, session);
}

/** Climbs tried in full per route: the best looking ones. */
const CLIMBS_TRIED = 4;

/**
 * Every effort up the same climb, riding back down to recover: from its foot, up as far as each effort
 * lasts. Only on roads open both ways. A climb the route goes down is climbed from the other side.
 */
function fitOnClimb(track: RideTrack, session: RideSession, pace: RidePace): RideFit[] {
  const ways = ([1, -1] as const).map((dir) => {
    const { list } = stretches(track, [dir > 0 ? [0, track.distanceM] : [track.distanceM, 0]]);
    return { dir, list, book: ledger(list, pace) };
  });
  const oneWay = (m1: number, m2: number) => {
    const [low, high] = [Math.min(m1, m2), Math.max(m1, m2)];
    return track.roads.some((r, i) => r.oneWay && r.m < high && (track.roads[i + 1]?.m ?? track.distanceM) > low);
  };
  const feet: { dir: 1 | -1; foot: number; tops: number[]; cost: number }[] = [];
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
      if (grade < MIN_CLIMB || oneWay(list[i].a, list[top - 1].b)) continue;
      feet.push({ dir, foot: list[i].a, tops: tops.map((t) => list[t - 1].b), cost: effortCost(book, i, top) + 12 * Math.abs(grade - 0.06) });
    }
  }
  const out: RideFit[] = [];
  const tried: number[] = [];
  for (const climb of feet.sort((a, b) => a.cost - b.cost)) {
    if (tried.length >= CLIMBS_TRIED) break;
    if (tried.some((m) => Math.abs(m - climb.foot) < 1_000)) continue;
    tried.push(climb.foot);
    const legs: [number, number][] = [[0, climb.foot]];
    climb.tops.forEach((top, k) => {
      legs.push([climb.foot, top]);
      // The last time up the route goes on over the top, unless it came down this way.
      if (k + 1 < climb.tops.length || climb.dir < 0) legs.push([top, climb.foot]);
    });
    legs.push([legs[legs.length - 1][1], track.distanceM]);
    const { list, starts } = stretches(track, legs);
    const book = ledger(list, pace);
    const rest = book.seconds(session.restWatts);
    // Legs: the way there, then each effort followed by its way down.
    const spans = climb.tops.map((_, k): [number, number] => [starts[2 * k + 1], indexOfEnd(starts, 2 * k + 1, list)]);
    const rests = spans.slice(1).map(([from], k) => Math.max(session.efforts[k].rest, rest[from] - rest[spans[k][1]]));
    const easy = book.seconds(session.easyWatts);
    const late = (0.02 * Math.abs(easy[spans[0][0]] - session.before)) / 60;
    const fit = finish(track, legs, list, book, { spans, cost: climb.cost + late }, session, rests);
    if (fit) out.push(fit);
  }
  return out;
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

/** The best rides for the session, best first and different from each other; empty when none lasts what it should. */
export function rankRides(tracks: readonly RideTrack[], session: RideSession, pace: RidePace): RideFit[] {
  const fits = tracks.flatMap((track) => {
    const climbing = session.climbs ? fitOnClimb(track, session, pace) : [];
    const plain = climbing.length > 0 ? null : fitAsItComes(track, session, pace);
    return plain ? [plain] : climbing;
  });
  const order: readonly RideVerdict[] = ['good', 'fair', 'poor'];
  const out: RideFit[] = [];
  for (const fit of fits.sort((a, b) => order.indexOf(a.verdict) - order.indexOf(b.verdict) || a.score - b.score)) {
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

/** Every point of the ride in the order it is ridden, repeated stretches included. */
export function rideLine(fit: RideFit): RidePoint[] {
  const points = decodePolyline(fit.track.polyline);
  const along = [0];
  for (let i = 1; i < points.length; i += 1) {
    const [p, q] = [points[i - 1], points[i]];
    const x = (q.lng - p.lng) * Math.cos((p.lat * Math.PI) / 180);
    along.push(along[i - 1] + Math.hypot(x, q.lat - p.lat));
  }
  const scale = fit.track.distanceM / (along[along.length - 1] || 1);
  const heights = fit.track.elevation;
  const pointAt = (m: number): LatLng & { ele: number } => {
    const i = Math.min(points.length - 1, Math.max(1, along.findIndex((a) => a * scale >= m)));
    const span = (along[i] - along[i - 1]) * scale;
    const t = span > 0 ? Math.max(0, Math.min(1, (m - along[i - 1] * scale) / span)) : 0;
    const h = Math.min(heights.length - 1, Math.round(m / RIDE_GRID_M));
    return { lat: points[i - 1].lat + (points[i].lat - points[i - 1].lat) * t, lng: points[i - 1].lng + (points[i].lng - points[i - 1].lng) * t, ele: heights[h] ?? 0 };
  };
  const out: RidePoint[] = [];
  let ridden = 0;
  for (const [from, to] of fit.legs) {
    const [low, high] = [Math.min(from, to), Math.max(from, to)];
    const inside = along.map((a) => a * scale).filter((m) => m > low && m < high);
    const marks = [low, ...inside, high];
    if (to < from) marks.reverse();
    for (const m of marks) out.push({ ...pointAt(m), at: ridden + Math.abs(m - from) });
    ridden += high - low;
  }
  return out;
}

/** Part of the ride between two ridden distances. */
export function lineBetween(line: readonly RidePoint[], from: number, to: number): RidePoint[] {
  return line.filter((p) => p.at >= from && p.at <= to);
}

const xml = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** GPX 1.1: the line with its height and a waypoint where each effort starts and ends. `labels` has one name per effort. */
export function rideGpx(fit: RideFit, name: string, labels: readonly string[]): string {
  const line = rideLine(fit);
  const coords = (p: LatLng) => `lat="${p.lat.toFixed(5)}" lon="${p.lng.toFixed(5)}"`;
  const nearest = (at: number) => line.reduce((best, p) => (Math.abs(p.at - at) < Math.abs(best.at - at) ? p : best), line[0]);
  const waypoints = fit.efforts.flatMap((e, i) => [
    `<wpt ${coords(nearest(e.from))}><name>${xml(`${labels[i]}: empieza`)}</name></wpt>`,
    `<wpt ${coords(nearest(e.to))}><name>${xml(`${labels[i]}: acaba`)}</name></wpt>`,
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
