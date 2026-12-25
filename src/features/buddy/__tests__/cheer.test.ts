import { describe, expect, test } from '@jest/globals';

import { addDays } from '@/domain/dates';
import type { Race, Workout } from '@/domain/types';
import { makeWorkout } from '@/features/workouts/__tests__/fixtures';

import { cheerFor, type CheerInput } from '../cheer';

const TODAY = '2026-10-27';
const race = (date: string): Race => ({ id: 'r1', userId: 'me', name: 'Triatlón de Valencia', date, distance: 'half', priority: 'A', location: null, goal: null, notes: null, createdAt: '' });
const say = (patch: Partial<CheerInput>) => cheerFor({ today: TODAY, workouts: [], race: null, thresholds: null, takeItEasy: false, ...patch });
const hard = makeWorkout({ id: 'h', date: TODAY, intensity: 'threshold', durationMin: 60 });
const easy = makeWorkout({ id: 'e', date: TODAY, intensity: 'recovery', durationMin: 30 });
const done = (completed: Workout['completed']) => makeWorkout({ id: 'd', date: TODAY, intensity: 'endurance', durationMin: 60, status: 'completed', completed });

describe('cheerFor', () => {
  test('a hard session today; never when ill, injured or tired', () => {
    expect(say({ workouts: [hard] })?.key).toBe(`hard:${TODAY}:h`);
    expect(say({ workouts: [hard], takeItEasy: true })).toBeNull();
  });

  test('injured, ill or with symptoms it says nothing, not even on race day; a red day alone keeps the race lines', () => {
    expect(say({ race: race(TODAY), takeItEasy: true, unwell: true })).toBeNull();
    expect(say({ race: race(addDays(TODAY, 1)), takeItEasy: true, unwell: true })).toBeNull();
    expect(say({ race: race(TODAY), takeItEasy: true })?.key).toMatch(/^race:/);
  });

  test('congratulates a session done as planned, not one without data or cut short', () => {
    expect(say({ workouts: [done({ durationMin: 60, rpe: 4 }), hard] })?.key).toBe('great:d');
    expect(say({ workouts: [done({ durationMin: 60 })] })).toBeNull();
    expect(say({ workouts: [done({ durationMin: 30, rpe: 4 })] })).toBeNull();
  });

  test('the day before and race day, with the phrase chosen in the preparation', () => {
    expect(say({ race: race(addDays(TODAY, 1)), workouts: [hard] })?.text).toBe('Mañana, Valencia. El trabajo ya está hecho.');
    expect(say({ race: race(TODAY) })?.text).toBe('Hoy es el día. Confía en lo que has entrenado.');
    expect(say({ race: race(TODAY), phrases: { [`r1:${TODAY}`]: 'Paso a paso' } })?.text).toBe('Hoy es el día. Paso a paso.');
  });

  test('on ordinary days, only now and then: two a week', () => {
    const days = Array.from({ length: 28 }, (_, i) => addDays(TODAY, i));
    expect(days.filter((today) => say({ today, workouts: [easy] })).length).toBe(8);
    expect(days.flatMap((today) => say({ today })?.text ?? [])).toContain('Descansar también es entrenar.');
  });
});
