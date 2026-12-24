/** What the map of a session adds to the route: its line coloured by a series and the place being read. Pure. */
import { trackAt, trackBetween, type LatLng, type RouteTrack } from '@/domain/route';
import type { ActivityStreams, StreamSeries } from '@/domain/types';
import type { RouteLine } from '@/features/workouts/RouteMapStatic';
import { formatDecimal } from '@/features/progress/format';

import { formatClock, meanIn, type Focus, type Reading, type SeriesKey, type SeriesModel } from './streamModel';

/** A way of colouring the line; `null` is the plain route. */
export interface MapStyle {
  key: SeriesKey | 'slope' | 'time';
  title: string;
  values: StreamSeries;
  read: (value: number) => Reading;
}

const MIX: readonly (readonly [number, number])[] = [
  [255, 0.4],
  [255, 0.18],
  [0, 0],
  [0, 0.3],
  [0, 0.55],
];

/** The sport's colour from light to dark, low to high: an ordered ramp that still reads on the white edge of the line. */
export function shades(base: string): string[] {
  const channels = [1, 3, 5].map((i) => parseInt(base.slice(i, i + 2), 16));
  return MIX.map(([target, t]) => `#${channels.map((c) => Math.round(c + (target - c) * t).toString(16).padStart(2, '0')).join('')}`);
}

/** Gradient between neighbouring points, %; steep noise on a stretch of a few metres is left out. */
function slopes({ distanceM: metres, altitudeM: altitude }: ActivityStreams): StreamSeries | null {
  if (!metres || !altitude) return null;
  return altitude.map((_, i) => {
    const [a, b] = [Math.max(0, i - 2), Math.min(altitude.length - 1, i + 2)];
    const [from, to] = [altitude[a], altitude[b]];
    const run = metres[b] - metres[a];
    return from === null || to === null || run < 20 ? null : ((to - from) / run) * 100;
  });
}

/** The colourings a session allows. Cadence says little on a map. */
export function mapStyles(models: readonly SeriesModel[], streams: ActivityStreams): MapStyle[] {
  const slope = slopes(streams);
  return [
    // Not below what the chart shows: a stop has no pace to colour.
    ...models.filter((m) => m.key !== 'cadence').map(({ key, title, values, domain, read }) => ({ key, title, values: values.map((v) => (v === null ? null : Math.max(v, domain[0]))), read })),
    ...(slope ? [{ key: 'slope' as const, title: 'Pendiente', values: slope, read: (v: number) => ({ value: formatDecimal(v).replace('-', '−'), unit: '%' }) }] : []),
    // Which way a road ridden twice was going.
    { key: 'time', title: 'Tiempo', values: (streams.distanceM ?? []).map((_, i) => i * streams.stepS), read: (v) => ({ value: formatClock(v), unit: '' }) },
  ];
}

/** 5th and 95th percentile: one stop or one sprint must not take the whole ramp. */
export function rangeOf(values: StreamSeries): [number, number] {
  const sorted = values.filter((v): v is number => v !== null).sort((a, b) => a - b);
  const at = (q: number) => sorted[Math.round((sorted.length - 1) * q)] ?? 0;
  return [at(0.05), at(0.95)];
}

/** What the server leaves out of a friend's track at each end is 200 to 500 m around it: never much more of the road. */
const CUT_MAX_M = 800;

/**
 * From metres of the session to metres of the drawn track. The simplified track is a little shorter than
 * the watch's count; a friend's also comes without its start and its end (`cut`), shared out between both.
 */
export function placeOnTrack(totalM: number, track: RouteTrack, cut: boolean): (metres: number) => number {
  const length = track.metres[track.metres.length - 1];
  const hidden = cut ? Math.min(CUT_MAX_M, Math.max(0, (totalM - length) / 2)) : 0;
  return (metres) => ((metres - hidden) / Math.max(1, totalM - 2 * hidden)) * length;
}

/** Where the finger is, or the stretch being read; nothing on the hidden ends of a friend's track. */
export function readOnTrack(track: RouteTrack, place: (metres: number) => number, metres: readonly number[], { from, to }: Focus): { cursor?: LatLng; stretch?: LatLng[] } {
  const length = track.metres[track.metres.length - 1];
  const [a, b] = [place(metres[from]), place(metres[to])];
  if (b < 0 || a > length) return {};
  if (from === to) return { cursor: trackAt(track, a) };
  return { stretch: trackBetween(track, Math.max(0, a), Math.min(length, b)) };
}

/** Pieces the line is coloured in, at most: each one is a line of its own for the map. */
const MAX_PIECES = 80;

export function colouredLines(track: RouteTrack, place: (metres: number) => number, metres: readonly number[], values: StreamSeries, colours: readonly string[]): RouteLine[] {
  const [lo, hi] = rangeOf(values);
  const length = track.metres[track.metres.length - 1];
  const step = Math.max(1, Math.ceil(metres.length / MAX_PIECES));
  const pieces: { from: number; to: number; shade: number }[] = [];
  for (let i = 0; i < metres.length - 1; i += step) {
    const end = Math.min(metres.length - 1, i + step);
    const mean = meanIn(values, { from: i, to: end });
    const last = pieces[pieces.length - 1];
    // A hole in the readings goes on in the colour it had.
    const ratio = hi > lo ? ((mean ?? lo) - lo) / (hi - lo) : 0.5;
    const shade = mean === null && last ? last.shade : Math.min(colours.length - 1, Math.max(0, Math.floor(ratio * colours.length)));
    if (last?.shade === shade) last.to = end;
    else pieces.push({ from: i, to: end, shade });
  }
  return pieces.flatMap(({ from, to, shade }) => {
    const [a, b] = [Math.max(0, place(metres[from])), Math.min(length, place(metres[to]))];
    return b - a < 1 ? [] : [{ id: `piece-${from}`, points: trackBetween(track, a, b), color: colours[shade] }];
  });
}
