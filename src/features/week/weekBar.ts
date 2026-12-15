import type { WeekSummary } from '@/domain/load';
import type { Sport } from '@/domain/types';

export interface BarSegment {
  sport: Sport;
  plannedMin: number;
  doneMin: number;
}

const SPORT_ORDER: readonly Sport[] = ['swim', 'bike', 'run', 'brick', 'strength', 'mobility', 'other'];

/** One segment per sport with planned time (or only done time: watch-imported), in the app's sport order. */
export function weekBarSegments(summary: WeekSummary): BarSegment[] {
  return SPORT_ORDER.flatMap((sport) => {
    const totals = summary.bySport[sport];
    if (!totals) return [];
    // Sessions nobody planned count 0 planned minutes: the bar still shows what was done.
    const plannedMin = totals.plannedMin > 0 ? totals.plannedMin : totals.completedMin;
    if (plannedMin <= 0) return [];
    return [{ sport, plannedMin, doneMin: Math.min(totals.completedMin, plannedMin) }];
  });
}

/** «14-20 dic»: the week range with a hyphen. */
export function weekRangeLabel(range: string): string {
  return range.replace(/\s–\s/, '-');
}

/** «4,5 h de 8 h» (planned only when nothing is done yet: «8 h»). */
export function weekHoursLine(summary: WeekSummary, hours: (min: number) => string): string {
  if (summary.plannedMin <= 0) return summary.completedMin > 0 ? `${hours(summary.completedMin)} h` : 'Sin horas';
  return `${hours(summary.completedMin)} de ${hours(summary.plannedMin)} h`;
}
