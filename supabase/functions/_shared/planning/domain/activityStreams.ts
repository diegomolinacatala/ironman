// GENERATED MIRROR of src/domain/activityStreams.ts — do not edit here.
// Edit the app file and run `node scripts/sync-domain-mirror.mjs` (checked by mirror.test.ts).
/**
 * A completed session along its time (docs/ARCHITECTURE.md §37): the watch's readings turned into
 * what the activity screen shows: series of at most MAX_POINTS points, time in zones, splits, laps,
 * best efforts and the power curve.
 *
 * Everything that comes from the heart rate goes to `heart`, apart from `streams`, so that leaving
 * it out for a friend is leaving out one object.
 *
 * PURE and mirrored to supabase/functions/_shared/planning/domain (scripts/sync-domain-mirror.mjs):
 * the server builds them from the FIT file, the app from Apple Salud and for the demo.
 */
import type {
  ActivityClimb,
  ActivityHeart,
  ActivitySegment,
  ActivityStreams,
  ActivityTotals,
  BestEffort,
  Intensity,
  PointRange,
  PowerBest,
  Sport,
  StreamSeries,
  StrengthSet,
  Thresholds,
  ZoneTime,
} from './types.ts';
import { zoneTargets } from './zones.ts';

/** One reading of the watch; absent = not recorded. */
export interface ActivitySample {
  /** Whole seconds from any epoch; only differences matter. */
  t: number;
  hr?: number;
  powerW?: number;
  speedMps?: number;
  /** Metres since the start. */
  distanceM?: number;
  altitudeM?: number;
  /** As the watch stores it: strides (run), turns (bike) or strokes (swim) per minute. */
  cadence?: number;
  tempC?: number;
  /** GPS position in degrees; absent indoors or without a fix. */
  lat?: number;
  lng?: number;
  /** Pool: inside a length the watch counted twice. */
  miscounted?: boolean;
}

export interface LapMark {
  startT: number;
  endT: number;
  /** What the watch wrote for the lap (pauses out); worked out from the samples when missing. */
  seconds?: number;
  distanceM?: number;
}

export interface PoolLength {
  startT: number;
  seconds: number;
  strokes?: number;
}

export interface SetMark extends Pick<StrengthSet, 'exercise' | 'reps' | 'weightKg'> {
  startT: number;
  seconds: number;
}

/** What a file (FIT, Apple Salud) says about one session. */
export interface ActivityFile {
  samples: readonly ActivitySample[];
  laps?: readonly LapMark[];
  /** Swum lengths of a pool session, without the rests at the wall. */
  lengths?: readonly PoolLength[];
  poolLengthM?: number;
  /** Sets of a strength session, without the rests. */
  sets?: readonly SetMark[];
  ascentM?: number;
  descentM?: number;
}

export const MAX_POINTS = 360;
const MIN_STEP_S = 5;
const MIN_SECONDS = 60;
/** Watches write every 1-5 s. A longer hole is a pause, unless the distance went on at the pace of someone moving. */
export const MAX_GAP_S = 5;
/** The pulse or the watts of the last reading are not held for longer than this. */
const MAX_HOLD_S = 30;

/** A longer hole is never filled in: nobody takes this long between two touches, and a damaged file cannot ask for millions of seconds. */
const MAX_HOLE_S = 600;

const SPLIT_M: Partial<Record<Sport, number>> = { run: 1000, bike: 5000, swim: 100, other: 1000 };
/** Slower than this is standing still. */
const MOVING_MPS: Partial<Record<Sport, number>> = { run: 0.8, bike: 1, swim: 0.2 };
/** Resting at the wall: a swim best effort goes on without one. */
const REST_S = 10;
/** A shorter stop inside a split is the noise of the speed. */
const MIN_STOP_S = 3;
/** Faster than this over a whole best effort is a GPS jump, not an athlete. */
const LIMIT_MPS: Partial<Record<Sport, number>> = { run: 11, bike: 30, swim: 2.6 };

const MILE_M = 1609.344;
/** Distances of the best efforts, m. */
export const BEST_DISTANCES: Partial<Record<Sport, readonly number[]>> = {
  run: [400, MILE_M / 2, 1000, MILE_M, 2 * MILE_M, 5000, 10_000, 15_000, 10 * MILE_M, 20_000, 21_097.5, 30_000, 42_195, 50_000],
  bike: [5000, 10_000, 20_000, 30_000, 40_000, 50_000, 80_000, 90_000, 100_000, 160_000, 180_000],
  swim: [100, 200, 400, 750, 1000, 1500, 1900, 3800],
};
const CURVE_SECONDS = [5, 15, 30, 60, 120, 180, 300, 480, 600, 900, 1200, 1800, 2700, 3600, 5400, 7200] as const;

export const POWER_BIN_W = 25;
const MAX_POWER_BINS = 40;

const UPPER_ZONES: readonly Exclude<Intensity, 'race' | 'recovery'>[] = ['endurance', 'tempo', 'threshold', 'vo2'];

const round = (x: number, digits = 0): number => Math.round(x * 10 ** digits) / 10 ** digits;
const isNumber = (x: number | null | undefined): x is number => typeof x === 'number' && Number.isFinite(x);

function meanOf(values: readonly (number | null | undefined)[]): number | null {
  let sum = 0;
  let n = 0;
  for (const v of values) {
    if (!isNumber(v)) continue;
    sum += v;
    n += 1;
  }
  return n > 0 ? sum / n : null;
}

function maxOf(values: readonly (number | null | undefined)[]): number | null {
  let max: number | null = null;
  for (const v of values) if (isNumber(v) && (max === null || v > max)) max = v;
  return max;
}

// ---------------------------------------------------------------------------
// One reading per second
// ---------------------------------------------------------------------------

export interface ActivitySecond extends Omit<ActivitySample, 't' | 'lat' | 'lng'> {
  /** Seconds since the first sample, pauses included. */
  elapsed: number;
}

/**
 * One value per second: a sample is held until the next one (≤ `maxGapS`). A longer hole is a pause and counts once,
 * unless its metres say the athlete kept going: the watch wrote less often («smart recording»), or lost some readings.
 * Without any distance (strength, a trainer) nothing tells them apart: a short hole is recording.
 */
export function resample(samples: readonly ActivitySample[], maxGapS: number = MAX_GAP_S, sport: Sport = 'other'): ActivitySecond[] {
  const slowest = MOVING_MPS[sport] ?? 0.5;
  const fastest = LIMIT_MPS[sport] ?? 30;
  const sorted = [...samples].sort((a, b) => a.t - b.t);
  const still = !sorted.some((s) => s.distanceM);
  const out: ActivitySecond[] = [];
  for (let i = 0; i < sorted.length; i += 1) {
    const { t, lat: _lat, lng: _lng, ...values } = sorted[i];
    const next = sorted[i + 1];
    const dt = next ? next.t - t : 1;
    const advanced = dt >= 1 && next?.distanceM !== undefined && values.distanceM !== undefined ? Math.max(0, next.distanceM - values.distanceM) : null;
    const wentOn = dt > maxGapS && dt <= MAX_HOLE_S && advanced !== null && advanced / dt >= slowest && advanced / dt <= fastest;
    const close = (dt >= 1 && dt <= (still ? Math.max(MAX_HOLD_S, maxGapS) : maxGapS)) || wentOn;
    const metres = close ? advanced : null;
    if (metres !== null && (values.speedMps === undefined || wentOn)) values.speedMps = metres / dt;
    const copies = close ? dt : dt < 1 ? 0 : 1;
    for (let k = 0; k < copies; k += 1) {
      const second: ActivitySecond = { ...(k < Math.max(MAX_HOLD_S, maxGapS) ? values : { speedMps: values.speedMps }), elapsed: t - sorted[0].t + k };
      if (metres !== null) second.distanceM = (values.distanceM ?? 0) + (metres * k) / dt;
      out.push(second);
    }
  }
  return out;
}

/**
 * The watch sometimes takes half a length for a whole one: no athlete swims one in so much less than their
 * usual time. The distance stays as the watch gives it, but there is no best effort in there.
 */
function miscounted(lengths: readonly PoolLength[]): (l: PoolLength) => boolean {
  const times = lengths.map((l) => l.seconds).sort((a, b) => a - b);
  const usual = times[Math.floor(times.length / 2)] ?? 0;
  return (l) => l.seconds < usual * 0.6;
}

/** In a pool there is no GPS: the distance advances evenly along each length swum and stops at the wall. */
function withPoolDistance({ samples, lengths = [], poolLengthM }: ActivityFile): readonly ActivitySample[] {
  if (!poolLengthM || lengths.length === 0 || samples.length === 0) return samples;
  const swum = lengths.filter((l) => l.seconds > 0).sort((a, b) => a.startT - b.startT);
  const twice = miscounted(swum);
  let i = 0;
  const at = (t: number): Pick<ActivitySample, 'distanceM' | 'speedMps' | 'miscounted'> => {
    while (i < swum.length && t >= swum[i].startT + swum[i].seconds) i += 1;
    const l = swum[i];
    const inside = l !== undefined && t >= l.startT;
    return { distanceM: (i + (inside ? (t - l.startT) / l.seconds : 0)) * poolLengthM, speedMps: inside ? poolLengthM / l.seconds : 0, ...(inside && twice(l) ? { miscounted: true } : {}) };
  };
  const sorted = [...samples].sort((a, b) => a.t - b.t);
  const last = swum[swum.length - 1];
  const end = Math.ceil(last.startT + last.seconds);
  // The file may stop with the last touch: close the last length.
  const closed = end > sorted[sorted.length - 1].t ? [...sorted, { ...sorted[sorted.length - 1], t: end }] : sorted;
  // A file may bring one reading per length: every second of a length is written, and the wall stays a pause.
  const swimming = (t: number) => swum.some((l) => t >= l.startT && t < l.startT + l.seconds);
  const dense = closed.flatMap((s, k) => {
    const hole = (closed[k + 1]?.t ?? s.t) - s.t;
    if (hole <= MAX_GAP_S || hole > MAX_HOLE_S) return [s];
    return [s, ...Array.from({ length: hole - 1 }, (_, j) => ({ ...(j + 1 < MAX_HOLD_S ? s : {}), t: s.t + j + 1 })).filter((x) => swimming(x.t))];
  });
  return dense.map((s) => ({ ...s, ...at(s.t) }));
}

// ---------------------------------------------------------------------------
// Whole-session arrays (one entry per second)
// ---------------------------------------------------------------------------

/** Metres covered at each second, never going back; null without a distance. */
function coveredMetres(secs: readonly ActivitySecond[], sport: Sport): number[] | null {
  const first = secs.find((s) => s.distanceM !== undefined)?.distanceM;
  if (first === undefined) return null;
  let last = 0;
  let before = first;
  let start = first;
  const out = secs.map((s) => {
    if (s.distanceM !== undefined) {
      // Back to almost nothing: another leg of a multisport file, counted from zero.
      if (sport === 'brick' && s.distanceM < before - 100 && s.distanceM < before * 0.1) start = s.distanceM - last;
      last = Math.max(last, s.distanceM - start);
      before = s.distanceM;
    }
    return last;
  });
  return last > 0 ? out : null;
}

const ALTITUDE_WINDOW_S = 5;
const JUMP_M = 10;

/** Where the athlete goes on after a pause at another height (a lift, or the barometer drifting): nobody climbed that. */
function altitudeJumps(secs: readonly ActivitySecond[]): number[] {
  return secs.flatMap((s, i) => (i > 0 && s.elapsed - secs[i - 1].elapsed > 1 && Math.abs((s.altitudeM ?? 0) - (secs[i - 1].altitudeM ?? s.altitudeM ?? 0)) >= JUMP_M ? [i] : []));
}

/** Altitude with the holes filled and the flutter of the barometer smoothed, but for the jumps; null without altitude. */
function smoothAltitude(secs: readonly ActivitySecond[], jumps: readonly number[]): number[] | null {
  const first = secs.find((s) => s.altitudeM !== undefined)?.altitudeM;
  if (first === undefined) return null;
  let last = first;
  const filled = secs.map((s) => (last = s.altitudeM ?? last));
  const prefix = [0];
  for (const a of filled) prefix.push(prefix[prefix.length - 1] + a);
  let piece = 0;
  return filled.map((_, i) => {
    if (i >= (jumps[piece] ?? Infinity)) piece += 1;
    const from = Math.max(jumps[piece - 1] ?? 0, i - ALTITUDE_WINDOW_S);
    const to = Math.min(jumps[piece] ?? filled.length, i + ALTITUDE_WINDOW_S + 1);
    return (prefix[to] - prefix[from]) / (to - from);
  });
}

const CLIMB_NOISE_M = 2;

/** Climb and descent, in steps of CLIMB_NOISE_M so that noise does not add up. */
function climb(altitude: readonly number[]): { up: number; down: number } {
  let ref = altitude[0];
  let up = 0;
  let down = 0;
  for (const a of altitude) {
    if (Math.abs(a - ref) < CLIMB_NOISE_M) continue;
    if (a > ref) up += a - ref;
    else down += ref - a;
    ref = a;
  }
  return { up, down };
}

/** A session with less than this is not compared by its climb. */
export const MIN_ASCENT_M = 100;
const CLIMB_MIN_GAIN_M = 35;
const CLIMB_MIN_M = 500;
const CLIMB_MIN_SLOPE = 0.03;
/** Less than this is not climbing. */
const FALSE_FLAT = 0.02;
/** How far the profile, tilted by FALSE_FLAT, may fall inside a climb: a dip of 15 m or 750 m of flat. */
const CLIMB_FALL_M = 15;

/** The climbs as seconds [from, to]: on the profile tilted by FALSE_FLAT, from each valley to the top after it. */
function climbStretches(metres: readonly number[], altitude: readonly number[], jumps: readonly number[]): PointRange[] {
  const out: PointRange[] = [];
  const height = altitude.map((a, i) => a - FALSE_FLAT * metres[i]);
  const jumped = new Set(jumps);
  let low = 0;
  let top = 0;
  const close = () => {
    const run = metres[top] - metres[low];
    const gain = altitude[top] - altitude[low];
    if (gain >= CLIMB_MIN_GAIN_M && run >= CLIMB_MIN_M && gain / run >= CLIMB_MIN_SLOPE) out.push({ from: low, to: top });
  };
  for (let i = 1; i < height.length; i += 1) {
    if (height[i] > height[top] && !jumped.has(i)) top = i;
    else if (jumped.has(i) || height[i] <= height[low] || height[top] - height[i] > CLIMB_FALL_M) {
      close();
      low = i;
      top = i;
    }
  }
  close();
  return out;
}

const SLOPE_REACH_M = 20;
const MAX_SLOPE = 0.3;

/**
 * Effort of running on a slope against the flat. Uphill, the energy cost of Minetti et al. (J Appl Physiol
 * 93, 2002). Downhill that curve gives back far more than real runs do: there, a parabola through what
 * Strava published of its runners' heart rate, 12 % at most, near −9 %.
 */
export function slopeCost(slope: number): number {
  const i = Math.max(-MAX_SLOPE, Math.min(MAX_SLOPE, slope));
  if (i < 0) return 1 + 2.8 * i + 16 * i * i;
  return (((((155.4 * i - 30.4) * i - 43.3) * i + 46.3) * i + 19.5) * i + 3.6) / 3.6;
}

/** Metres on the flat that would have cost the same, accumulated; the slope is read over ± SLOPE_REACH_M. */
function flatMetres(metres: readonly number[], altitude: readonly number[]): number[] {
  const out = [0];
  let lo = 0;
  let hi = 0;
  for (let i = 0; i + 1 < metres.length; i += 1) {
    while (metres[i] - metres[lo] > SLOPE_REACH_M) lo += 1;
    while (hi < metres.length - 1 && metres[hi] - metres[i] < SLOPE_REACH_M) hi += 1;
    const run = metres[hi] - metres[lo];
    const slope = run > SLOPE_REACH_M / 2 ? (altitude[hi] - altitude[lo]) / run : 0;
    out.push(out[i] + (metres[i + 1] - metres[i]) * slopeCost(slope));
  }
  return out;
}

// ---------------------------------------------------------------------------
// Series, zones, stretches
// ---------------------------------------------------------------------------

/** Means of `stepS` seconds; undefined when the watch did not record it (or only zeros). */
function toSeries(values: readonly (number | undefined)[], stepS: number, digits: number): StreamSeries | undefined {
  const out: StreamSeries = [];
  for (let i = 0; i < values.length; i += stepS) {
    const mean = meanOf(values.slice(i, i + stepS));
    out.push(mean === null ? null : round(mean, digits));
  }
  return out.filter((v) => v !== null).length >= 2 && out.some((v) => v !== null && v !== 0) ? out : undefined;
}

export type ZoneKind = 'hr' | 'power' | 'speed';

/** Where Z2 … Z5 start for this sport, ascending, in ppm, W or m/s; null without the athlete's thresholds. */
export function zoneBounds(kind: ZoneKind, sport: Sport, thresholds?: Thresholds | null): number[] | null {
  // The pulse of the gym or a match is read with the running threshold; in the water it is not reliable (zones.ts).
  if (kind === 'hr' && sport === 'swim') return null;
  const zoneSport = kind === 'hr' && sport !== 'bike' && sport !== 'brick' ? 'run' : sport;
  const bounds = UPPER_ZONES.map((intensity) => {
    const z = zoneTargets(zoneSport, intensity, thresholds);
    if (kind === 'hr') return z.hr?.min;
    if (kind === 'power') return z.power?.min;
    // A pace range is in seconds per km or per 100 m: a zone starts at its slow end.
    return z.pace ? round((sport === 'swim' ? 100 : 1000) / z.pace.max, 3) : undefined;
  });
  return bounds.every(isNumber) ? (bounds as number[]) : null;
}

/** Seconds of the series in each zone; undefined without values or bounds. */
export function zoneTime(values: StreamSeries, stepS: number, bounds: number[] | null): ZoneTime | undefined {
  if (!bounds) return undefined;
  const seconds = [0, 0, 0, 0, 0];
  for (const v of values) {
    if (v === null) continue;
    let zone = 0;
    while (zone < bounds.length && v >= bounds[zone]) zone += 1;
    seconds[zone] += stepS;
  }
  return seconds.some((s) => s > 0) ? { seconds, bounds } : undefined;
}

interface Stretch {
  /** Seconds [from, to) of the session. */
  from: number;
  to: number;
  seconds: number;
  distanceM: number | null;
}

/** Second (with decimals) at which `target` metres were covered, from second `start` on. */
function secondAt(metres: readonly number[], target: number, start: number): number {
  let i = start;
  while (i < metres.length && metres[i] < target) i += 1;
  if (i === 0 || i >= metres.length) return Math.min(i, metres.length - 1);
  const step = metres[i] - metres[i - 1];
  return i - (step > 0 ? (metres[i] - target) / step : 0);
}

function splitStretches(metres: readonly number[], splitM: number): Stretch[] {
  const total = metres[metres.length - 1];
  const out: Stretch[] = [];
  let from = 0;
  for (let done = 0; total - done >= splitM * 0.05; done += splitM) {
    const distanceM = Math.min(splitM, total - done);
    const to = secondAt(metres, done + distanceM, Math.floor(from));
    out.push({ from: Math.floor(from), to: Math.max(Math.floor(from) + 1, Math.ceil(to)), seconds: Math.round(to - from), distanceM: Math.round(distanceM) });
    from = to;
  }
  // A single stretch is the session itself.
  return out.length > 1 ? out : [];
}

function lapStretches(secs: readonly ActivitySecond[], laps: readonly LapMark[], t0: number, metres: readonly number[] | null): Stretch[] {
  if (laps.length < 2) return [];
  let i = 0;
  return [...laps]
    .sort((a, b) => a.startT - b.startT)
    .flatMap((lap) => {
      while (i < secs.length && secs[i].elapsed < lap.startT - t0) i += 1;
      const from = i;
      while (i < secs.length && secs[i].elapsed < lap.endT - t0) i += 1;
      if (i === from) return [];
      const covered = metres ? metres[Math.min(i, metres.length - 1)] - metres[from] : null;
      const distanceM = lap.distanceM ?? covered;
      return [{ from, to: i, seconds: Math.round(lap.seconds ?? i - from), distanceM: distanceM === null ? null : Math.round(distanceM) }];
    });
}

// ---------------------------------------------------------------------------
// Bests
// ---------------------------------------------------------------------------

/** From seconds of the session to points of its series. */
type PointsOf = (seconds: PointRange) => PointRange;

/** In a pool the best efforts are whole lengths in a row, without a rest at the wall in between. */
function poolBests({ lengths = [] }: ActivityFile, poolLengthM: number, secs: readonly ActivitySecond[], t0: number, pointsOf: PointsOf): BestEffort[] {
  const swum = lengths.filter((l) => l.seconds > 0).sort((a, b) => a.startT - b.startT);
  const twice = miscounted(swum);
  const end = (l: PoolLength) => l.startT + l.seconds;
  /** First second of the series at that time. */
  const at = (t: number) => {
    const i = secs.findIndex((s) => s.elapsed >= t - t0);
    return i < 0 ? secs.length - 1 : i;
  };
  return (BEST_DISTANCES.swim ?? []).flatMap((distance) => {
    // Three lengths of 33.33 m are 100 m.
    const count = Math.ceil(distance / poolLengthM - 0.02);
    let best: { seconds: number; from: number; to: number } | null = null;
    let first = 0;
    for (let j = 0; j < swum.length; j += 1) {
      if (j > 0 && swum[j].startT - end(swum[j - 1]) >= REST_S) first = j;
      if (twice(swum[j])) first = j + 1;
      const i = Math.max(first, j - count + 1);
      if (j - i + 1 < count) continue;
      const seconds = ((end(swum[j]) - swum[i].startT) * distance) / (count * poolLengthM);
      if (distance / seconds <= (LIMIT_MPS.swim ?? Infinity) && (!best || seconds < best.seconds)) best = { seconds, from: swum[i].startT, to: end(swum[j]) };
    }
    return best ? [{ distanceM: distance, seconds: Math.round(best.seconds), ...pointsOf({ from: at(best.from), to: at(best.to) }) }] : [];
  });
}

/** Fastest time over each distance, by the clock (a stop inside counts). */
function bestEfforts(sport: Sport, metres: readonly number[], secs: readonly ActivitySecond[], pointsOf: PointsOf): BestEffort[] {
  const limit = LIMIT_MPS[sport] ?? Infinity;
  const total = metres[metres.length - 1];
  return (BEST_DISTANCES[sport] ?? []).flatMap((distance) => {
    if (total < distance) return [];
    let best = Infinity;
    let where: PointRange = { from: 0, to: 0 };
    let i = 0;
    /** Last second that does not count. */
    let bad = -1;
    let still = 0;
    for (let j = 1; j < metres.length; j += 1) {
      const resting = sport === 'swim' && (secs[j].speedMps ?? Infinity) < (MOVING_MPS.swim ?? 0);
      const passed = secs[j].elapsed - secs[j - 1].elapsed;
      still = resting ? still + passed : sport === 'swim' && passed > 1 ? passed : 0;
      if (secs[j].miscounted || still >= REST_S) bad = j;
      while (metres[j] - metres[i + 1] >= distance) i += 1;
      const over = metres[j] - metres[i] - distance;
      if (over < 0 || i < bad) continue;
      // The metres left over belong to the first second.
      const seconds = secs[j].elapsed - secs[i].elapsed - over / (metres[i + 1] - metres[i]);
      if (seconds < best && distance / seconds <= limit) {
        best = seconds;
        where = { from: i, to: j };
      }
    }
    return Number.isFinite(best) ? [{ distanceM: round(distance, 1), seconds: Math.round(best), ...pointsOf(where) }] : [];
  });
}

function powerCurve(power: readonly number[], pointsOf: PointsOf): PowerBest[] {
  const prefix = [0];
  for (const w of power) prefix.push(prefix[prefix.length - 1] + w);
  return CURVE_SECONDS.flatMap((seconds) => {
    let best = 0;
    let to = 0;
    for (let i = seconds; i < prefix.length; i += 1) {
      const sum = prefix[i] - prefix[i - seconds];
      if (sum <= best) continue;
      best = sum;
      to = i;
    }
    return best > 0 ? [{ seconds, watts: Math.round(best / seconds), ...pointsOf({ from: to - seconds, to }) }] : [];
  });
}

function powerBins(power: readonly number[]): number[] {
  const bins: number[] = [];
  for (const w of power) {
    const i = Math.min(MAX_POWER_BINS - 1, Math.floor(w / POWER_BIN_W));
    while (bins.length <= i) bins.push(0);
    bins[i] += 1;
  }
  return bins;
}

/** Highest mean of `n` consecutive seconds. */
function peak(values: readonly (number | undefined)[], n: number): number | null {
  const means: (number | null)[] = [];
  for (let i = 0; i + n <= values.length; i += 1) means.push(meanOf(values.slice(i, i + n)));
  return maxOf(means);
}

// ---------------------------------------------------------------------------
// The whole thing
// ---------------------------------------------------------------------------

/** Run watches count one foot; everyone reads steps. A file that already counts both is left alone. */
function cadenceFactor(sport: Sport, values: readonly (number | undefined)[]): number {
  if (sport !== 'run') return 1;
  const mean = meanOf(values.filter((v) => v !== undefined && v > 0));
  return mean !== null && mean < 120 ? 2 : 1;
}

function poolTotals({ lengths = [], poolLengthM }: ActivityFile): Partial<ActivityTotals> {
  if (!poolLengthM || lengths.length === 0) return {};
  const twice = miscounted(lengths);
  const counted = lengths.filter((l) => l.strokes !== undefined && l.strokes > 0 && !twice(l));
  const strokes = meanOf(counted.map((l) => l.strokes));
  const swolf = meanOf(counted.map((l) => (l.strokes ?? 0) + l.seconds));
  return {
    poolLengthM: round(poolLengthM, 1),
    ...(strokes !== null && swolf !== null ? { strokesPerLength: Math.round(strokes), swolf: Math.round(swolf) } : {}),
  };
}

/** The sets of the gym. A session nobody splits comes as a single one, as long as itself: that is not a set. */
function setsOf(sets: readonly SetMark[], secs: readonly ActivitySecond[], t0: number, pointsOf: PointsOf): StrengthSet[] | undefined {
  if (sets.length < 2) return undefined;
  const at = (t: number) => {
    const i = secs.findIndex((s) => s.elapsed >= t - t0);
    return i < 0 ? secs.length - 1 : i;
  };
  return [...sets]
    .sort((a, b) => a.startT - b.startT)
    .map(({ startT, seconds, ...set }) => ({ ...set, seconds: Math.round(seconds), ...pointsOf({ from: at(startT), to: at(startT + seconds) }) }));
}

function defined<T extends object>(values: T): T {
  return Object.fromEntries(Object.entries(values).filter(([, v]) => v !== undefined && v !== null)) as T;
}

export interface StreamsInput {
  sport: Sport;
  file: ActivityFile;
  thresholds?: Thresholds | null;
  /** Longest hole between two readings that is not a pause (Apple Salud writes the pulse far apart). */
  maxGapS?: number;
}

/** The series and tables of a session, or null when the file has next to nothing in it. */
export function buildActivityStreams({ sport, file, thresholds, maxGapS }: StreamsInput): { streams: ActivityStreams; heart: ActivityHeart | null } | null {
  const samples = withPoolDistance(file);
  const secs = resample(samples, maxGapS, sport);
  if (secs.length < MIN_SECONDS) return null;
  const t0 = samples.reduce((min, s) => Math.min(min, s.t), Infinity);
  const stepS = Math.max(MIN_STEP_S, Math.ceil(secs.length / MAX_POINTS));

  const metres = coveredMetres(secs, sport);
  const jumps = altitudeJumps(secs);
  const altitude = smoothAltitude(secs, jumps);
  const flat = sport === 'run' && metres && altitude ? flatMetres(metres, altitude) : null;
  const speed = secs.map((s) => s.speedMps);
  const watts = secs.map((s) => s.powerW);
  // A power meter reads through the whole session; a few stray values are not one.
  const hasPower = watts.filter((w) => w !== undefined && w > 0).length > secs.length * 0.1;
  const power = hasPower ? watts.map((w) => w ?? 0) : null;
  const rawCadence = secs.map((s) => s.cadence);
  const factor = cadenceFactor(sport, rawCadence);
  const cadence = rawCadence.map((c) => (c === undefined ? undefined : c * factor));
  const turning = cadence.filter((c) => c !== undefined && c > 0);
  const bpm = secs.map((s) => s.hr);

  const moving = MOVING_MPS[sport];
  const hasSpeed = speed.some((v) => v !== undefined && v > 0);
  const splitM = SPLIT_M[sport];
  const splits = metres && splitM ? splitStretches(metres, splitM) : [];
  const laps = lapStretches(secs, file.laps ?? [], t0, metres);
  const toSegment = ({ from, to, seconds, distanceM }: Stretch): ActivitySegment => {
    const at = Math.min(to, secs.length - 1);
    const pedalled = meanOf(cadence.slice(from, to).filter((c) => c !== undefined && c > 0));
    const meanPower = power ? meanOf(power.slice(from, to)) : null;
    return defined({
      seconds,
      distanceM,
      elevationM: altitude ? Math.round(altitude[at] - altitude[from]) : undefined,
      flatMps: flat && seconds > 0 ? round((flat[at] - flat[from]) / seconds, 2) : undefined,
      powerW: meanPower === null ? undefined : Math.round(meanPower),
      cadence: pedalled === null ? undefined : Math.round(pedalled),
    });
  };
  // A split is read by its pace, and standing still is not pace; a lap keeps the time the watch gave it.
  const toSplit = (split: Stretch): ActivitySegment => {
    const still = moving !== undefined && hasSpeed ? speed.slice(split.from, split.to).filter((v) => v !== undefined && v < moving).length : 0;
    const movingS = split.seconds - still;
    return still >= MIN_STOP_S && movingS > 0 ? { ...toSegment({ ...split, seconds: movingS }), seconds: split.seconds, movingS } : toSegment(split);
  };

  const movingS = moving !== undefined && hasSpeed ? speed.filter((v) => v !== undefined && v >= moving).length : undefined;
  const climbed = altitude ? climb(altitude) : null;
  const lastPoint = Math.ceil(secs.length / stepS) - 1;
  const pointsOf: PointsOf = ({ from, to }) => ({ from: Math.floor(from / stepS), to: Math.min(lastPoint, Math.ceil(to / stepS)) });
  const climbs: ActivityClimb[] =
    metres && altitude && moving !== undefined && sport !== 'swim'
      ? climbStretches(metres, altitude, jumps).map(({ from, to }) => ({
          ...pointsOf({ from, to }),
          distanceM: Math.round(metres[to] - metres[from]),
          gainM: Math.round(altitude[to] - altitude[from]),
          seconds: secs[to].elapsed - secs[from].elapsed,
        }))
      : [];
  const orNone = (value: number | null, digits = 0): number | undefined => (value === null ? undefined : round(value, digits));
  const totals: ActivityTotals = defined({
    elapsedS: secs[secs.length - 1].elapsed + 1,
    movingS,
    // Zwift writes the climb and leaves the descent at 0.
    ascentM: file.ascentM || (climbed ? Math.round(climbed.up) : undefined),
    descentM: file.descentM || (climbed ? Math.round(climbed.down) : undefined),
    minAltitudeM: altitude ? Math.round(altitude.reduce((a, b) => Math.min(a, b), Infinity)) : undefined,
    maxAltitudeM: orNone(altitude ? maxOf(altitude) : null),
    maxSpeedMps: hasSpeed ? orNone(peak(speed, 5), 2) : undefined,
    flatMps: flat ? round(flat[flat.length - 1] / (movingS || secs.length), 2) : undefined,
    avgCadence: orNone(meanOf(turning)),
    maxCadence: orNone(maxOf(turning)),
    avgPowerW: power ? orNone(meanOf(power)) : undefined,
    maxPowerW: power ? orNone(maxOf(power)) : undefined,
    workKj: power ? Math.round(power.reduce((sum, w) => sum + w, 0) / 1000) : undefined,
    avgTempC: orNone(meanOf(secs.map((s) => s.tempC))),
    ...poolTotals(file),
  });

  const speedZones = movingS ? zoneTime(speed.map((v) => (v !== undefined && v >= (moving ?? 0) ? v : null)), 1, zoneBounds('speed', sport, thresholds)) : undefined;
  const streams: ActivityStreams = defined({
    stepS,
    distanceM: metres ? metres.filter((_, i) => i % stepS === 0).map((m) => Math.round(m)) : undefined,
    speedMps: toSeries(speed, stepS, 2),
    powerW: power ? toSeries(power, stepS, 0) : undefined,
    cadence: toSeries(cadence, stepS, 0),
    altitudeM: altitude ? toSeries(altitude, stepS, 1) : undefined,
    tempC: toSeries(secs.map((s) => s.tempC), stepS, 0),
    totals,
    splits: splits.map(toSplit),
    laps: laps.map(toSegment),
    bests: !metres ? [] : sport === 'swim' && file.poolLengthM && file.lengths?.length ? poolBests(file, file.poolLengthM, secs, t0, pointsOf) : bestEfforts(sport, metres, secs, pointsOf),
    powerCurve: power ? powerCurve(power, pointsOf) : [],
    climbs: climbs.length > 0 ? climbs : undefined,
    sets: setsOf(file.sets ?? [], secs, t0, pointsOf),
    speedZones,
    powerZones: power ? zoneTime(power, 1, zoneBounds('power', sport, thresholds)) : undefined,
    powerBins: power ? powerBins(power) : undefined,
  });
  return { streams, heart: heartOf(sport, bpm, stepS, splits, laps, thresholds) };
}

function heartOf(
  sport: Sport,
  values: readonly (number | undefined)[],
  stepS: number,
  splits: readonly Stretch[],
  laps: readonly Stretch[],
  thresholds?: Thresholds | null,
): ActivityHeart | null {
  const bpm = toSeries(values, stepS, 0);
  const avg = meanOf(values);
  if (!bpm || avg === null) return null;
  const meanIn = ({ from, to }: Stretch): number | null => {
    const mean = meanOf(values.slice(from, to));
    return mean === null ? null : Math.round(mean);
  };
  return defined({
    bpm,
    avg: Math.round(avg),
    min: values.reduce<number>((min, v) => (v !== undefined && v < min ? v : min), Infinity),
    max: maxOf(values) ?? 0,
    zones: zoneTime(values.map((v) => v ?? null), 1, zoneBounds('hr', sport, thresholds)),
    splits: splits.map(meanIn),
    laps: laps.map(meanIn),
  });
}
