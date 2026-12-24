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

/** Letters of a phase name that fit under one bar at caption size. */
const LETTERS_PER_WEEK = 3;

/**
 * Name of the phase under the first week of each run of the same phase, else null. A run too short
 * for its name goes unnamed (the bar still says its phase when tapped), so names never overlap.
 */
export function phaseStartLabels(weeks: readonly SeasonWeek[]): (string | null)[] {
  return weeks.map((week, index) => {
    if (index > 0 && weeks[index - 1]?.phase === week.phase) return null;
    const next = weeks.findIndex((other, i) => i > index && other.phase !== week.phase);
    const name = PHASE_NAME[week.phase];
    const fits = next === -1 || (next - index) * LETTERS_PER_WEEK >= name.length;
    return fits ? name : null;
  });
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
