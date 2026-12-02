import { describe, expect, test } from '@jest/globals';

import { makeWorkout } from '@/features/workouts/__tests__/fixtures';

import { glanceSummary, weekGlance } from '../weekGlance';

const MONDAY = '2026-11-30';

describe('Tu semana', () => {
  test('one column per day; done, planned and skipped sessions; rest days ignored', () => {
    const glance = weekGlance(
      [
        makeWorkout({ id: 'a', date: MONDAY, sport: 'swim', durationMin: 45, status: 'completed' }),
        makeWorkout({ id: 'b', date: '2026-12-01', sport: 'run', durationMin: 60, status: 'skipped' }),
        makeWorkout({ id: 'c', date: '2026-12-02', sport: 'bike', durationMin: 90 }),
        makeWorkout({ id: 'r', date: '2026-12-03', sport: 'rest', durationMin: 0 }),
      ],
      MONDAY,
      '2026-12-02',
    );
    expect(glance.days).toHaveLength(7);
    expect(glance.days.map((d) => d.isToday)).toEqual([false, false, true, false, false, false, false]);
    expect(glance.days[3]?.blocks).toEqual([]);
    expect(glance.plannedSessions).toBe(2);
    expect(glance.doneSessions).toBe(1);
    expect(glance.maxMinutes).toBe(90);
    expect(glanceSummary(glance)).toBe("1 de 2 sesiones · 45' de 2h 15'");
  });

  test('an empty week says so', () => {
    expect(glanceSummary(weekGlance([], MONDAY, MONDAY))).toBe('Semana sin sesiones');
  });
});
