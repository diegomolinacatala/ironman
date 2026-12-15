import { describe, expect, test } from '@jest/globals';

import type { PlanChange, Workout } from '@/domain/types';

import { changeLine } from '../changeLine';
import { buildDiffRows } from '../proposalDiff';
import { makeWorkout } from './fixtures';

// 2026-12-17 is a Thursday.
const rodaje = makeWorkout({ id: 'a', date: '2026-12-17', title: 'Rodaje de vuelta', durationMin: 35, startTime: null, intensity: 'endurance' });
const rodillo = makeWorkout({ id: 'b', date: '2026-12-16', sport: 'bike', title: 'Rodillo suave', durationMin: 50, startTime: '18:30' });
const tirada = makeWorkout({ id: 'c', date: '2026-12-20', title: 'Tirada larga', durationMin: 90, startTime: null });
const workouts: Workout[] = [rodaje, rodillo, tirada];

const line = (change: PlanChange): string => changeLine(buildDiffRows([change], workouts)[0]!);

describe('a change line starts with the action', () => {
  test('quitar', () => {
    expect(line({ op: 'delete', workoutId: 'a', reason: '' })).toBe("Quitar Rodaje de vuelta 35' · jue 17");
  });

  test('pasar, across two weeks too', () => {
    expect(line({ op: 'move', workoutId: 'b', toDate: '2026-12-18', reason: '' })).toBe('Pasar Rodillo suave · mié 16 → vie 18');
    expect(line({ op: 'move', workoutId: 'c', toDate: '2026-12-21', reason: '' })).toBe('Pasar Tirada larga · dom 20 → lun 21');
  });

  test('a change of hour on the same day says so', () => {
    expect(line({ op: 'move', workoutId: 'b', toDate: '2026-12-16', toStartTime: '07:00', reason: '' })).toBe('Cambiar hora Rodillo suave · mié 16 · 18:30 → 07:00');
    expect(line({ op: 'update', workoutId: 'b', patch: { startTime: '07:00' }, reason: '' })).toBe('Cambiar hora Rodillo suave · mié 16 · 18:30 → 07:00');
  });

  test('acortar y alargar tell what changes', () => {
    expect(line({ op: 'update', workoutId: 'c', patch: { durationMin: 60 }, reason: '' })).toBe("Acortar Tirada larga 1h 30' → 1h · dom 20");
    expect(line({ op: 'update', workoutId: 'a', patch: { durationMin: 50 }, reason: '' })).toBe("Alargar Rodaje de vuelta 35' → 50' · jue 17");
  });

  test('añadir, with its time when it has one', () => {
    const add = (startTime?: string): PlanChange => ({
      op: 'add',
      workout: { date: '2026-12-18', sport: 'swim', title: 'Técnica', durationMin: 45, intensity: 'recovery', ...(startTime ? { startTime } : {}) },
      reason: '',
    });
    expect(line(add())).toBe("Añadir Técnica 45' · vie 18");
    expect(line(add('07:00'))).toBe("Añadir Técnica 45' · vie 18 · 07:00");
  });

  test('cambiar: intensity and rename', () => {
    expect(line({ op: 'update', workoutId: 'a', patch: { intensity: 'recovery' }, reason: '' })).toMatch(/^Cambiar Rodaje de vuelta · jue 17 · /);
    expect(line({ op: 'update', workoutId: 'a', patch: { title: 'Rodaje suave' }, reason: '' })).toBe('Cambiar Rodaje de vuelta → Rodaje suave · jue 17');
  });

  test('a session that is no longer there still reads', () => {
    expect(line({ op: 'delete', workoutId: 'ghost', reason: '' })).toMatch(/^Quitar Entreno que ya no está en tu semana/);
  });
});
