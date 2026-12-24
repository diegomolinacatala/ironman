/** The numbers of a feed session as label + value pairs, in the order an athlete reads them (pure). */
import { formatDuration, formatDistance, groupThousands } from '@/domain/dates';
import type { TermId } from '@/domain/glossary';
import { feelLabel } from '@/domain/labels';
import type { FeedActivity } from '@/domain/types';
import { averageSpeed, readSpeed } from '@/features/activity/streamModel';

export interface ActivityStat {
  label: string;
  value: string;
  unit?: string;
  /** Technical word: adds its «i». */
  info?: TermId;
}

function num(value: number | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

/** Pace for run (/km) and swim (/100 m), speed for the bike, without the stops when the watch says them; null without a distance. */
function paceStat({ sport, completed, detail }: SessionNumbers): ActivityStat | null {
  const speed = averageSpeed(completed, detail?.streams);
  if (speed === null || (sport !== 'run' && sport !== 'swim' && sport !== 'bike')) return null;
  return { label: sport === 'bike' ? 'Velocidad' : 'Ritmo', ...readSpeed(speed, sport) };
}

/** What the figures of a session come from, the athlete's or a friend's. */
export type SessionNumbers = Pick<FeedActivity, 'sport' | 'completed' | 'detail'>;

/** The figures a chart below already carries (heart rate, power) are not repeated here, but for the mean heart rate. */
export function activityStats(a: SessionNumbers): ActivityStat[] {
  const c = a.completed;
  const { totals, powerW, distanceM } = a.detail?.streams ?? {};
  const metres = c.distanceM ?? distanceM?.[distanceM.length - 1];
  const whole = (label: string, value: number | undefined, unit?: string, info?: TermId): ActivityStat | null =>
    num(value) ? { label, value: groupThousands(value), unit, info } : null;
  /** A second clock only when it is at least a minute away from the first one. */
  const clock = (label: string, seconds: number | undefined): ActivityStat | null =>
    num(seconds) && num(c.durationMin) && Math.abs(seconds / 60 - c.durationMin) >= 1 ? { label, value: formatDuration(seconds / 60) } : null;
  return [
    num(c.score) || c.score === 0 ? { label: 'Nota', value: String(Math.round(c.score ?? 0)), unit: '/100', info: 'score' } : null,
    num(c.durationMin) ? { label: 'Duración', value: formatDuration(c.durationMin) } : null,
    num(metres) ? { label: 'Distancia', value: formatDistance(metres, a.sport) } : null,
    paceStat(a),
    clock('En movimiento', totals?.movingS),
    clock('Con paradas', totals?.elapsedS),
    whole('Desnivel', totals?.ascentM, 'm'),
    // With the chart, the «i» is on its own mean.
    whole('FC media', c.avgHr, 'ppm', a.detail?.heart ? undefined : 'avgHr'),
    a.detail?.heart ? null : whole('FC máxima', c.maxHr, 'ppm'),
    ...(powerW
      ? []
      : [
          whole('Potencia media', c.avgPowerW, 'W'),
          whole('Potencia media ponderada', c.normalizedPowerW, 'W', 'normalizedPower'),
          whole('Mejores 20 min', c.bestPower20MinW, 'W', 'best20'),
        ]),
    whole('Carga', c.tss, undefined, 'load'),
    whole('Calorías', c.kcal, 'kcal'),
    whole('Temperatura', totals?.avgTempC, '°C'),
    whole('Piscina', totals?.poolLengthM, 'm'),
    num(c.rpe) ? { label: 'Esfuerzo', value: String(c.rpe).replace('.', ','), unit: 'RPE', info: 'rpe' } : null,
    c.feel ? { label: 'Sensaciones', value: feelLabel(c.feel) } : null,
    typeof c.decouplingPct === 'number' ? { label: 'Desacople', value: c.decouplingPct.toFixed(1).replace('.', ','), unit: '%', info: 'decoupling' } : null,
  ].filter((s): s is ActivityStat => s !== null);
}

/** «Previsto 1h · hecho 58'», only for a session of the plan. */
export function planLine(a: FeedActivity): string | null {
  const done = a.completed.durationMin;
  return a.plannedMin !== null && a.plannedMin > 0 && num(done) ? `Previsto ${formatDuration(a.plannedMin)} · hecho ${formatDuration(done)}` : null;
}
