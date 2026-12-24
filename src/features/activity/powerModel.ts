/** The best average power of a ride over every duration, against its last six weeks, as one more chart. Pure. */
import { POWER_BIN_W } from '@/domain/activityStreams';
import type { ActivityStreams } from '@/domain/types';

import { marks, type SeriesModel, type Tick } from './streamModel';
import { durationName } from './tableModel';

/** Durations an athlete looks up first. */
const KEY_SECONDS = [5, 60, 300, 1200];
const AXIS_SECONDS = [5, 60, 300, 1200, 3600, 7200];

export interface PowerCurveModel {
  model: SeriesModel;
  at: number[];
  xTicks: Tick[];
  /** What each point is: «5 min · mejor en 6 semanas, 298 W». */
  places: string[];
}

/** Each duration is as far from the next as its logarithm: the seconds get as much room as the hours. */
export function powerCurveModel({ powerCurve }: ActivityStreams): PowerCurveModel | null {
  if (powerCurve.length < 2) return null;
  const first = Math.log(powerCurve[0].seconds);
  const span = Math.log(powerCurve[powerCurve.length - 1].seconds) - first;
  const place = (seconds: number) => (Math.log(seconds) - first) / span;
  const recent = powerCurve.map((p) => p.recentW ?? null);
  const max = Math.max(...powerCurve.map((p) => Math.max(p.watts, p.recentW ?? 0))) * 1.06;
  return {
    model: {
      key: 'power',
      title: 'Mejores potencias',
      info: 'powerCurve',
      values: powerCurve.map((p) => p.watts),
      ...(recent.some((v) => v !== null) ? { second: { label: 'Mejor en 6 semanas', values: recent } } : {}),
      mean: null,
      domain: [0, max],
      ticks: marks(0, max, [50, 100, 200, 250, 500], 4).slice(1).map((w) => ({ at: w, label: String(w) })),
      filled: false,
      figures: powerCurve.filter((p) => KEY_SECONDS.includes(p.seconds)).map((p) => ({ label: durationName(p.seconds), value: String(p.watts), unit: 'W' })),
      read: (v) => ({ value: String(Math.round(v)), unit: 'W' }),
    },
    at: powerCurve.map((p) => place(p.seconds)),
    places: powerCurve.map((p) => [durationName(p.seconds), p.recentW ? `mejor en 6 semanas, ${p.recentW} W` : null].filter(Boolean).join(' · ')),
    // The hours are close together on this axis: of two marks that would touch, the longer one stays.
    xTicks: AXIS_SECONDS.filter((s, i, all) => place(s) >= 0 && place(s) <= 1 && !(place(all[i + 1]) <= 1 && place(all[i + 1]) - place(s) < 0.12)).map((s) => ({ at: place(s), label: durationName(s) })),
  };
}

export interface PowerBand {
  from: number;
  seconds: number;
}

/** Time in each 25 W band, from the first one with any. */
export function powerBands({ powerBins = [] }: ActivityStreams): PowerBand[] {
  const first = Math.max(0, powerBins.findIndex((s) => s > 0));
  return powerBins.slice(first).map((seconds, i) => ({ from: (first + i) * POWER_BIN_W, seconds }));
}
