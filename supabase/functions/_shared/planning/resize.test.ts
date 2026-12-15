/** withResizedSessions: a change of length, intensity or sport leaves nothing of the old session behind. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { workout } from '../testing/fakes.ts';
import type { PlanChange, UUID, WorkoutDraft } from '../types.ts';
import { withResizedSessions } from './resize.ts';

const ID: UUID = 'a0000000-0000-4000-8000-000000000001';
const longRun = workout({
  id: ID,
  sport: 'run',
  title: 'Tirada larga',
  description: "1h 25' (unos 15 km) a ritmo cómodo en Z2.",
  durationMin: 85,
  distanceM: 15000,
  tss: 85,
  intensity: 'endurance',
  steps: [
    { kind: 'warmup', durationMin: 10, intensity: 'recovery' },
    { kind: 'work', durationMin: 65, intensity: 'endurance' },
    { kind: 'cooldown', durationMin: 10, intensity: 'recovery' },
  ],
});

const update = (patch: Partial<WorkoutDraft>): PlanChange => ({ op: 'update', workoutId: ID, patch, reason: 'Motivo' });

function patched(patch: Partial<WorkoutDraft>, target = longRun): Partial<WorkoutDraft> {
  const [change] = withResizedSessions([update(patch)], [target]);
  assert.equal(change.op, 'update');
  return change.op === 'update' ? change.patch : {};
}

const minutes = (steps: WorkoutDraft['steps'] = []): number => steps.reduce((sum, s) => sum + (s.durationMin ?? 0) * (s.repeat ?? 1), 0);

test('a shorter session: steps, distance, load and text follow', () => {
  const patch = patched({ durationMin: 60 });
  assert.equal(minutes(patch.steps), 60);
  assert.equal(patch.distanceM, 10600);
  assert.equal(patch.tss, 60);
  assert.equal(patch.description, '1h (unos 10,6 km) a ritmo cómodo en Z2.');
});

test('a longer session grows the same way', () => {
  const patch = patched({ durationMin: 100 });
  assert.equal(minutes(patch.steps), 100);
  assert.equal(patch.distanceM, 17600);
  assert.equal(patch.description, "1h 40' (unos 17,6 km) a ritmo cómodo en Z2.");
});

test('what the author wrote wins', () => {
  const own = { durationMin: 60, distanceM: 12000, description: 'Otra cosa', tss: 70, steps: [{ kind: 'work' as const, durationMin: 60 }] };
  assert.deepEqual(patched(own), own);
});

test('a text that does not start with the old length is left alone', () => {
  const patch = patched({ durationMin: 60 }, { ...longRun, description: 'Por el río, sin mirar el reloj.' });
  assert.equal(patch.description, undefined);
});

test('another intensity without steps drops the old structure and load', () => {
  const patch = patched({ intensity: 'tempo', title: 'Tempo' });
  assert.deepEqual(patch.steps, []);
  assert.equal(patch.tss, null);
  assert.equal(patch.distanceM, undefined);
});

test('another sport drops the distance too', () => {
  const patch = patched({ sport: 'bike', durationMin: 60 });
  assert.deepEqual([patch.steps, patch.distanceM, patch.tss], [[], null, null]);
});

test('a change of day or hour, and the other operations, stay as they are', () => {
  assert.deepEqual(patched({ date: '2026-12-18', startTime: '18:00' }), { date: '2026-12-18', startTime: '18:00' });
  assert.deepEqual(patched({ durationMin: 85, isKey: true }), { durationMin: 85, isKey: true });
  const others: PlanChange[] = [{ op: 'delete', workoutId: ID, reason: 'x' }, { op: 'move', workoutId: ID, toDate: '2026-12-18', reason: 'x' }];
  assert.deepEqual(withResizedSessions(others, [longRun]), others);
});

const sweetSpot = workout({
  id: ID,
  sport: 'bike',
  title: "Bici sweet spot 3×20'",
  description: "3×20' en sweet spot con 5' suaves entre series.",
  durationMin: 105,
  steps: [
    { kind: 'warmup', durationMin: 20 },
    { kind: 'work', durationMin: 20, repeat: 3 },
    { kind: 'recovery', durationMin: 5, repeat: 3 },
    { kind: 'cooldown', durationMin: 10 },
  ],
});

test('a set that loses repetitions is named with the ones left, in the title too', () => {
  const patch = patched({ durationMin: 75 }, sweetSpot);
  assert.equal(patch.steps?.[1]?.repeat, 2);
  assert.equal(patch.title, "Bici sweet spot 2×20'");
  assert.match(patch.description ?? '', /^2×20' en sweet spot/);
});

test('with the author’s own steps the repetitions of the texts are not guessed', () => {
  const patch = patched({ durationMin: 75, steps: [{ kind: 'work', durationMin: 25, repeat: 3 }] }, sweetSpot);
  assert.equal(patch.title, undefined);
  assert.equal(patch.description, undefined);
});
