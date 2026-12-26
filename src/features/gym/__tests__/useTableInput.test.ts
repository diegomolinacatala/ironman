import { expect, jest, test } from '@jest/globals';

import { addDays } from '@/domain/dates';
import { memberOf } from '@/domain/gym/generator';
import { GYM_GOALS, type ExerciseLog } from '@/domain/gym/types';
import type { LifeEvent, LifeEventDraft, Workout } from '@/domain/types';
import { makeWorkout } from '@/features/workouts/__tests__/fixtures';

import { defaultGymSettings } from '../settings/gymOptions';
import { askedFor } from '../table/tableModel';
import { tableInputFor } from '../useTableInput';

jest.mock('@/data/queries', () => ({}));

const TODAY = '2026-12-25';
const event = (draft: Partial<LifeEventDraft>): LifeEvent =>
  ({ id: 'e', userId: 'me', title: '', startDate: TODAY, endDate: draft.startDate ?? TODAY, severity: 1, startTime: null, durationMin: null, bodyArea: null, notes: null, createdAt: '', kind: 'other', ...draft }) as LifeEvent;
const athlete = (more: { events?: LifeEvent[]; workouts?: Workout[]; readiness?: Parameters<typeof tableInputFor>[0]['readiness'] } = {}) =>
  tableInputFor({ today: TODAY, profile: undefined, settings: defaultGymSettings(null, 'man'), logs: [], readiness: null, workouts: [], events: [], ...more });

test('an injury of today takes its area out and nobody is pushed; an old one does not count', () => {
  const hurt = athlete({ events: [event({ kind: 'injury', bodyArea: 'knee', endDate: addDays(TODAY, 3) }), event({ kind: 'injury', bodyArea: 'back', startDate: '2026-11-01', endDate: '2026-11-05' })] });
  expect(hurt.input.injured).toEqual(['knee']);
  expect(hurt.unwell).toBe(true);
  // Pádel yesterday is neither.
  expect(athlete({ events: [event({ kind: 'padel', startDate: addDays(TODAY, -1) })] })).toMatchObject({ unwell: false, input: { injured: [] } });
});

test('an overload with a place counts like an injury, as in the planner', () => {
  expect(athlete({ events: [event({ kind: 'overload', bodyArea: 'calf' })] })).toMatchObject({ unwell: true, input: { injured: ['calf'] } });
});

test('ill, in the red or not known: not pushed', () => {
  expect(athlete().unwell).toBe(false);
  expect(athlete({ events: [event({ kind: 'illness' })] }).unwell).toBe(true);
  expect(athlete({ readiness: { level: 'red' } })).toMatchObject({ unwell: true, input: { progress: false } });
  expect(athlete({ readiness: { level: 'amber', illness: { kind: 'possible_illness' } } as never })).toMatchObject({ unwell: true, input: { progress: false } });
  expect(athlete({ readiness: { level: 'green' } })).toMatchObject({ unwell: false, input: { progress: true } });
  expect(tableInputFor({ today: TODAY, profile: undefined, settings: defaultGymSettings(null, 'man'), logs: undefined, readiness: null, workouts: undefined, events: undefined })).toMatchObject({
    unwell: true,
    input: { level: 'beginner', injured: [], logs: [], legsEasy: false },
  });
});

test('a hard run or bike beside it leaves the legs easy; an easy, a skipped or a swim one does not', () => {
  const legs = (w: Partial<Workout>) => athlete({ workouts: [makeWorkout(w)] }).input.legsEasy;
  expect(legs({ sport: 'run', intensity: 'vo2', durationMin: 50 })).toBe(true);
  expect(legs({ sport: 'bike', intensity: 'endurance', durationMin: 60, isKey: true })).toBe(true);
  expect(legs({ sport: 'run', intensity: 'endurance', durationMin: 40, isKey: false })).toBe(false);
  expect(legs({ sport: 'run', intensity: 'vo2', durationMin: 50, status: 'skipped' })).toBe(false);
  expect(legs({ sport: 'swim', intensity: 'vo2', durationMin: 50, isKey: true })).toBe(false);
});

test('told to rest, there is no training and only the reason for it; with less, only its note', () => {
  const note = (...events: LifeEvent[]) => athlete({ events }).restriction;
  const knee = event({ kind: 'injury', bodyArea: 'knee' });
  const chest = event({ kind: 'illness', title: 'Dolor en el pecho' });
  expect(note(chest, knee)).toEqual({ noTraining: true, note: 'Señales cardiacas: nada de entrenar hasta la valoración médica.' });
  expect(note(event({ kind: 'illness', title: 'Fiebre', severity: 2 }))).toEqual({ noTraining: true, note: 'Con fiebre o síntomas por debajo del cuello, descanso total.' });
  expect(note(event({ kind: 'injury', bodyArea: 'back', severity: 3 }))).toEqual({ noTraining: true, note: 'Con una lesión fuerte, hoy descanso. Si no mejora, que la vea un médico o un fisio.' });
  // An elbow takes no exercise out: at least it is said.
  expect(note(event({ kind: 'injury', bodyArea: 'other' }))).toEqual({ noTraining: false, note: 'Lesión (verde): Mantén solo lo que no te duela y baja la intensidad.' });
  // With a place, never another sport on top of a table of strength.
  expect(note(knee)).toEqual({ noTraining: false, note: 'Esta tabla no carga la zona de tu lesión. Si algo te duele, para.' });
  expect(note()).toBeNull();
  expect(note(event({ kind: 'travel' }), event({ kind: 'work' }))).toBeNull();
});

test.each([
  ['back from a fever', { kind: 'illness', title: 'Fiebre', severity: 2, startDate: addDays(TODAY, -4), endDate: addDays(TODAY, -2) }],
  ['back from chest pain', { kind: 'illness', title: 'Dolor en el pecho', startDate: addDays(TODAY, -18), endDate: addDays(TODAY, -16) }],
  ['a cold', { kind: 'illness', title: 'Mocos' }],
] as const)('%s, the table is as easy as the note says, whatever is asked for', (_name, draft) => {
  const squat = (reps: number): ExerciseLog => ({ id: 'l', sessionId: 's', workoutId: null, date: addDays(TODAY, -20), exerciseId: 'back-squat', sets: [{ reps, kg: 100 }], targetReps: reps, feel: 'easy', createdAt: '' });
  const kgOf = (logs: ExerciseLog[], events: LifeEvent[], goal: string) => {
    const { input } = tableInputFor({ today: TODAY, profile: undefined, settings: { ...defaultGymSettings(null, 'man'), goal: 'strength' }, logs, readiness: null, workouts: [], events });
    return memberOf('me', askedFor({ goal }, input)).kg['back-squat'];
  };
  const { input, unwell, restriction } = athlete({ events: [event(draft)] });
  expect(restriction).toMatchObject({ noTraining: false });
  expect(unwell).toBe(true);
  expect(input).toMatchObject({ easy: true, progress: false });
  expect(GYM_GOALS.map((goal) => askedFor({ goal }, input).goal)).toEqual(GYM_GOALS.map((goal) => (goal === 'mobility' ? 'mobility' : 'fit')));
  // The same repetitions as last time weigh a fifth less, and heavy ones even less.
  expect(kgOf([squat(15)], [event(draft)], 'strength')).toBe(80);
  expect(kgOf([squat(6)], [event(draft)], 'strength')).toBeLessThan(80);
  expect(kgOf([squat(6)], [], 'strength')).toBeGreaterThanOrEqual(100);
  expect(input.legsEasy).toBe(true);
});

test('the weights of the first days back stay where they are, and the first normal day does not go over the old one', () => {
  const flu = event({ kind: 'illness', title: 'Gripe', severity: 2, startDate: '2026-12-01', endDate: '2026-12-07' });
  const logs: ExerciseLog[] = [];
  const done = (date: string, reps: number, kg: number) => logs.push({ id: date, sessionId: date, workoutId: null, date, exerciseId: 'back-squat', sets: [{ reps, kg }], targetReps: reps, feel: 'ok', createdAt: date });
  const kgOn = (today: string) => {
    const { input } = tableInputFor({ today, profile: undefined, settings: { ...defaultGymSettings(null, 'man'), goal: 'strength' }, logs, readiness: null, workouts: [], events: [flu] });
    return memberOf('me', input).kg['back-squat']!;
  };
  done('2026-11-29', 6, 100);
  const first = kgOn('2026-12-09');
  expect(first).toBeLessThan(80);
  for (const today of ['2026-12-09', '2026-12-11', '2026-12-13', '2026-12-15']) {
    expect(kgOn(today)).toBe(first);
    done(today, 15, first);
  }
  expect(kgOn('2026-12-17')).toBe(100);
});

test('a sore back lowers the load too: the planner takes strength out for it', () => {
  for (const severity of [1, 2] as const) expect(athlete({ events: [event({ kind: 'injury', bodyArea: 'back', severity })] }).input).toMatchObject({ easy: true, goal: 'fit', progress: false });
  expect(athlete({ events: [event({ kind: 'injury', bodyArea: 'shoulder', severity: 2 })] }).input).toMatchObject({ easy: false });
});

test('a pain with no exercise of its own to take out lowers the load, as its note says', () => {
  expect(athlete({ events: [event({ kind: 'injury', bodyArea: 'other', severity: 2 })] }).input).toMatchObject({ easy: true, progress: false });
});
