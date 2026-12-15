import assert from 'node:assert/strict';
import test from 'node:test';
import { workout } from '../testing/fakes.ts';
import type { PlanChange } from '../types.ts';
import { checkChanges, planChangeSchema, planChangesSchema, proposalKindFor, withSource } from './changes.ts';

const planned = workout({ id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', date: '2026-10-27', title: 'Series' });
const done = workout({ id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', date: '2026-10-26', status: 'completed', title: 'Natación' });
const ctx = { weekStart: '2026-10-26', today: '2026-10-27', workouts: [planned, done] };

const add = (date: string): PlanChange => ({
  op: 'add',
  workout: { date, sport: 'bike', title: 'Bici Z2', durationMin: 90, intensity: 'endurance' },
  reason: 'Volumen aeróbico',
});

test('planChangeSchema accepts the camelCase PlanChange contract', () => {
  const r = planChangesSchema.parse([
    add('2026-10-28'),
    { op: 'move', workoutId: planned.id, toDate: '2026-10-29', toStartTime: null, reason: 'Clase' },
    { op: 'update', workoutId: planned.id, patch: { durationMin: 40 }, reason: 'Fatiga' },
    { op: 'delete', workoutId: planned.id, reason: 'Pádel' },
  ]);
  assert.equal(r.ok, true);
});

test('planChangeSchema rejects bad shapes with actionable paths', () => {
  const bad = planChangeSchema.parse({ op: 'add', workout: { date: '2026-10-28', sport: 'yoga', title: 'X', durationMin: 30, intensity: 'endurance' }, reason: 'r' }, 'changes[0]');
  assert.ok(!bad.ok && bad.error.startsWith('changes[0].workout.sport'));
  const tooLong = planChangeSchema.parse({ op: 'add', workout: { date: '2026-10-28', sport: 'run', title: 'X', durationMin: 800, intensity: 'endurance' }, reason: 'r' });
  assert.equal(tooLong.ok, false);
  const noReason = planChangeSchema.parse({ op: 'delete', workoutId: planned.id });
  assert.equal(noReason.ok, false);
  const badId = planChangeSchema.parse({ op: 'delete', workoutId: 's_81', reason: 'x' });
  assert.equal(badId.ok, false);
  const source = planChangeSchema.parse({ op: 'add', workout: { date: '2026-10-28', sport: 'run', title: 'X', durationMin: 30, intensity: 'endurance', source: 'manual' }, reason: 'r' });
  assert.equal(source.ok, false, 'source is set by the server, not by Claude');
});

test('checkChanges enforces window, past dates, ownership and planned status', () => {
  const { valid, issues } = checkChanges(
    [
      add('2026-10-28'),
      add('2026-11-09'),
      add('2026-10-26'),
      { op: 'move', workoutId: done.id, toDate: '2026-10-28', reason: 'x' },
      { op: 'delete', workoutId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', reason: 'x' },
      { op: 'update', workoutId: planned.id, patch: {}, reason: 'x' },
      { op: 'delete', workoutId: planned.id, reason: 'x' },
      { op: 'update', workoutId: planned.id, patch: { title: 'Y' }, reason: 'x' },
      add('2026-02-30'),
    ],
    ctx,
  );
  assert.equal(valid.length, 2);
  assert.deepEqual(issues.map((i) => i.index), [1, 2, 3, 4, 5, 7, 8]);
  assert.match(issues[0].error, /fuera de la ventana/);
  assert.match(issues[1].error, /ya ha pasado/);
  assert.match(issues[2].error, /completado/);
  assert.match(issues[3].error, /no existe/);
  assert.match(issues[4].error, /patch vacío/);
  assert.match(issues[5].error, /ya se elimina/);
  assert.match(issues[6].error, /no existe/);
});

test('withSource stamps added workouts immutably and proposalKindFor derives the kind', () => {
  const input = [add('2026-10-28')];
  const out = withSource(input, 'claude');
  assert.equal(out[0].op === 'add' && out[0].workout.source, 'claude');
  assert.equal(input[0].op === 'add' && input[0].workout.source, undefined);
  assert.equal(proposalKindFor(out), 'generate_week');
  assert.equal(proposalKindFor([...out, { op: 'delete', workoutId: planned.id, reason: 'x' }]), 'replan');
});

// ---------------------------------------------------------------------------
// «no cambia nada»
// ---------------------------------------------------------------------------

const timed = workout({ id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', date: '2026-10-29', startTime: '08:00', title: 'Rodaje', durationMin: 50, intensity: 'endurance' });
const noOpCtx = { weekStart: '2026-10-26', today: '2026-10-27', workouts: [planned, done, timed] };

test('a move to the same day and time changes nothing and says how the session is now', () => {
  const { valid, issues } = checkChanges([{ op: 'move', workoutId: timed.id, toDate: '2026-10-29', toStartTime: '08:00', reason: 'x' }], noOpCtx);
  assert.equal(valid.length, 0);
  assert.match(issues[0].error, /no cambia nada/);
  assert.match(issues[0].error, /ya está el 2026-10-29 a las 08:00/);
  assert.match(issues[0].error, /Rodaje/);
});

test('a move without a time to the same day (time kept) also changes nothing', () => {
  const { issues } = checkChanges([{ op: 'move', workoutId: timed.id, toDate: '2026-10-29', reason: 'x' }], noOpCtx);
  assert.match(issues[0].error, /no cambia nada/);
});

test('a move that changes only the time, or only the day, is valid', () => {
  const { valid, issues } = checkChanges(
    [
      { op: 'move', workoutId: timed.id, toDate: '2026-10-29', toStartTime: '09:00', reason: 'x' },
      { op: 'move', workoutId: planned.id, toDate: '2026-10-28', reason: 'x' },
    ],
    noOpCtx,
  );
  assert.deepEqual(issues, []);
  assert.equal(valid.length, 2);
});

test('an untimed session moved to the same day with no time says «sin hora»', () => {
  const untimed = workout({ id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', date: '2026-10-27', startTime: null, title: 'Libre' });
  const { issues } = checkChanges([{ op: 'move', workoutId: untimed.id, toDate: '2026-10-27', toStartTime: null, reason: 'x' }], { ...noOpCtx, workouts: [untimed] });
  assert.match(issues[0].error, /ya está el 2026-10-27 sin hora/);
});

test('an update whose fields already hold those values changes nothing; one different field is enough', () => {
  const same = checkChanges([{ op: 'update', workoutId: timed.id, patch: { durationMin: 50, title: 'Rodaje', intensity: 'endurance', startTime: '08:00' }, reason: 'x' }], noOpCtx);
  assert.match(same.issues[0].error, /no cambia nada/);
  assert.match(same.issues[0].error, /ya está el 2026-10-29 a las 08:00/);
  const differs = checkChanges([{ op: 'update', workoutId: timed.id, patch: { durationMin: 50, title: 'Rodaje largo' }, reason: 'x' }], noOpCtx);
  assert.deepEqual(differs.issues, []);
});

test('a chain on one id compares with the state after the earlier changes', () => {
  const { valid, issues } = checkChanges(
    [
      { op: 'move', workoutId: timed.id, toDate: '2026-10-30', toStartTime: '07:00', reason: 'x' },
      { op: 'move', workoutId: timed.id, toDate: '2026-10-30', toStartTime: '07:00', reason: 'x' }, // now a no-op
      { op: 'move', workoutId: timed.id, toDate: '2026-10-29', toStartTime: '08:00', reason: 'x' }, // back to the original: valid after the first
    ],
    noOpCtx,
  );
  assert.deepEqual(issues.map((i) => i.index), [1]);
  assert.match(issues[0].error, /ya está el 2026-10-30 a las 07:00/);
  assert.equal(valid.length, 2);
});

test('a chain update then update compares with the updated session', () => {
  const { issues } = checkChanges(
    [
      { op: 'update', workoutId: timed.id, patch: { durationMin: 30 }, reason: 'x' },
      { op: 'update', workoutId: timed.id, patch: { durationMin: 30 }, reason: 'x' },
    ],
    noOpCtx,
  );
  assert.deepEqual(issues.map((i) => i.index), [1]);
  assert.match(issues[0].error, /30 min/);
});

test('a busy check on a chained move uses the session as the earlier change left it', () => {
  const busyCtx = { ...noOpCtx, busy: [{ date: '2026-10-30', start: '07:30', end: '09:00' }] };
  const { issues } = checkChanges(
    [
      { op: 'move', workoutId: timed.id, toDate: '2026-10-30', toStartTime: '12:00', reason: 'x' },
      { op: 'update', workoutId: timed.id, patch: { startTime: '07:45' }, reason: 'x' },
    ],
    busyCtx,
  );
  assert.deepEqual(issues.map((i) => i.index), [1]);
  assert.match(issues[0].error, /choca con una franja ocupada/);
});
