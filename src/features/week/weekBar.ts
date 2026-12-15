import type { WeekSummary } from '@/domain/load';
import type { Sport } from '@/domain/types';

export interface BarSegment {
  sport: Sport;
  plannedMin: number;
  doneMin: number;
}

const SPORT_ORDER: readonly Sport[] = ['swim', 'bike', 'run', 'brick', 'strength', 'mobility', 'other'];

/** One segment per sport with planned time, in the app's sport order. */
export function weekBarSegments(summary: WeekSummary): BarSegment[] {
  return SPORT_ORDER.flatMap((sport) => {
    const totals = summary.bySport[sport];
    if (!totals || totals.plannedMin <= 0) return [];
    return [{ sport, plannedMin: totals.plannedMin, doneMin: Math.min(totals.completedMin, totals.plannedMin) }];
  });
}

/** «14-20 dic»: the week range with a hyphen. */
export function weekRangeLabel(range: string): string {
  return range.replace(/\s–\s/, '-');
}

/** «4,5 h de 8 h» (planned only when nothing is done yet: «8 h»). */
export function weekHoursLine(summary: WeekSummary, hours: (min: number) => string): string {
  if (summary.plannedMin <= 0) return 'Sin horas';
  return `${hours(summary.completedMin)} de ${hours(summary.plannedMin)} h`;
}
