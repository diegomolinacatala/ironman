import { describe, expect, test } from '@jest/globals';

import type { WeekSummary } from '@/domain/load';

import { weekBarSegments, weekHoursLine } from '../weekBar';
import { hoursLabel } from '../weekModel';

function summary(bySport: WeekSummary['bySport'], plannedMin: number, completedMin: number): WeekSummary {
  return { plannedMin, completedMin, bySport } as WeekSummary;
}

describe('weekBar with only watch-imported sessions', () => {
  const imported = summary({ run: { plannedMin: 0, completedMin: 90, count: 1 } }, 0, 90);

  test('the hours line shows what was done', () => {
    expect(weekHoursLine(imported, hoursLabel)).toBe('1,5 h');
  });

  test('the bar keeps the sport that was done', () => {
    expect(weekBarSegments(imported)).toEqual([{ sport: 'run', plannedMin: 90, doneMin: 90 }]);
  });

  test('an empty week still says «Sin horas»', () => {
    expect(weekHoursLine(summary({}, 0, 0), hoursLabel)).toBe('Sin horas');
  });
});
