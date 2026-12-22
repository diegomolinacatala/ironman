/** The numbers of a feed session as label + value pairs, in the order an athlete reads them (pure). */
import { formatDuration, formatDistance } from '@/domain/dates';
import { feelLabel } from '@/domain/labels';
import type { FeedActivity } from '@/domain/types';
import { formatPace } from '@/domain/zones';

export interface ActivityStat {
  label: string;
  value: string;
  unit?: string;
}

function num(value: number | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

/** Pace for run (/km) and swim (/100 m), speed for the bike; null without both duration and distance. */
function paceStat(a: FeedActivity): ActivityStat | null {
  const { durationMin, distanceM } = a.completed;
  if (!num(durationMin) || !num(distanceM)) return null;
  if (a.sport === 'run') return { label: 'Ritmo', value: formatPace((durationMin * 60) / (distanceM / 1000)), unit: '/km' };
  if (a.sport === 'swim') return { label: 'Ritmo', value: formatPace((durationMin * 60) / (distanceM / 100)), unit: '/100 m' };
  if (a.sport === 'bike') return { label: 'Velocidad', value: (distanceM / 1000 / (durationMin / 60)).toFixed(1).replace('.', ','), unit: 'km/h' };
  return null;
}

export function activityStats(a: FeedActivity): ActivityStat[] {
  const c = a.completed;
  const whole = (label: string, value: number | undefined, unit?: string): ActivityStat | null =>
    num(value) ? { label, value: String(Math.round(value)), unit } : null;
  return [
    num(c.score) || c.score === 0 ? { label: 'Nota', value: String(Math.round(c.score ?? 0)), unit: '/100' } : null,
    num(c.durationMin) ? { label: 'Duración', value: formatDuration(c.durationMin) } : null,
    num(c.distanceM) ? { label: 'Distancia', value: formatDistance(c.distanceM, a.sport) } : null,
    paceStat(a),
    whole('FC media', c.avgHr, 'ppm'),
    whole('FC máxima', c.maxHr, 'ppm'),
    whole('Potencia media', c.avgPowerW, 'W'),
    whole('Potencia normalizada', c.normalizedPowerW, 'W'),
    whole('Mejores 20 min', c.bestPower20MinW, 'W'),
    whole('Carga', c.tss, 'TSS'),
    whole('Calorías', c.kcal, 'kcal'),
    num(c.rpe) ? { label: 'Esfuerzo', value: String(c.rpe).replace('.', ','), unit: 'RPE' } : null,
    c.feel ? { label: 'Sensaciones', value: feelLabel(c.feel) } : null,
    typeof c.decouplingPct === 'number' ? { label: 'Desacople', value: c.decouplingPct.toFixed(1).replace('.', ','), unit: '%' } : null,
  ].filter((s): s is ActivityStat => s !== null);
}

/** «Previsto 1h · hecho 58'», only for a session of the plan. */
export function planLine(a: FeedActivity): string | null {
  const done = a.completed.durationMin;
  return a.plannedMin !== null && a.plannedMin > 0 && num(done) ? `Previsto ${formatDuration(a.plannedMin)} · hecho ${formatDuration(done)}` : null;
}
