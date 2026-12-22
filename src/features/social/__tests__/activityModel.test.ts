import { describe, expect, test } from '@jest/globals';

import type { FeedActivity } from '@/domain/types';

import { activityStats, planLine } from '../activityModel';

const base: FeedActivity = {
  eventId: 'e1', actorId: 'a', displayName: 'Álex', sport: 'run', date: '2026-10-20', title: 'Series', startTime: '07:00',
  intensity: 'threshold', plannedMin: 60, route: null, completed: { durationMin: 50, distanceM: 10000, avgHr: 162, score: 92, rpe: 8 },
};

describe('activityModel', () => {
  test('a run reads nota, duration, distance, pace per km, heart rate and effort, in that order', () => {
    expect(activityStats(base).map((s) => [s.label, s.value, s.unit])).toEqual([
      ['Nota', '92', '/100'],
      ['Duración', "50'", undefined],
      ['Distancia', '10 km', undefined],
      ['Ritmo', '5:00', '/km'],
      ['FC media', '162', 'ppm'],
      ['Esfuerzo', '8', 'RPE'],
    ]);
    expect(planLine(base)).toBe("Previsto 1h · hecho 50'");
  });

  test('the bike shows speed, the swim pace per 100 m; a summary friend only what there is, without plan', () => {
    const bike = activityStats({ ...base, sport: 'bike', completed: { durationMin: 60, distanceM: 30000 } });
    expect(bike.find((s) => s.label === 'Velocidad')).toEqual({ label: 'Velocidad', value: '30,0', unit: 'km/h' });
    const swim = activityStats({ ...base, sport: 'swim', completed: { durationMin: 30, distanceM: 1500 } });
    expect(swim.find((s) => s.label === 'Ritmo')).toEqual({ label: 'Ritmo', value: '2:00', unit: '/100 m' });
    const summary = { ...base, title: null, plannedMin: null, completed: { durationMin: 50 } };
    expect(activityStats(summary).map((s) => s.label)).toEqual(['Duración']);
    expect(planLine(summary)).toBeNull();
  });
});
