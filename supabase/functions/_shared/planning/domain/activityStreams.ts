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
  ActivityHeart,
  ActivitySegment,
  ActivityStreams,
  ActivityTotals,
  BestEffort,
  Intensity,
  PowerBest,
  Sport,
  StreamSeries,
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

/** What a file (FIT, Apple Salud) says about one session. */
export interface ActivityFile {
  samples: readonly ActivitySample[];
  laps?: readonly LapMark[];
  /** Swum lengths of a pool session, without the rests at the wall. */
  lengths?: readonly PoolLength[];
  poolLengthM?: number;
  ascentM?: number;
  descentM?: number;
}

export const MAX_POINTS = 360;
const MIN_STEP_S = 5;
const MIN_SECONDS = 60;
/** Watches write every 1-5 s; a longer hole is a pause. */
export const MAX_GAP_S = 5;

const SPLIT_M: Partial<Record<Sport, number>> = { run: 1000, bike: 5000, swim: 100, other: 1000 };
/** Slower than this is standing still. */
const MOVING_MPS: Partial<Record<Sport, number>> = { run: 0.8, bike: 1, swim: 0.2 };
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
const CURVE_SECONDS = [5, 15, 30, 60, 120, 300, 600, 1200, 1800, 3600, 5400, 7200] as const;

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

/** One value per second: a sample is held until the next one (≤ `maxGapS`); a longer gap is a pause and counts once. */
export function resample(samples: readonly ActivitySample[], maxGapS: number = MAX_GAP_S): ActivitySecond[] {
  const sorted = [...samples].sort((a, b) => a.t - b.t);
  const out: ActivitySecond[] = [];
  for (let i = 0; i < sorted.length; i += 1) {
    const { t, lat: _lat, lng: _lng, ...values } = sorted[i];
    const next = sorted[i + 1];
    const dt = next ? next.t - t : 1;
    const close = dt >= 1 && dt <= maxGapS;
    const metres = close && next?.distanceM !== undefined && values.distanceM !== undefined ? Math.max(0, next.distanceM - values.distanceM) : null;
    if (values.speedMps === undefined && metres !== null) values.speedMps = metres / dt;
    const copies = close ? dt : dt < 1 ? 0 : 1;
    for (let k = 0; k < copies; k += 1) {
      const second: ActivitySecond = { ...values, elapsed: t - sorted[0].t + k };
      if (metres !== null) second.distanceM = (values.distanceM ?? 0) + (metres * k) / dt;
      out.push(second);
    }
  }
  return out;
}

/** In a pool there is no GPS: the distance advances evenly along each length swum and stops at the wall. */
function withPoolDistance({ samples, lengths = [], poolLengthM }: ActivityFile): readonly ActivitySample[] {
  if (!poolLengthM || lengths.length === 0 || samples.length === 0) return samples;
  const swum = lengths.filter((l) => l.seconds > 0).sort((a, b) => a.startT - b.startT);
  let i = 0;
  const at = (t: number): Pick<ActivitySample, 'distanceM' | 'speedMps'> => {
    while (i < swum.length && t >= swum[i].startT + swum[i].seconds) i += 1;
    const l = swum[i];
    const inside = l !== undefined && t >= l.startT;
    return { distanceM: (i + (inside ? (t - l.startT) / l.seconds : 0)) * poolLengthM, speedMps: inside ? poolLengthM / l.seconds : 0 };
  };
  const sorted = [...samples].sort((a, b) => a.t - b.t);
  const last = swum[swum.length - 1];
  const end = Math.ceil(last.startT + last.seconds);
  // The file may stop with the last touch: close the last length.
  const closed = end > sorted[sorted.length - 1].t ? [...sorted, { ...sorted[sorted.length - 1], t: end }] : sorted;
  return closed.map((s) => ({ ...s, ...at(s.t) }));
}

// ---------------------------------------------------------------------------
// Whole-session arrays (one entry per second)
// ---------------------------------------------------------------------------

/** Metres covered at each second, never going back; null without a distance. */
function coveredMetres(secs: readonly ActivitySecond[]): number[] | null {
  const first = secs.find((s) => s.distanceM !== undefined)?.distanceM;
  if (first === undefined) return null;
  let last = 0;
  const out = secs.map((s) => {
    if (s.distanceM !== undefined) last = Math.max(last, s.distanceM - first);
    return last;
  });
  return last > 0 ? out : null;
}

const ALTITUDE_WINDOW_S = 5;

/** Altitude with the holes filled and the flutter of the barometer smoothed; null without altitude. */
function smoothAltitude(secs: readonly ActivitySecond[]): number[] | null {
  const first = secs.find((s) => s.altitudeM !== undefined)?.altitudeM;
  if (first === undefined) return null;
  let last = first;
  const filled = secs.map((s) => (last = s.altitudeM ?? last));
  const prefix = [0];
  for (const a of filled) prefix.push(prefix[prefix.length - 1] + a);
  return filled.map((_, i) => {
    const from = Math.max(0, i - ALTITUDE_WINDOW_S);
    const to = Math.min(filled.length, i + ALTITUDE_WINDOW_S + 1);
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

/** Fastest time over each distance, by the clock (a stop inside counts). */
function bestEfforts(sport: Sport, metres: readonly number[], secs: readonly ActivitySecond[]): BestEffort[] {
  const limit = LIMIT_MPS[sport] ?? Infinity;
  const total = metres[metres.length - 1];
  return (BEST_DISTANCES[sport] ?? []).flatMap((distance) => {
    if (total < distance) return [];
    let best = Infinity;
    let i = 0;
    for (let j = 1; j < metres.length; j += 1) {
      while (metres[j] - metres[i + 1] >= distance) i += 1;
      const over = metres[j] - metres[i] - distance;
      if (over < 0) continue;
      // The metres left over belong to the first second.
      const seconds = secs[j].elapsed - secs[i].elapsed - over / (metres[i + 1] - metres[i]);
      if (seconds < best && distance / seconds <= limit) best = seconds;
    }
    return Number.isFinite(best) ? [{ distanceM: round(distance, 1), seconds: Math.round(best) }] : [];
  });
}

function powerCurve(power: readonly number[]): PowerBest[] {
  const prefix = [0];
  for (const w of power) prefix.push(prefix[prefix.length - 1] + w);
  return CURVE_SECONDS.flatMap((seconds) => {
    let best = 0;
    for (let i = seconds; i < prefix.length; i += 1) best = Math.max(best, prefix[i] - prefix[i - seconds]);
    return best > 0 ? [{ seconds, watts: Math.round(best / seconds) }] : [];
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
  const counted = lengths.filter((l) => l.strokes !== undefined && l.strokes > 0);
  const strokes = meanOf(counted.map((l) => l.strokes));
  const swolf = meanOf(counted.map((l) => (l.strokes ?? 0) + l.seconds));
  return {
    poolLengthM: round(poolLengthM, 1),
    ...(strokes !== null && swolf !== null ? { strokesPerLength: Math.round(strokes), swolf: Math.round(swolf) } : {}),
  };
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
  const secs = resample(samples, maxGapS);
  if (secs.length < MIN_SECONDS) return null;
  const t0 = samples.reduce((min, s) => Math.min(min, s.t), Infinity);
  const stepS = Math.max(MIN_STEP_S, Math.ceil(secs.length / MAX_POINTS));

  const metres = coveredMetres(secs);
  const altitude = smoothAltitude(secs);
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
    bests: metres ? bestEfforts(sport, metres, secs) : [],
    powerCurve: power ? powerCurve(power) : [],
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
