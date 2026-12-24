/**
 * What the charts of a session draw and how each value reads: one entry per series it has, heart rate
 * first, all of them over the same axis (distance or time) and read at the same place. Pure.
 */
import { slopeCost, zoneBounds, zoneTime } from '@/domain/activityStreams';
import { formatDistance, formatDuration } from '@/domain/dates';
import type { TermId } from '@/domain/glossary';
import type { ActivityDetail, ActivityStreams, CompletedData, Sport, StreamSeries, Thresholds, ZoneTime } from '@/domain/types';
import { formatPace } from '@/domain/zones';
import type { XY } from '@/features/progress/chartScale';
import { formatDecimal, formatInt, formatSigned } from '@/features/progress/format';

export type SeriesKey = 'heart' | 'speed' | 'power' | 'cadence' | 'altitude' | 'temp';
export type Axis = 'distance' | 'time';

export interface Reading {
  value: string;
  unit: string;
}

export interface Figure extends Reading {
  label: string;
  /** Technical word: adds its «i». */
  info?: TermId;
}

/** A mark of an axis: `at` in the unit of the values (vertical) or 0…1 (horizontal). */
export interface Tick {
  at: number;
  label: string;
}

export interface SeriesModel {
  key: SeriesKey;
  title: string;
  /** Technical word of the title: adds its «i». */
  info?: TermId;
  values: StreamSeries;
  /** A thin grey line to compare with, and its name. */
  second?: { label: string; values: StreamSeries };
  /** Dashed line; its figure is the first one. */
  mean: number | null;
  domain: readonly [number, number];
  ticks: readonly Tick[];
  /** From zero, or a profile: the area under the line is tinted. */
  filled: boolean;
  figures: readonly Figure[];
  read: (value: number) => Reading;
}

/** What is being read: one point (`from` = `to`) or a stretch, as indexes of the series. */
export interface Focus {
  from: number;
  to: number;
  /** Name and figures of a split or a lap; worked out from the series otherwise. */
  label?: string;
}

// ---------------------------------------------------------------------------
// How a value reads
// ---------------------------------------------------------------------------

/** 3751 → "1:02:31", 245 → "4:05". */
export function formatClock(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const hours = Math.floor(total / 3600);
  return hours > 0 ? `${hours}:${formatPace(total % 3600).padStart(5, '0')}` : formatPace(total);
}

/** Slower than half an hour per kilometre (or per 100 m) is standing still. */
const STILL_S = 1800;

/** Metres of the unit in which the sport says its pace; null when it speaks in km/h. */
export const paceUnitM = (sport: Sport): number | null => (sport === 'run' ? 1000 : sport === 'swim' ? 100 : null);

export function readSpeed(mps: number, sport: Sport): Reading {
  const per = paceUnitM(sport);
  if (per === null) return { value: fixed(mps * 3.6), unit: 'km/h' };
  const seconds = per / Math.max(mps, 1e-6);
  return { value: seconds > STILL_S ? '–' : formatPace(seconds), unit: sport === 'run' ? '/km' : '/100 m' };
}

/** Always the same decimals: a figure under the finger must not change width, nor a column be ragged. */
export const fixed = (v: number, digits = 1): string => v.toFixed(digits).replace('.', ',');

export const cadenceUnit = (sport: Sport): string => (sport === 'run' ? 'pasos/min' : sport === 'swim' ? 'brazadas/min' : 'rpm');

/** 12400 → "12,4 km"; a swim, or less than a kilometre, in metres. */
export function readDistance(m: number, sport: Sport): string {
  if (sport === 'swim' || m < 1000) return formatDistance(m, 'swim');
  return `${formatDecimal(m / 1000, m < 100_000 ? 1 : 0)} km`;
}

const SPOKEN_UNITS: Record<string, string> = {
  ppm: 'pulsaciones por minuto',
  '/km': 'por kilómetro',
  '/100 m': 'cada 100 metros',
  'km/h': 'kilómetros por hora',
  W: 'vatios',
  rpm: 'pedaladas por minuto',
  'pasos/min': 'pasos por minuto',
  'brazadas/min': 'brazadas por minuto',
  m: 'metros',
  '°C': 'grados',
  kJ: 'kilojulios',
};

export const spoken = ({ value, unit }: Reading): string => [value, SPOKEN_UNITS[unit] ?? unit].filter(Boolean).join(' ');

/** Mean speed without the stops when the file says how long they were; the one of the summary otherwise. */
export function averageSpeed({ durationMin, distanceM }: CompletedData, streams?: ActivityStreams): number | null {
  const seconds = streams?.totals.movingS ?? (durationMin ?? 0) * 60;
  const metres = distanceM ?? streams?.distanceM?.[streams.distanceM.length - 1] ?? 0;
  return metres > 0 && seconds > 0 ? metres / seconds : null;
}

// ---------------------------------------------------------------------------
// Scales
// ---------------------------------------------------------------------------

const isNumber = (v: number | null | undefined): v is number => typeof v === 'number';

const STEPS = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000] as const;
const PACE_STEPS_S = [5, 10, 15, 30, 60, 120, 300, 600] as const;
const DISTANCE_STEPS_M = [100, 200, 500, 1000, 2000, 5000, 10_000, 20_000, 50_000] as const;
const TIME_STEPS_S = [60, 300, 600, 900, 1800, 3600, 7200] as const;

/** Round marks inside [lo, hi], `max` at most, as close together as that allows. */
export function marks(lo: number, hi: number, steps: readonly number[], max: number): number[] {
  const step = steps.find((s) => Math.floor(hi / s) - Math.ceil(lo / s) < max) ?? steps[steps.length - 1];
  const first = Math.ceil(lo / step);
  return Array.from({ length: Math.max(0, Math.floor(hi / step) - first + 1) }, (_, i) => (first + i) * step);
}

/** Centred moving average over ± `reach` points, holes left as they are. */
export function smooth(values: StreamSeries, reach: number): StreamSeries {
  if (reach < 1) return values;
  return values.map((v, i) => {
    if (v === null) return null;
    const near = values.slice(Math.max(0, i - reach), i + reach + 1).filter(isNumber);
    return near.reduce((sum, x) => sum + x, 0) / near.length;
  });
}

/** Mean of the values between two points, both included; null without any. */
export function meanIn(values: StreamSeries, { from, to }: Pick<Focus, 'from' | 'to'>): number | null {
  const inside = values.slice(from, to + 1).filter(isNumber);
  return inside.length > 0 ? inside.reduce((sum, v) => sum + v, 0) / inside.length : null;
}

interface Bounds {
  min: number;
  max: number;
  /** 5th percentile: a stop or a lost reading must not flatten the rest of the line. */
  low: number;
}

function boundsOf(values: StreamSeries): Bounds {
  const sorted = values.filter(isNumber).sort((a, b) => a - b);
  return { min: sorted[0], max: sorted[sorted.length - 1], low: sorted[Math.floor(sorted.length * 0.05)] };
}

const plainTicks = (lo: number, hi: number): Tick[] => marks(lo, hi, STEPS, 3).map((v) => ({ at: v, label: formatInt(v) }));
/** From zero, whose own mark is the base line. */
const ticksFromZero = (hi: number): number[] => marks(0, hi, STEPS, 4).slice(1);

// ---------------------------------------------------------------------------
// The series
// ---------------------------------------------------------------------------

/** From this climb on, a run is hilly enough to read its pace on the flat, m per km. */
const HILLY_M_PER_KM = 8;
/** Under this change the temperature is one figure, not a chart. */
const MIN_TEMP_RANGE = 3;
const MIN_ALTITUDE_SPAN_M = 30;

/** The speed the same effort gives on the flat, point by point; only for hilly runs with altitude. */
export function flatSpeed(streams: ActivityStreams, sport: Sport, speed: StreamSeries): StreamSeries | undefined {
  const { distanceM: metres, altitudeM: altitude, totals } = streams;
  const km = metres ? metres[metres.length - 1] / 1000 : 0;
  if (sport !== 'run' || !metres || !altitude || km <= 0 || (totals.ascentM ?? 0) / km < HILLY_M_PER_KM) return undefined;
  return speed.map((v, i) => {
    const [a, b] = [Math.max(0, i - 1), Math.min(speed.length - 1, i + 1)];
    const [low, high] = [altitude[a], altitude[b]];
    const run = metres[b] - metres[a];
    return v === null || !isNumber(low) || !isNumber(high) || run < 10 ? v : v * slopeCost((high - low) / run);
  });
}

function speedModel(streams: ActivityStreams, sport: Sport, average: number | null): SeriesModel | null {
  if (!streams.speedMps) return null;
  const reach = Math.round(10 / streams.stepS);
  const values = smooth(streams.speedMps, reach);
  const { max, low } = boundsOf(values);
  const per = paceUnitM(sport);
  const { maxSpeedMps, flatMps } = streams.totals;
  const flat = flatSpeed(streams, sport, streams.speedMps);
  const usual = average ?? max;
  // A pace has no bottom (standing still is infinite): the scale ends at twice the mean pace, and the rests lie on it.
  const lo = per === null ? 0 : Math.max(Math.min(low, usual), usual / 2) * 0.92;
  const hi = Math.max(max, usual) * 1.04;
  const read = (v: number) => readSpeed(v, sport);
  const figures: Figure[] = [
    ...(average ? [{ label: per === null ? 'media' : 'medio', ...read(average) }] : []),
    ...(maxSpeedMps ? [{ label: per === null ? 'máxima' : 'más rápido', ...read(maxSpeedMps) }] : []),
    ...(flat && flatMps ? [{ label: 'en llano', ...read(flatMps), info: 'flatPace' as const }] : []),
  ];
  return {
    key: 'speed',
    title: per === null ? 'Velocidad' : 'Ritmo',
    values,
    second: flat && { label: 'en llano', values: smooth(flat, reach) },
    mean: average,
    domain: [lo, hi],
    ticks:
      per === null
        ? ticksFromZero(hi * 3.6).map((kmh) => ({ at: kmh / 3.6, label: String(kmh) }))
        : marks(per / hi, per / lo, PACE_STEPS_S, 3).map((s) => ({ at: per / s, label: formatPace(s) })),
    filled: per === null,
    figures,
    read,
  };
}

/** Every series of the session, in the order an athlete reads them. */
export function seriesModels(detail: ActivityDetail, sport: Sport, completed: CompletedData): SeriesModel[] {
  const { streams, heart } = detail;
  const { totals } = streams;
  const out: (SeriesModel | null)[] = [];
  const unit = (u: string) => (v: number): Reading => ({ value: formatInt(v), unit: u });
  const figure = (label: string, value: number | null | undefined, u: string, info?: TermId): Figure[] =>
    isNumber(value) ? [{ label, value: formatInt(value), unit: u, info }] : [];

  if (heart) {
    out.push({
      key: 'heart',
      title: 'Pulso',
      values: heart.bpm,
      mean: heart.avg,
      domain: [heart.min - 6, heart.max + 6],
      ticks: plainTicks(heart.min - 4, heart.max + 4),
      filled: false,
      figures: [...figure('media', heart.avg, 'ppm', 'avgHr'), ...figure('mínima', heart.min, 'ppm'), ...figure('máxima', heart.max, 'ppm')],
      read: unit('ppm'),
    });
  }
  out.push(speedModel(streams, sport, averageSpeed(completed, streams)));
  if (streams.powerW) {
    const values = smooth(streams.powerW, Math.round(10 / streams.stepS));
    const hi = boundsOf(values).max * 1.06;
    out.push({
      key: 'power',
      title: 'Potencia',
      values,
      mean: totals.avgPowerW ?? null,
      domain: [0, hi],
      ticks: ticksFromZero(hi).map((w) => ({ at: w, label: String(w) })),
      filled: true,
      figures: [
        ...figure('media', totals.avgPowerW, 'W'),
        ...figure('ponderada', completed.normalizedPowerW, 'W', 'normalizedPower'),
        ...figure('intensidad', completed.intensityFactor === undefined ? undefined : completed.intensityFactor * 100, '%', 'relativeIntensity'),
        ...figure('máxima', totals.maxPowerW, 'W'),
        ...figure('trabajo', totals.workKj, 'kJ', sport === 'bike' ? 'work' : undefined),
      ],
      read: unit('W'),
    });
  }
  if (streams.cadence) {
    const values = smooth(streams.cadence, Math.round(20 / streams.stepS));
    const { low, max } = boundsOf(values);
    const usual = totals.avgCadence ?? low;
    // 15 % to each side at least: an even cadence is an even line across the middle.
    const [lo, hi] = [Math.max(0, Math.min(low, usual * 0.85)), Math.max(max, usual * 1.15)];
    out.push({
      key: 'cadence',
      title: 'Cadencia',
      info: 'cadence',
      values,
      mean: totals.avgCadence ?? null,
      domain: [lo, hi],
      ticks: plainTicks(lo, hi),
      filled: false,
      figures: [
        ...figure('media', totals.avgCadence, cadenceUnit(sport)),
        ...figure('máxima', totals.maxCadence, ''),
        ...figure('por largo', totals.strokesPerLength, ''),
        ...figure('SWOLF', totals.swolf, '', 'swolf'),
      ],
      read: unit(cadenceUnit(sport)),
    });
  }
  if (streams.altitudeM) {
    const { min, max } = boundsOf(streams.altitudeM);
    const pad = Math.max((max - min) * 0.1, (MIN_ALTITUDE_SPAN_M - (max - min)) / 2);
    out.push({
      key: 'altitude',
      title: 'Altitud',
      values: streams.altitudeM,
      mean: null,
      domain: [min - pad, max + pad],
      ticks: plainTicks(min - pad, max + pad),
      filled: true,
      figures: [
        ...figure('subida', totals.ascentM, 'm'),
        ...figure('bajada', totals.descentM, 'm'),
        ...figure('mínima', totals.minAltitudeM, 'm'),
        ...figure('máxima', totals.maxAltitudeM, 'm'),
      ],
      read: unit('m'),
    });
  }
  if (streams.tempC) {
    const { min, max } = boundsOf(streams.tempC);
    if (max - min >= MIN_TEMP_RANGE) {
      out.push({
        key: 'temp',
        title: 'Temperatura',
        values: streams.tempC,
        mean: null,
        domain: [min - 2, max + 2],
        ticks: plainTicks(min - 2, max + 2),
        filled: false,
        figures: [...figure('media', totals.avgTempC, '°C'), ...figure('mínima', min, '°C'), ...figure('máxima', max, '°C')],
        read: unit('°C'),
      });
    }
  }
  return out.filter((m): m is SeriesModel => m !== null && m.values.length >= 2);
}

/** «Pulso: media 152 pulsaciones por minuto, mínima 118…»: the whole chart in one sentence. */
export const seriesSentence = ({ title, figures }: SeriesModel): string =>
  `${title}: ${figures.map((f) => `${f.label} ${spoken(f)}`).join(', ')}.`;

/** Time in zones of a series; when the watch file brought none, the athlete's own come from their thresholds of today. */
export function zonesOf(key: SeriesKey, { streams, heart }: ActivityDetail, sport: Sport, thresholds?: Thresholds | null): ZoneTime | undefined {
  const own = (values: StreamSeries | undefined, kind: 'hr' | 'power' | 'speed') =>
    thresholds && values ? zoneTime(values, streams.stepS, zoneBounds(kind, sport, thresholds)) : undefined;
  if (key === 'heart') return heart?.zones ?? own(heart?.bpm, 'hr');
  if (key === 'power') return streams.powerZones ?? own(streams.powerW, 'power');
  if (key === 'speed') return streams.speedZones ?? own(streams.speedMps, 'speed');
  return undefined;
}

// ---------------------------------------------------------------------------
// The shared axis
// ---------------------------------------------------------------------------

export const hasDistance = ({ distanceM }: ActivityStreams): boolean => (distanceM?.[distanceM.length - 1] ?? 0) > 0;

/** Every series of a session has the same number of points. */
export const pointCount = ({ streams: s, heart }: ActivityDetail): number =>
  (heart?.bpm ?? s.distanceM ?? s.speedMps ?? s.powerW ?? s.cadence ?? s.altitudeM ?? s.tempC ?? []).length;

/** Where each point falls along the axis, 0…1. */
export function positions(streams: ActivityStreams, count: number, axis: Axis): number[] {
  const metres = streams.distanceM;
  const total = metres?.[count - 1] ?? 0;
  if (axis === 'distance' && metres && total > 0) return metres.slice(0, count).map((m) => m / total);
  return Array.from({ length: count }, (_, i) => i / Math.max(1, count - 1));
}

/** The point closest to `x` (0…1) among ascending positions. */
export function nearest(at: readonly number[], x: number): number {
  let lo = 0;
  let hi = at.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (at[mid] < x) lo = mid + 1;
    else hi = mid;
  }
  return lo > 0 && x - at[lo - 1] <= at[lo] - x ? lo - 1 : lo;
}

export function axisTicks(streams: ActivityStreams, count: number, axis: Axis, sport: Sport): Tick[] {
  const metres = streams.distanceM?.[count - 1] ?? 0;
  const byDistance = axis === 'distance' && metres > 0;
  const total = byDistance ? metres : (count - 1) * streams.stepS;
  const label = (v: number) => (byDistance ? readDistance(v, metres < 2000 ? 'swim' : sport) : formatDuration(v / 60));
  return marks(0, total, byDistance ? DISTANCE_STEPS_M : TIME_STEPS_S, 5)
    .filter((v) => v > 0)
    .map((v) => ({ at: v / total, label: label(v) }));
}

/** The points of each stretch without holes, ready to draw. */
export function strokes(values: StreamSeries, x: (index: number) => number, y: (value: number) => number): XY[][] {
  const out: XY[][] = [];
  let open = false;
  values.forEach((v, i) => {
    if (v === null) {
      open = false;
      return;
    }
    if (!open) out.push([]);
    open = true;
    out[out.length - 1].push({ x: x(i), y: y(v) });
  });
  return out;
}

// ---------------------------------------------------------------------------
// Reading a point or a stretch
// ---------------------------------------------------------------------------

/** «km 12,4 · 1:02:11» for a point; «3,2 km · 14:05 · +84 m · 2,6 %» for a stretch. */
export function focusPlace(streams: ActivityStreams, sport: Sport, { from, to, label }: Focus): string {
  if (label) return label;
  const { distanceM: metres, altitudeM: altitude, stepS } = streams;
  if (from === to) {
    const at = metres?.[from];
    const place = at === undefined || !hasDistance(streams) ? null : sport === 'swim' ? readDistance(at, sport) : `km ${fixed(at / 1000)}`;
    return [place, formatClock(from * stepS)].filter(Boolean).join(' · ');
  }
  const covered = metres ? metres[to] - metres[from] : 0;
  const [start, end] = [altitude?.[from], altitude?.[to]];
  const rise = isNumber(start) && isNumber(end) ? end - start : null;
  return [
    covered > 0 ? readDistance(covered, sport) : null,
    formatClock((to - from) * stepS),
    rise === null ? null : `${formatSigned(rise)} m`,
    rise === null || covered < 100 ? null : `${rise < 0 ? '−' : ''}${formatDecimal(Math.abs((rise / covered) * 100))} %`,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Splits are cut by distance and laps by time: the points of the series each one covers. */
export function stretchOf(detail: ActivityDetail, kind: 'splits' | 'laps', index: number): Focus {
  const { streams } = detail;
  const list = streams[kind];
  const amount = kind === 'splits' ? (i: number) => list[i].distanceM ?? 0 : (i: number) => list[i].seconds;
  const before = list.slice(0, index).reduce((sum, _, i) => sum + amount(i), 0);
  const last = Math.max(0, pointCount(detail) - 1);
  const point = (v: number) => (kind === 'splits' ? nearest(streams.distanceM ?? [0], v) : Math.min(last, Math.round(v / streams.stepS)));
  const from = point(before);
  return { from, to: Math.max(from, point(before + amount(index))) };
}
