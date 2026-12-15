import assert from 'node:assert/strict';
import test from 'node:test';
import { silentLogger } from '../log.ts';
import { emptyState, fakeStore, fixedNow, OTHER_USER, profile, USER, workout } from '../testing/fakes.ts';
import type { FakeState } from '../testing/fakes.ts';
import type { ToolResult } from './tool.ts';
import { createToolRegistry } from './tools/index.ts';

const registry = createToolRegistry();
const PLANNED_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

async function run(state: FakeState, name: string, args: unknown, userId = USER): Promise<ToolResult> {
  const tool = registry.get(name);
  assert.ok(tool, name);
  return tool.run(args, { userId, store: fakeStore(state), now: fixedNow, logger: silentLogger });
}

const text = (r: ToolResult): string => r.content[0].text;
const data = (r: ToolResult): Record<string, unknown> => r.structuredContent as Record<string, unknown>;

function withWeek(): FakeState {
  const state = emptyState();
  state.workouts.push(workout({ id: PLANNED_ID, date: '2026-10-27', title: 'Series 6x1000', intensity: 'threshold', durationMin: 60 }));
  return state;
}

const moveChange = { op: 'move', workoutId: PLANNED_ID, toDate: '2026-10-30', reason: 'Pádel el martes' };
const base = { week_start: '2026-10-26', summary: 'Muevo las series.', changes: [moveChange] };

test('propose_plan_changes dry_run saves nothing and returns weeks and warnings', async () => {
  const state = withWeek();
  const r = await run(state, 'propose_plan_changes', { ...base, dry_run: true });
  assert.equal(r.isError, undefined, text(r));
  assert.equal(state.proposals.length, 0);
  assert.equal(state.applied.length, 0);
  const out = data(r);
  assert.equal(out.saved, false);
  assert.equal(out.valid, true);
  assert.ok(Array.isArray(out.weeks));
  assert.ok(Array.isArray(out.warnings));
  assert.deepEqual(out.invalidChanges, []);
});

test('propose_plan_changes dry_run reports invalid changes instead of failing', async () => {
  const state = withWeek();
  const bad = { op: 'delete', workoutId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', reason: 'x' };
  const r = await run(state, 'propose_plan_changes', { ...base, changes: [moveChange, bad], dry_run: true });
  assert.equal(r.isError, undefined, text(r));
  const out = data(r);
  assert.equal(out.valid, false);
  assert.equal(out.validChanges, 1);
  assert.equal((out.invalidChanges as { index: number }[])[0].index, 1);
  assert.equal(state.proposals.length, 0);
});

test('propose_plan_changes: a shorter session does not keep the old steps, distance or text', async () => {
  const state = emptyState();
  const steps = [{ kind: 'warmup' as const, durationMin: 15 }, { kind: 'work' as const, durationMin: 70 }];
  state.workouts.push(workout({ id: PLANNED_ID, date: '2026-10-27', sport: 'run', title: 'Tirada larga', description: "1h 25' (unos 15 km) en Z2.", durationMin: 85, distanceM: 15000, steps }));
  const r = await run(state, 'propose_plan_changes', { ...base, changes: [{ op: 'update', workoutId: PLANNED_ID, patch: { durationMin: 60 }, reason: 'Menos tiempo' }] });
  assert.equal(r.isError, undefined, text(r));
  const [change] = state.proposals[0].changes;
  assert.ok(change.op === 'update');
  assert.equal(change.patch.distanceM, 10600);
  assert.equal(change.patch.description, '1h (unos 10,6 km) en Z2.');
  assert.equal(change.patch.steps?.reduce((sum, s) => sum + (s.durationMin ?? 0), 0), 60);
});

test('propose_plan_changes rejects dry_run together with apply_now', async () => {
  const state = withWeek();
  const r = await run(state, 'propose_plan_changes', { ...base, dry_run: true, apply_now: true });
  assert.equal(r.isError, true);
  assert.match(text(r), /dry_run y apply_now/);
  assert.equal(state.proposals.length, 0);
});

test('propose_plan_changes without dry_run still saves and also returns weeks and warnings', async () => {
  const state = withWeek();
  const r = await run(state, 'propose_plan_changes', base);
  assert.equal(r.isError, undefined, text(r));
  assert.equal(state.proposals.length, 1);
  assert.equal(data(r).status, 'pending');
  assert.ok(Array.isArray(data(r).weeks));
  assert.ok(Array.isArray(data(r).warnings));
});

function withChat(): FakeState {
  const state = emptyState();
  state.profiles.push(profile({ id: OTHER_USER }));
  state.proposals.push({ id: 'p1', userId: USER, kind: 'replan', source: 'ai_coach', model: 'test', weekStart: '2026-10-19', summary: 'Quito el rodaje del jueves.', changes: [{ op: 'delete', workoutId: PLANNED_ID, reason: 'x' }], status: 'pending', createdAt: '2026-10-24T08:00:00.000Z' });
  state.coachJobs.push(
    { id: 'j1', userId: USER, message: 'Quítame el rodaje', reply: 'Te propongo quitarlo.', status: 'done', proposalId: 'p1', createdAt: '2026-10-24T08:00:00.000Z' },
    { id: 'j2', userId: USER, message: 'Gracias', reply: 'De nada', status: 'done', proposalId: null, createdAt: '2026-10-24T09:00:00.000Z' },
    { id: 'j3', userId: OTHER_USER, message: 'SECRETO-OTRO', reply: 'SECRETO-OTRO', status: 'done', proposalId: null, createdAt: '2026-10-24T09:30:00.000Z' },
    { id: 'j4', userId: USER, message: 'Muy antiguo', reply: 'x', status: 'done', proposalId: null, createdAt: '2026-10-01T09:00:00.000Z' },
  );
  return state;
}

test('get_coach_conversation returns the athlete\'s recent turns oldest first, with proposal state and no internal ids', async () => {
  const r = await run(withChat(), 'get_coach_conversation', {});
  assert.equal(r.isError, undefined, text(r));
  const turns = data(r).turns as { when: string; athlete: string; proposal?: { summary: string; state: string } }[];
  assert.deepEqual(turns.map((t) => t.athlete), ['Quítame el rodaje', 'Gracias']);
  assert.match(turns[0].when, /10:00$/);
  assert.equal(turns[0].proposal?.state, 'pendiente de aceptar');
  assert.equal(turns[0].proposal?.summary, 'Quito el rodaje del jueves.');
  assert.doesNotMatch(text(r), /"id"|j1|p1/);
});

test('a user never sees another user\'s coach conversation', async () => {
  const mine = await run(withChat(), 'get_coach_conversation', {});
  assert.doesNotMatch(text(mine), /SECRETO-OTRO/);
  const theirs = await run(withChat(), 'get_coach_conversation', {}, OTHER_USER);
  assert.match(text(theirs), /SECRETO-OTRO/);
  assert.doesNotMatch(text(theirs), /Quítame el rodaje/);
});

test('remember_about_athlete adds new facts, reports known ones and never rewrites existing notes', async () => {
  const state = emptyState();
  state.profiles[0] = profile({ coachNotes: 'Mis notas propias\n- Prefiere nadar por la mañana' });
  const r = await run(state, 'remember_about_athlete', { facts: ['prefiere nadar por la mañana.', 'Los martes no puede entrenar por la tarde'] });
  assert.equal(r.isError, undefined, text(r));
  assert.deepEqual(data(r).added, ['Los martes no puede entrenar por la tarde']);
  assert.deepEqual(data(r).known, ['prefiere nadar por la mañana.']);
  assert.equal(state.profiles[0].coachNotes, 'Mis notas propias\n- Prefiere nadar por la mañana\n- Los martes no puede entrenar por la tarde');
});

test('remember_about_athlete validates the facts and only touches the token user\'s notes', async () => {
  const state = emptyState();
  state.profiles.push(profile({ id: OTHER_USER, coachNotes: '- Nota ajena' }));
  assert.equal((await run(state, 'remember_about_athlete', { facts: [] })).isError, true);
  assert.equal((await run(state, 'remember_about_athlete', { facts: ['a', 'b', 'c', 'd'] })).isError, true);
  assert.equal((await run(state, 'remember_about_athlete', { facts: ['x'.repeat(141)] })).isError, true);
  await run(state, 'remember_about_athlete', { facts: ['Duerme poco entre semana'] });
  assert.equal(state.profiles[0].coachNotes, '- Duerme poco entre semana');
  assert.equal(state.profiles[1].coachNotes, '- Nota ajena');
});
