/**
 * A completed session along its time (`get_workout_streams`, `get_feed_activity`): untrusted jsonb →
 * `ActivityDetail`. Pure; a malformed part is dropped, and without a usable step there is nothing to draw.
 */
import type {
  ActivityDetail,
  ActivityHeart,
  ActivitySegment,
  ActivityStreams,
  ActivityTotals,
  BestEffort,
  PowerBest,
  SameRouteSession,
  StreamSeries,
  ZoneTime,
} from '@/domain/types';

import { asArray, asNumber, asString, compact, isRecord } from './narrow';

/** The builder writes 360 points at most, and nobody has this many splits: a longer list is not ours. */
const MAX_ITEMS = 1000;

const TOTAL_KEYS = [
  'elapsedS',
  'movingS',
  'ascentM',
  'descentM',
  'minAltitudeM',
  'maxAltitudeM',
  'maxSpeedMps',
  'flatMps',
  'avgCadence',
  'maxCadence',
  'avgPowerW',
  'maxPowerW',
  'workKj',
  'avgTempC',
  'poolLengthM',
  'strokesPerLength',
  'swolf',
] as const satisfies readonly (keyof ActivityTotals)[];

function items(value: unknown): unknown[] {
  const list = asArray(value);
  return list.length <= MAX_ITEMS ? list : [];
}

function numbersOf<K extends string>(value: unknown, keys: readonly K[]): Partial<Record<K, number>> {
  if (!isRecord(value)) return {};
  const found = keys.flatMap((key) => {
    const n = asNumber(value[key]);
    return n === null ? [] : [[key, n] as const];
  });
  return Object.fromEntries(found) as Partial<Record<K, number>>;
}

function seriesOf(value: unknown): StreamSeries | undefined {
  const list = items(value).map((v) => asNumber(v));
  return list.some((v) => v !== null) ? list : undefined;
}

/** A list of exactly `length` numbers, or undefined. */
function listOf(value: unknown, length: number): number[] | undefined {
  const list = items(value).flatMap((v) => asNumber(v) ?? []);
  return list.length === length ? list : undefined;
}

function zonesOf(value: unknown): ZoneTime | undefined {
  if (!isRecord(value)) return undefined;
  const seconds = listOf(value.seconds, 5);
  const bounds = listOf(value.bounds, 4);
  return seconds ? { seconds, ...(bounds ? { bounds } : {}) } : undefined;
}

/** Never drops one: the heart rate of each split and lap comes in the same order. */
function segmentsOf(value: unknown): ActivitySegment[] {
  return items(value).map((item) => ({
    seconds: 0,
    distanceM: null,
    ...numbersOf(item, ['seconds', 'movingS', 'distanceM', 'elevationM', 'flatMps', 'powerW', 'cadence']),
  }));
}

function bestsOf(value: unknown): BestEffort[] {
  return items(value).flatMap((item) => {
    const { distanceM, seconds, ...place } = numbersOf(item, ['distanceM', 'seconds', 'rank', 'of']);
    return distanceM && seconds ? [{ distanceM, seconds, ...place }] : [];
  });
}

function powerCurveOf(value: unknown): PowerBest[] {
  return items(value).flatMap((item) => {
    const { seconds, watts, ...rest } = numbersOf(item, ['seconds', 'watts', 'rank', 'of', 'recentW']);
    return seconds && watts ? [{ seconds, watts, ...rest }] : [];
  });
}

function streamsOf(value: unknown): ActivityStreams | null {
  if (!isRecord(value)) return null;
  const stepS = asNumber(value.stepS);
  const { elapsedS, ...totals } = numbersOf(value.totals, TOTAL_KEYS);
  if (!stepS || stepS < 0 || elapsedS === undefined) return null;
  const distance = seriesOf(value.distanceM);
  const { rank, of } = numbersOf(value.longest, ['rank', 'of']);
  const bins = seriesOf(value.powerBins);
  const optional = compact({
    distanceM: distance?.every((d) => d !== null) ? (distance as number[]) : undefined,
    speedMps: seriesOf(value.speedMps),
    powerW: seriesOf(value.powerW),
    cadence: seriesOf(value.cadence),
    altitudeM: seriesOf(value.altitudeM),
    tempC: seriesOf(value.tempC),
    longest: rank && of ? { rank, of } : undefined,
    speedZones: zonesOf(value.speedZones),
    powerZones: zonesOf(value.powerZones),
    powerBins: bins?.map((s) => s ?? 0),
  });
  return {
    stepS,
    ...optional,
    totals: { elapsedS, ...totals },
    splits: segmentsOf(value.splits),
    laps: segmentsOf(value.laps),
    bests: bestsOf(value.bests),
    powerCurve: powerCurveOf(value.powerCurve),
  };
}

function heartOf(value: unknown): ActivityHeart | null {
  if (!isRecord(value)) return null;
  const bpm = seriesOf(value.bpm);
  const { avg, min, max } = numbersOf(value, ['avg', 'min', 'max']);
  if (!bpm || !avg || !min || !max) return null;
  const zones = zonesOf(value.zones);
  return {
    bpm,
    avg,
    min,
    max,
    ...(zones ? { zones } : {}),
    splits: items(value.splits).map((v) => asNumber(v)),
    laps: items(value.laps).map((v) => asNumber(v)),
  };
}

function sameRouteOf(value: unknown): SameRouteSession[] {
  return items(value).flatMap((item) => {
    if (!isRecord(item)) return [];
    const workoutId = asString(item.workoutId);
    const date = asString(item.date);
    const { seconds, distanceM } = numbersOf(item, ['seconds', 'distanceM']);
    return workoutId && date && seconds && distanceM ? [{ workoutId, date: date.slice(0, 10), seconds, distanceM }] : [];
  });
}

/** `{streams, heart?, sameRoute?}`, alone or inside a `get_feed_activity` answer. */
export function parseActivityDetail(value: unknown): ActivityDetail | null {
  if (!isRecord(value)) return null;
  const streams = streamsOf(value.streams);
  return streams ? { streams, heart: heartOf(value.heart), sameRoute: sameRouteOf(value.sameRoute) } : null;
}
