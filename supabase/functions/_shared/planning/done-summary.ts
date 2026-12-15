/**
 * What the athlete actually did, in one line, from the completed data (never
 * from the plan): real duration, distance, average pace or speed, power and
 * average HR. «70' · 12,4 km · 5:39 /km · FC media 148 ppm». Only what exists:
 * nothing is invented when the distance or the heart rate is missing.
 */
import type { Workout } from '../types.ts';

const positive = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);

/** 339 → «5:39». */
function clock(totalSec: number): string {
  const sec = Math.round(totalSec);
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}

/** 12.4 → «12,4», 55 → «55». */
const decimal = (n: number): string => Number(n.toFixed(1)).toString().replace('.', ',');

function distanceText(meters: number, sport: Workout['sport']): string {
  return sport === 'swim' ? `${Math.round(meters)} m` : `${decimal(meters / 1000)} km`;
}

/** Average pace (run, swim) or speed (bike) of the session; null for other sports or without both figures. */
function paceText(sport: Workout['sport'], minutes: number | null, meters: number | null): string | null {
  if (minutes === null || meters === null) return null;
  if (sport === 'run') return `${clock((minutes * 60) / (meters / 1000))} /km`;
  if (sport === 'swim') return `${clock((minutes * 60) / (meters / 100))} /100 m`;
  if (sport === 'bike') return `${decimal(meters / 1000 / (minutes / 60))} km/h`;
  return null;
}

/** Null when the session is not completed or its completed data has none of these figures. */
export function doneSummary(w: Workout): string | null {
  const c = w.completed;
  if (w.status !== 'completed' || !c || w.sport === 'rest') return null;
  const minutes = positive(c.durationMin);
  const meters = positive(c.distanceM);
  const power = positive(c.avgPowerW);
  const hr = positive(c.avgHr);
  const parts = [
    minutes === null ? null : `${Math.round(minutes)}'`,
    meters === null ? null : distanceText(meters, w.sport),
    paceText(w.sport, minutes, meters),
    power === null ? null : `${Math.round(power)} W`,
    hr === null ? null : `FC media ${Math.round(hr)} ppm`,
  ].filter((part): part is string => part !== null);
  return parts.length === 0 ? null : parts.join(' · ');
}
