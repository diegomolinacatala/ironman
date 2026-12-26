/** Time in zones as rows: name, limits (only the athlete's own), time and share. Pure. */
import type { Intensity, Sport, ZoneTime } from '@/domain/types';
import { formatPace, zoneName } from '@/domain/zones';

import { formatClock, paceUnitM, type SeriesKey } from './streamModel';

export const ZONES = ['recovery', 'endurance', 'tempo', 'threshold', 'vo2'] as const satisfies readonly Intensity[];

export interface ZoneRow {
  intensity: Intensity;
  name: string;
  /** «< 128», «128–145», «≥ 171»; null for a friend's session, whose limits are not shared. */
  limits: string | null;
  time: string;
  share: number;
}

/** A zone goes from its bound to the next one: ppm and watts as whole numbers, paces from slow to fast. */
function limitsOf(bounds: readonly number[], i: number, key: SeriesKey, sport: Sport): string {
  const per = key === 'speed' ? paceUnitM(sport) : null;
  const text = (v: number) => (per === null ? String(Math.round(v)) : formatPace(per / v));
  if (i === 0) return `${per === null ? '<' : '>'} ${text(bounds[0])}`;
  if (i === bounds.length) return `${per === null ? '≥' : '≤'} ${text(bounds[i - 1])}`;
  return per === null ? `${text(bounds[i - 1])}–${text(bounds[i] - 1)}` : `${text(bounds[i])}–${text(bounds[i - 1])}`;
}

export function zoneRows({ seconds, bounds }: ZoneTime, key: SeriesKey, sport: Sport): ZoneRow[] {
  const total = seconds.reduce((sum, s) => sum + s, 0) || 1;
  return ZONES.map((intensity, i) => ({
    intensity,
    name: zoneName(intensity),
    limits: bounds ? limitsOf(bounds, i, key, sport) : null,
    time: formatClock(seconds[i] ?? 0),
    share: (seconds[i] ?? 0) / total,
  }));
}
