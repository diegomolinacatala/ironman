import type { Phase } from '@/domain/periodization';
import type { SeasonWeek } from '@/domain/season';

export const PHASE_NAME: Readonly<Record<Phase, string>> = {
  prep: 'Preparación',
  base: 'Base',
  build: 'Construcción',
  peak: 'Pico',
  taper: 'Afinamiento',
  race_week: 'Carrera',
  recovery: 'Descarga',
  transition: 'Transición',
};

/** Name of the phase under the first week of each run of the same phase, else null. */
export function phaseStartLabels(weeks: readonly SeasonWeek[]): (string | null)[] {
  return weeks.map((week, index) => (index === 0 || weeks[index - 1]?.phase !== week.phase ? PHASE_NAME[week.phase] : null));
}

/** Index of the week selected at first: the current one, else the first. */
export function initialWeekIndex(weeks: readonly SeasonWeek[]): number {
  return Math.max(0, weeks.findIndex((week) => week.isCurrent));
}

/** Bar height in pt for `minutes` against the tallest week. */
export function barHeight(minutes: number, maxMinutes: number, full: number, floor = 4): number {
  if (maxMinutes <= 0) return floor;
  return Math.max(floor, Math.round((minutes / maxMinutes) * full));
}
