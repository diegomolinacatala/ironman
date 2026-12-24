/** The tables of a session: splits, laps, best efforts, best power and the other times over its route. Pure. */
import { formatDistance } from '@/domain/dates';
import { formatDayMonth, formatDecimal, formatSigned } from '@/features/progress/format';
import type { ActivityDetail, ActivitySegment, ActivityStreams, SameRouteSession, Sport, UUID } from '@/domain/types';

import { fixed, formatClock, readDistance, readSpeed, stretchOf, type Focus } from './streamModel';

export interface Column {
  title: string;
  /** Share of the width. */
  flex: number;
}

export interface TableRow {
  key: string;
  /** One per column; '' without data. */
  cells: readonly string[];
  /** 0…1: length of the bar in the second column. */
  bar?: number;
  /** The best one, or the session on screen. */
  strong?: boolean;
  /** What a tap reads on the charts. */
  focus?: Focus;
  /** Session that a tap opens. */
  workoutId?: UUID;
}

export interface TableModel {
  columns: readonly Column[];
  rows: readonly TableRow[];
}

/** «1.ª de 12»; '' from the fourth on, or when there are too few to compare for the place to mean anything. */
export function placeText({ rank = 0, of = 0 }: { rank?: number; of?: number }): string {
  return rank >= 1 && rank <= 3 && of >= rank * 3 ? `${rank}.ª de ${of}` : '';
}

interface Cell {
  title: string;
  flex: number;
  of: (segment: ActivitySegment, index: number) => string;
}

/** Leaves out the columns without a single value. */
function tableOf(cells: readonly Cell[], segments: readonly ActivitySegment[], rowOf: (i: number) => Omit<TableRow, 'cells'>): TableModel {
  const text = segments.map((s, i) => cells.map((c) => c.of(s, i)));
  const used = cells.map((_, col) => text.some((row) => row[col] !== ''));
  return {
    columns: cells.filter((_, col) => used[col]).map(({ title, flex }) => ({ title, flex })),
    rows: text.map((row, i) => ({ ...rowOf(i), cells: row.filter((_, col) => used[col]) })),
  };
}

const speedOf = ({ distanceM, seconds, movingS = seconds }: ActivitySegment): number => (distanceM && movingS > 0 ? distanceM / movingS : 0);
const whole = (v: number | null | undefined): string => (v === null || v === undefined ? '' : String(Math.round(v)));
const speedTitle = (sport: Sport): string => (sport === 'run' || sport === 'swim' ? 'Ritmo' : 'Velocidad');
/** Splits of a run as flat as a track say the same twice. */
const HILLY_SPLIT_M = 8;

export function splitsTable(detail: ActivityDetail, sport: Sport): TableModel {
  const { splits } = detail.streams;
  const speeds = splits.map(speedOf);
  const full = splits.filter((s) => (s.distanceM ?? 0) >= (splits[0]?.distanceM ?? 0) * 0.95).length;
  const fastest = Math.max(...speeds);
  const best = Math.max(...speeds.slice(0, full));
  const hilly = splits.some((s) => Math.abs(s.elevationM ?? 0) >= HILLY_SPLIT_M);
  let covered = 0;
  const ends = splits.map((s) => (covered += s.distanceM ?? 0));
  const end = (i: number) => (sport === 'swim' ? formatDistance(ends[i], sport) : formatDecimal(ends[i] / 1000));
  return tableOf(
    [
      { title: sport === 'swim' ? 'Metros' : 'Km', flex: sport === 'swim' ? 1 : 0.8, of: (_, i) => end(i).replace(' m', '') },
      { title: speedTitle(sport), flex: 2.4, of: (s) => readSpeed(speedOf(s), sport).value },
      { title: 'Llano', flex: 1, of: (s) => (hilly && s.flatMps ? readSpeed(s.flatMps, sport).value : '') },
      { title: 'Vatios', flex: 1, of: (s) => whole(s.powerW) },
      { title: 'Desnivel', flex: 1.4, of: (s) => (hilly && s.elevationM !== undefined ? formatSigned(s.elevationM) : '') },
      { title: 'Pulso', flex: 1, of: (_, i) => whole(detail.heart?.splits[i]) },
    ],
    splits,
    (i) => ({
      key: `split-${i}`,
      bar: fastest > 0 ? speeds[i] / fastest : 0,
      strong: full > 1 && i < full && speeds[i] === best,
      focus: { ...stretchOf(detail, 'splits', i), label: `${sport === 'swim' ? '' : 'km '}${end(i)} · ${formatClock(splits[i].seconds)}` },
    }),
  );
}

/** Laps are often almost the same: «2,59 km» and «2,62 km», not «2,6 km» twice. */
const lapDistance = (m: number, sport: Sport): string => (sport === 'swim' || m < 1000 ? readDistance(m, sport) : `${fixed(m / 1000, 2)} km`);

export function lapsTable(detail: ActivityDetail, sport: Sport): TableModel {
  const { laps } = detail.streams;
  const hasPower = laps.some((l) => l.powerW);
  return tableOf(
    [
      { title: 'Vuelta', flex: 1, of: (_, i) => String(i + 1) },
      { title: 'Distancia', flex: 1.5, of: (l) => (l.distanceM ? lapDistance(l.distanceM, sport) : '') },
      { title: 'Tiempo', flex: 1.2, of: (l) => formatClock(l.seconds) },
      hasPower
        ? { title: 'Vatios', flex: 1, of: (l) => whole(l.powerW) }
        : { title: speedTitle(sport), flex: 1.2, of: (l) => (speedOf(l) > 0 ? readSpeed(speedOf(l), sport).value : '') },
      { title: 'Pulso', flex: 1, of: (_, i) => whole(detail.heart?.laps[i]) },
    ],
    laps,
    (i) => ({ key: `lap-${i}`, focus: { ...stretchOf(detail, 'laps', i), label: `vuelta ${i + 1} · ${formatClock(laps[i].seconds)}` } }),
  );
}

const MILE_M = 1609.344;
/** Distances with a name of their own; the rest read in metres or kilometres. */
const NAMED: readonly (readonly [number, string])[] = [
  [MILE_M / 2, 'Media milla'],
  [MILE_M, '1 milla'],
  [2 * MILE_M, '2 millas'],
  [10 * MILE_M, '10 millas'],
  [21_097.5, 'Media maratón'],
  [42_195, 'Maratón'],
];

export function effortName(distanceM: number, sport: Sport): string {
  return NAMED.find(([m]) => Math.abs(m - distanceM) < 1)?.[1] ?? readDistance(distanceM, sport);
}

export function bestsTable({ bests }: ActivityStreams, sport: Sport): TableModel {
  const places = bests.map(placeText);
  const ranked = places.some(Boolean);
  return {
    columns: [
      { title: 'Distancia', flex: 1.6 },
      { title: 'Tiempo', flex: 1.1 },
      { title: speedTitle(sport), flex: 1 },
      ...(ranked ? [{ title: 'Puesto', flex: 1.2 }] : []),
    ],
    rows: bests.map((b, i) => ({
      key: `best-${b.distanceM}`,
      cells: [effortName(b.distanceM, sport), formatClock(b.seconds), readSpeed(b.distanceM / b.seconds, sport).value, ...(ranked ? [places[i]] : [])],
      strong: b.rank === 1 && places[i] !== '',
    })),
  };
}

/** 5 → «5 s», 300 → «5 min», 5400 → «1 h 30». */
export function durationName(seconds: number): string {
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  return minutes % 60 === 0 ? `${minutes / 60} h` : `${Math.floor(minutes / 60)} h ${minutes % 60}`;
}

/** `weightKg` only reaches the athlete's own session: nobody else sees a figure that gives their weight away. */
export function powerTable({ powerCurve }: ActivityStreams, weightKg?: number | null): TableModel {
  const places = powerCurve.map(placeText);
  const ranked = places.some(Boolean);
  const recent = powerCurve.some((p) => p.recentW !== undefined);
  return {
    columns: [
      { title: 'Tiempo', flex: 1.2 },
      { title: 'Vatios', flex: 1 },
      ...(weightKg ? [{ title: 'W/kg', flex: 0.9 }] : []),
      ...(recent ? [{ title: '6 semanas', flex: 1.4 }] : []),
      ...(ranked ? [{ title: 'Puesto', flex: 1.2 }] : []),
    ],
    rows: powerCurve.map((p, i) => ({
      key: `power-${p.seconds}`,
      cells: [
        durationName(p.seconds),
        String(p.watts),
        ...(weightKg ? [fixed(p.watts / weightKg)] : []),
        ...(recent ? [whole(p.recentW)] : []),
        ...(ranked ? [places[i]] : []),
      ],
      strong: p.rank === 1 && places[i] !== '',
    })),
  };
}

export function routeTable(sessions: readonly SameRouteSession[], currentId: UUID, sport: Sport): TableModel {
  const speed = (s: SameRouteSession) => (s.seconds > 0 ? s.distanceM / s.seconds : 0);
  const best = Math.max(...sessions.map(speed));
  return {
    columns: [
      { title: 'Día', flex: 1.2 },
      { title: speedTitle(sport), flex: 1.2 },
      { title: 'Tiempo', flex: 1.2 },
      { title: '', flex: 1.1 },
    ],
    rows: sessions.map((s) => ({
      key: s.workoutId,
      cells: [
        formatDayMonth(s.date),
        readSpeed(speed(s), sport).value,
        formatClock(s.seconds),
        s.workoutId === currentId ? 'Esta' : speed(s) === best ? 'La mejor' : '',
      ],
      strong: s.workoutId === currentId,
      ...(s.workoutId === currentId ? {} : { workoutId: s.workoutId }),
    })),
  };
}

/** The one line worth reading first: «La más larga de 14 · mejor marca en 10 km»; null without anything to tell. */
export function highlight({ longest, bests, powerCurve }: ActivityStreams, sport: Sport): string | null {
  const first = (b: { rank?: number; of?: number }) => b.rank === 1 && placeText(b) !== '';
  const best = [...bests].reverse().find(first);
  const power = [...powerCurve].reverse().find((p) => first(p) && p.seconds >= 60);
  const parts = [
    longest && first(longest) ? `la más larga de ${longest.of}` : null,
    best ? `mejor marca en ${effortName(best.distanceM, sport).toLowerCase()}` : null,
    power ? `mejores ${durationName(power.seconds)}, ${power.watts} W` : null,
  ].filter((p): p is string => p !== null);
  if (parts.length === 0) return null;
  const text = parts.slice(0, 2).join(' · ');
  return text[0].toUpperCase() + text.slice(1);
}
