import { describe, expect, test } from '@jest/globals';

import { parseSteps } from '@/data/supabase/parsers';

import { HOME_TABLES } from '../../homeTables';
import { stepLines } from '../../prescription';
import { specToDraft } from '../../sessions';
import { resizedSteps } from '../../stepScale';
import type { WorkoutStep } from '../../types';
import { workoutDraftSchema } from '../../validation';
import { EXERCISES, exerciseById } from '../catalogue';
import { buildTable, tableMinutes, type TableInput } from '../generator';
import { tableDraft, tableForWorkout, tableFromSteps, tableSteps } from '../steps';
import { GYM_GOALS, type ExerciseLog } from '../types';

const base: TableInput = { goal: 'strength', minutes: 45, place: 'gym', equipment: [], level: 'intermediate', today: '2026-12-25' };
const logs: ExerciseLog[] = EXERCISES.filter((e) => e.load).map((e) => ({ id: e.id, workoutId: null, sessionId: 's', date: '2026-12-20', exerciseId: e.id, sets: [{ reps: 6, kg: 12.5 }], targetReps: 6, feel: 'hard', createdAt: '2026-12-20T10:00:00Z' }));
const total = (steps: readonly WorkoutStep[]) => steps.reduce((sum, s) => sum + (s.durationMin ?? 0) * (s.repeat ?? 1), 0);

describe('a table as steps', () => {
  test('adds up to its minutes, is valid and comes back whole', () => {
    for (const goal of GYM_GOALS) {
      for (const minutes of [15, 30, 45, 60]) {
        const table = buildTable({ ...base, goal, minutes, logs });
        const steps = tableSteps(table);
        expect(total(steps)).toBeCloseTo(minutes, 6);
        expect(steps.every((s) => (s.durationMin ?? 0) > 0)).toBe(true);
        expect(tableFromSteps(JSON.parse(JSON.stringify(steps)) as WorkoutStep[], goal, minutes)).toEqual(table);
        const draft = tableDraft(table, '2026-12-28');
        expect(draft).toMatchObject({ date: '2026-12-28', durationMin: minutes, sport: goal === 'mobility' ? 'mobility' : 'strength' });
        expect(workoutDraftSchema.parse(draft).steps).toEqual(steps);
      }
    }
  });

  test('an app without the guided session reads them like any exercise', () => {
    const table = { goal: 'strength' as const, minutes: 10, items: [{ block: 'main' as const, exerciseId: 'back-squat', sets: 4, reps: { min: 4, max: 6 }, sec: null, restSec: 120, kg: 62.5 }] };
    const steps = tableSteps(table);
    expect(steps[0]).toMatchObject({ kind: 'work', note: 'Sentadilla con barra', dose: '4–6', repeat: 4, exercise: 'back-squat', restSec: 120 });
    expect(steps[0]!.cue).toMatch(/^Con 62,5 kg\. /);
    expect(stepLines({ sport: 'strength', intensity: 'tempo', steps })[0]).toMatchObject({ label: 'Sentadilla con barra', amount: '4×4–6' });
  });

  test('the database gives back the exercise and its rest', () => {
    const steps = tableSteps(buildTable(base));
    expect(parseSteps(JSON.parse(JSON.stringify(steps)))).toEqual(steps);
  });
});

describe('tableForWorkout', () => {
  const input: Omit<TableInput, 'minutes'> = { ...base, goal: 'endurance' };
  const planned = (code: 'ST_HEAVY' | 'ST_MAINT' | 'MOB', durationMin: number) => {
    const { sport, intensity, steps = [] } = specToDraft({ code, durationMin, priority: 4 }, '2026-12-28', null);
    return { sport, durationMin, intensity, steps };
  };

  test('a session of the plan without exercises gets a table for its minutes and intensity', () => {
    const heavy = tableForWorkout(planned('ST_HEAVY', 45), input);
    expect(heavy).toMatchObject({ goal: 'strength', minutes: 45 });
    expect(tableForWorkout(planned('ST_MAINT', 30), { ...input, goal: 'strength' })).toMatchObject({ goal: 'endurance', minutes: 30 });
    expect(tableForWorkout(planned('MOB', 20), input)).toMatchObject({ goal: 'mobility', minutes: 20 });
    expect(tableForWorkout(planned('ST_HEAVY', 45), { ...input, goal: 'muscle' }).goal).toBe('muscle');
  });

  test('its own table comes back, with the weights of today', () => {
    const table = buildTable({ ...base, minutes: 45 });
    const { steps = [] } = tableDraft(table, '2026-12-28');
    const workout = { sport: 'strength' as const, durationMin: 45, intensity: 'tempo' as const, steps };
    expect(tableForWorkout(workout, { ...base })).toEqual(table);
    const today = tableForWorkout(workout, { ...base, logs });
    expect(today.items.map((i) => i.exerciseId)).toEqual(table.items.map((i) => i.exerciseId));
    expect(today.items.filter((i) => exerciseById(i.exerciseId)!.load && i.block === 'main').every((i) => i.kg === 12.5)).toBe(true);
  });

  test('an injury or another place changes only what cannot be done', () => {
    const table = buildTable({ ...base, minutes: 45 });
    const workout = { sport: 'strength' as const, durationMin: 45, intensity: 'tempo' as const, steps: tableSteps(table) };
    for (const today of [{ ...base, injured: ['knee' as const] }, { ...base, place: 'home' as const }]) {
      const now = tableForWorkout(workout, today).items.map((i) => exerciseById(i.exerciseId)!);
      if (today.place === 'home') expect(now.every((e) => e.equipment.length === 0)).toBe(true);
      else expect(now.every((e) => !e.stress.includes('knee'))).toBe(true);
    }
  });

  test('a session made shorter gets a table for its new length', () => {
    const table = buildTable({ ...base, minutes: 60 });
    const steps = resizedSteps({ steps: tableSteps(table), durationMin: 60 }, 30);
    // Shortening takes sets away, not whole exercises.
    expect(steps.map((s) => s.exercise)).toEqual(table.items.map((i) => i.exerciseId));
    const short = tableForWorkout({ sport: 'strength', durationMin: 30, intensity: 'tempo', steps }, base);
    expect(short.minutes).toBe(30);
    expect(Math.abs(tableMinutes(short) - 30)).toBeLessThanOrEqual(3);
  });

  test.each(HOME_TABLES.map((t) => [t.title, t] as const))('%s can be guided', (_title, t) => {
    for (const step of t.steps.filter((s) => s.dose)) {
      const exercise = exerciseById(step.exercise ?? '');
      expect([step.note, exercise?.equipment, exercise?.measure]).toEqual([step.note, [], step.dose!.endsWith('"') ? 'time' : 'reps']);
    }
    const table = tableForWorkout(t, { ...input, place: 'home', level: 'beginner' });
    const own = t.steps.flatMap((s) => s.exercise ?? []);
    expect(table.items.filter((i) => i.block === 'main').map((i) => i.exerciseId)).toEqual(own);
    if (t.sport === 'strength') expect(table.items[0]!.block).toBe('warmup');
  });
});
