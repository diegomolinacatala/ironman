import { describe, expect, test } from '@jest/globals';

import { makeWorkout } from '@/features/workouts/__tests__/fixtures';

import { stripDayLabel, stripDays } from '../stripModel';

const MONDAY = '2026-12-14';

describe('stripDays', () => {
  test('covers Monday to Sunday and marks today', () => {
    const days = stripDays([], MONDAY, '2026-12-15');
    expect(days.map((d) => d.letter).join('')).toBe('LMXJVSD');
    expect(days.map((d) => d.number)).toEqual([14, 15, 16, 17, 18, 19, 20]);
    expect(days.filter((d) => d.isToday).map((d) => d.date)).toEqual(['2026-12-15']);
  });

  test('draws one dot per session, filled when done, at most three', () => {
    const date = '2026-12-16';
    const workouts = [
      makeWorkout({ id: 'a', date, sport: 'swim', status: 'completed' }),
      makeWorkout({ id: 'b', date, sport: 'bike' }),
      makeWorkout({ id: 'c', date, sport: 'run' }),
      makeWorkout({ id: 'd', date, sport: 'strength' }),
    ];
    const day = stripDays(workouts, MONDAY, '2026-12-15')[2];
    expect(day?.dots).toEqual([
      { sport: 'swim', done: true },
      { sport: 'bike', done: false },
      { sport: 'run', done: false },
    ]);
    expect(day?.sessions).toBe(4);
  });

  test('ignores rest and skipped sessions', () => {
    const date = '2026-12-17';
    const workouts = [makeWorkout({ id: 'a', date, sport: 'rest' }), makeWorkout({ id: 'b', date, status: 'skipped' })];
    expect(stripDays(workouts, MONDAY, '2026-12-15')[3]?.dots).toEqual([]);
  });
});

describe('stripDayLabel', () => {
  test('says weekday, number, sessions and today', () => {
    const day = stripDays([makeWorkout({ date: '2026-12-15' })], MONDAY, '2026-12-15')[1];
    expect(day && stripDayLabel(day)).toBe('martes 15, 1 sesión, hoy');
  });
});
