/** tidyChanges: the same thing said twice becomes one change, without drops or repairs (docs/COACH.md §4.6). */
import assert from 'node:assert/strict';
import test from 'node:test';
import { workout } from '../testing/fakes.ts';
import type { UUID } from '../types.ts';
import type { FlatChange } from './output.ts';
import { toWorkoutSteps } from './prescription.ts';
import { tidyChanges } from './tidy.ts';

const W3: UUID = 'a0000000-0000-4000-8000-000000000003';
const W4: UUID = 'a0000000-0000-4000-8000-000000000004';
const workouts = [
  workout({ id: W3, date: '2026-12-16', sport: 'bike', title: 'Rodillo suave', durationMin: 50, intensity: 'endurance' }),
  workout({ id: W4, date: '2026-12-17', sport: 'run', title: 'Rodaje de vuelta', durationMin: 35 }),
];

const change = (o: Partial<FlatChange>): FlatChange =>
  ({ op: 'move', workoutId: null, reason: 'Motivo', date: null, startTime: null, sport: null, title: null, description: null, durationMin: null, distanceM: null, intensity: null, isKey: null, steps: null, objective: null, keys: null, success: null, planB: null, ...o }) as FlatChange;

test('move + delete of the same id + an equivalent add: only the move stays', () => {
  const out = tidyChanges(
    [
      change({ op: 'move', workoutId: W3, date: '2026-12-18' }),
      change({ op: 'delete', workoutId: W3 }),
      change({ op: 'add', date: '2026-12-18', sport: 'bike', title: 'Rodillo suave', durationMin: 50, intensity: 'endurance' }),
    ],
    workouts,
  );
  assert.equal(out.length, 1);
  assert.equal(out[0].op, 'move');
  assert.equal(out[0].workoutId, W3);
  assert.equal(out[0].date, '2026-12-18');
});

test('delete + an add of the same session on another day is one move; with another change, an update', () => {
  const moved = tidyChanges([change({ op: 'delete', workoutId: W4 }), change({ op: 'add', date: '2026-12-19', sport: 'run', title: 'Rodaje de vuelta', durationMin: 35, intensity: 'endurance' })], workouts);
  assert.deepEqual(moved.map((c) => [c.op, c.workoutId, c.date, c.title, c.durationMin]), [['move', W4, '2026-12-19', null, null]]);
  const updated = tidyChanges([change({ op: 'delete', workoutId: W4 }), change({ op: 'add', date: '2026-12-19', sport: 'run', title: 'Rodaje de vuelta', durationMin: 25, intensity: 'endurance' })], workouts);
  assert.deepEqual(updated.map((c) => [c.op, c.workoutId, c.date, c.durationMin]), [['update', W4, '2026-12-19', 25]]);
});

test('several changes on one id merge into one', () => {
  const out = tidyChanges([change({ op: 'move', workoutId: W4, date: '2026-12-18' }), change({ op: 'update', workoutId: W4, durationMin: 30 })], workouts);
  assert.equal(out.length, 1);
  assert.deepEqual([out[0].op, out[0].date, out[0].durationMin], ['update', '2026-12-18', 30]);
});

test('unrelated changes and adds of other sessions are left alone', () => {
  const input = [change({ op: 'delete', workoutId: W3 }), change({ op: 'add', date: '2026-12-18', sport: 'swim', title: 'Técnica', durationMin: 45, intensity: 'recovery' })];
  assert.deepEqual(tidyChanges(input, workouts), input);
});

test('a shorter exercise table keeps the name and the reps of its exercises', () => {
  const squat = { kind: 'work' as const, durationMin: 1.5, repeat: 4, intensity: 'endurance' as const, note: 'Sentadilla', dose: '12', cue: 'Espalda recta', exercise: 'squat', restSec: 45 };
  const table = workout({ id: W3, sport: 'strength', title: 'Fuerza en casa', durationMin: 10, steps: [{ kind: 'warmup', durationMin: 4 }, squat] });
  const [out] = tidyChanges([change({ op: 'update', workoutId: W3, durationMin: 5 })], [table]);
  assert.deepEqual(toWorkoutSteps(out.steps)?.at(-1), { ...squat, repeat: 2 });
});
