import { describe, expect, test } from '@jest/globals';

import type { WeekSummary } from '@/domain/load';

import { makeWorkout } from '@/features/workouts/__tests__/fixtures';

import { barHeights, dayBars, dayBarsLabel, weekBarSegments, weekHours } from '../weekBar';
import { hoursLabel } from '../weekModel';

function summary(bySport: WeekSummary['bySport'], plannedMin: number, completedMin: number): WeekSummary {
  return { plannedMin, completedMin, bySport } as WeekSummary;
}

describe('weekBar with only watch-imported sessions', () => {
  const imported = summary({ run: { plannedMin: 0, completedMin: 90, count: 1 } }, 0, 90);

  test('the hours line shows what was done', () => {
    expect(weekHours(imported, hoursLabel)).toEqual({ value: '1,5 h', rest: null });
  });

  test('the bar keeps the sport that was done', () => {
    expect(weekBarSegments(imported)).toEqual([{ sport: 'run', plannedMin: 90, doneMin: 90 }]);
  });

  test('an empty week still says «Sin horas»', () => {
    expect(weekHours(summary({}, 0, 0), hoursLabel)).toEqual({ value: 'Sin horas', rest: null });
  });
});

describe('the hours of a planned week', () => {
  test('done and planned are two figures', () => {
    expect(weekHours(summary({}, 588, 132), hoursLabel)).toEqual({ value: '2,2', rest: 'de 9,8 h' });
  });
});

describe('dayBars', () => {
  const MONDAY = '2026-12-21';
  const TUESDAY = '2026-12-22';
  const days = [MONDAY, TUESDAY];

  test('adds up each sport of a day, in the order of the app, and leaves out rest and skipped sessions', () => {
    const workouts = [
      makeWorkout({ id: 'run', date: TUESDAY, sport: 'run', durationMin: 30 }),
      makeWorkout({ id: 'swim', date: TUESDAY, sport: 'swim', durationMin: 45 }),
      makeWorkout({ id: 'run-2', date: TUESDAY, sport: 'run', durationMin: 20 }),
      makeWorkout({ id: 'skipped', date: TUESDAY, sport: 'bike', durationMin: 90, status: 'skipped' }),
      makeWorkout({ id: 'rest', date: MONDAY, sport: 'rest', durationMin: 0 }),
    ];
    expect(dayBars(workouts, days)).toEqual([
      { date: MONDAY, segments: [] },
      { date: TUESDAY, segments: [{ sport: 'swim', minutes: 45 }, { sport: 'run', minutes: 50 }] },
    ]);
  });

  test('the longest day fills the plot and a short session is still visible', () => {
    const bars = dayBars(
      [makeWorkout({ id: 'a', date: MONDAY, sport: 'bike', durationMin: 180 }), makeWorkout({ id: 'b', date: TUESDAY, sport: 'mobility', durationMin: 5 })],
      days,
    );
    expect(barHeights(bars, 60)).toEqual([[60], [8]]);
  });

  test('says every day with its time, or that it is a rest day', () => {
    const bars = dayBars([makeWorkout({ id: 'a', date: TUESDAY, durationMin: 60 })], days);
    expect(dayBarsLabel(bars)).toBe('lunes 21 de diciembre, descanso. martes 22 de diciembre, 1h');
  });
});
