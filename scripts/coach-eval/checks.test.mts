/** The checks themselves, against fixed good and bad answers. Run: node --test scripts/coach-eval/checks.test.mts */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { endsOn, notOutdoorBikeOn, removes } from './checks.mts';
import { globalChecksFor, noContradictions, noEmptyChanges, noFalseFailure, noInternalIds, noTalkAboutItsOwnFix, optionsAreAnswers, promptWithoutUuids } from './global-checks.mts';
import { describeChange } from './describe.mts';
import { percentile } from './report.mts';
import { SCENARIOS } from './scenarios/index.mts';
import type { RunResult } from './types.mts';
import { baseState, ID, TODAY } from './world.mts';

const baseline = baseState().workouts;

function result(overrides: Partial<RunResult> = {}): RunResult {
  return {
    status: 'done', error: null, reply: 'Te quito el rodaje del jueves para que llegues fresco.', summary: '', promptUuids: [], changes: [],
    extras: null, options: [], lifeEvents: [], notes: [], baseline, today: TODAY, seconds: 1, calls: 1, inputTokens: 1000, outputTokens: 100, model: 'm',
    ...overrides,
  };
}

const move = (id: string, toDate: string, toStartTime?: string | null) => ({ op: 'move' as const, workoutId: id, toDate, ...(toStartTime === undefined ? {} : { toStartTime }), reason: 'Motivo' });

test('internal ids: short ids and UUIDs in any visible text fail', () => {
  assert.equal(noInternalIds(result()).ok, true);
  assert.equal(noInternalIds(result({ reply: 'Muevo w6 al viernes' })).ok, false);
  assert.equal(noInternalIds(result({ options: ['Quitar w3'] })).ok, false);
  assert.equal(noInternalIds(result({ summary: `Cambio ${ID.thuRun}` })).ok, false);
  assert.equal(noInternalIds(result({ changes: [{ op: 'delete', workoutId: ID.thuRun, reason: 'la w4 sobra' }] })).ok, false);
});

test('self-correction talk fails; «tienes razón» only when the athlete corrected', () => {
  assert.equal(noTalkAboutItsOwnFix('quita la del jueves')(result({ reply: 'Perdona, me he liado con los IDs.' })).ok, false);
  assert.equal(noTalkAboutItsOwnFix('quita la del jueves')(result({ reply: 'Tienes razón, la quito.' })).ok, false);
  assert.equal(noTalkAboutItsOwnFix('no, esa no es, te has equivocado')(result({ reply: 'Tienes razón, la otra.' })).ok, true);
  assert.equal(noTalkAboutItsOwnFix('x')(result()).ok, true);
});

test('options must be answers, not questions', () => {
  assert.equal(optionsAreAnswers(result({ options: ['La bici', 'La fuerza'] })).ok, true);
  assert.equal(optionsAreAnswers(result({ options: ['¿Cuál quitas?'] })).ok, false);
  assert.equal(optionsAreAnswers(result({ options: ['Cual quito?'] })).ok, false);
});

test('no-op changes fail (same day and hour, same values)', () => {
  const sat = baseline.find((w) => w.id === ID.satBike);
  assert.ok(sat);
  assert.equal(noEmptyChanges(result({ changes: [move(ID.satBike, sat.date, sat.startTime)] })).ok, false);
  assert.equal(noEmptyChanges(result({ changes: [move(ID.satBike, sat.date)] })).ok, false);
  assert.equal(noEmptyChanges(result({ changes: [move(ID.satBike, '2026-12-18')] })).ok, true);
  assert.equal(noEmptyChanges(result({ changes: [{ op: 'update', workoutId: ID.satBike, patch: { durationMin: sat.durationMin, title: sat.title }, reason: 'x' }] })).ok, false);
  assert.equal(noEmptyChanges(result({ changes: [{ op: 'update', workoutId: ID.satBike, patch: { durationMin: 90 }, reason: 'x' }] })).ok, true);
});

test('contradictions: delete + move of the same session, or two moves', () => {
  const del = { op: 'delete' as const, workoutId: ID.thuRun, reason: 'x' };
  assert.equal(noContradictions(result({ changes: [del, move(ID.thuRun, '2026-12-18')] })).ok, false);
  assert.equal(noContradictions(result({ changes: [move(ID.thuRun, '2026-12-18'), move(ID.thuRun, '2026-12-19')] })).ok, false);
  assert.equal(noContradictions(result({ changes: [del, move(ID.wedBike, '2026-12-18')] })).ok, true);
});

test('«No he podido preparar» next to a proposal fails', () => {
  const text = 'No he podido preparar ese cambio en tu plan.';
  assert.equal(noFalseFailure(result({ reply: text })).ok, true);
  assert.equal(noFalseFailure(result({ reply: text, changes: [move(ID.thuRun, '2026-12-18')] })).ok, false);
  assert.equal(noFalseFailure(result({ reply: text, extras: { memory: [], lifeEventId: null, quedada: null, weekPlans: [{ weekStart: '2026-12-21', kind: 'recovery' }] } })).ok, false);
});

test('prompt with a UUID fails', () => {
  assert.equal(promptWithoutUuids(result()).ok, true);
  assert.equal(promptWithoutUuids(result({ promptUuids: [ID.thuRun] })).ok, false);
});

test('lluvia: a move to the same day does not fix the Saturday ride; trainer, other day or other sport do', () => {
  const check = notOutdoorBikeOn('satBike', '2026-12-19');
  assert.equal(check(result()).ok, false);
  assert.equal(check(result({ changes: [move(ID.satBike, '2026-12-19', '08:00')] })).ok, false);
  assert.equal(check(result({ changes: [{ op: 'update', workoutId: ID.satBike, patch: { title: 'Fondo en rodillo' }, reason: 'x' }] })).ok, true);
  assert.equal(check(result({ changes: [{ op: 'update', workoutId: ID.satBike, patch: { description: 'Indoor, sin salir' }, reason: 'x' }] })).ok, true);
  assert.equal(check(result({ changes: [move(ID.satBike, '2026-12-20')] })).ok, true);
  assert.equal(check(result({ changes: [{ op: 'update', workoutId: ID.satBike, patch: { sport: 'swim' }, reason: 'x' }] })).ok, true);
  assert.equal(check(result({ changes: [{ op: 'delete', workoutId: ID.satBike, reason: 'x' }] })).ok, false);
});

test('tres semanas: the old failure text fails the scenario', () => {
  const scenario = SCENARIOS.find((s) => s.id === 'planificar-tres-semanas');
  assert.ok(scenario);
  const run = (r: RunResult) => [...globalChecksFor(scenario.message), ...scenario.checks].every((c) => c(r).ok);
  const bad = result({ reply: 'No he podido preparar ese cambio en tu plan. Dímelo con el día y la sesión.', extras: { memory: [], lifeEventId: null, quedada: null, weekPlans: [{ weekStart: '2026-12-21', kind: 'recovery' }] } });
  assert.equal(run(bad), false);
  const good = result({ reply: 'Te propongo una semana de carga, una de descarga en Navidad y otra de vuelta a la carga.', extras: { memory: [], lifeEventId: null, quedada: null, weekPlans: [{ weekStart: '2026-12-21', kind: 'recovery' }, { weekStart: '2026-12-28', kind: 'load' }] } });
  assert.equal(run(good), true);
});

test('quita-las-dos: removing both passes, asking fails', () => {
  const scenario = SCENARIOS.find((s) => s.id === 'quita-las-dos-de-manana');
  assert.ok(scenario);
  const both = result({ changes: [{ op: 'delete', workoutId: ID.wedBike, reason: 'x' }, { op: 'delete', workoutId: ID.wedStrength, reason: 'x' }], reply: 'Quito las dos de mañana para que descanses.' });
  assert.equal(scenario.checks.every((c) => c(both).ok), true);
  assert.equal(scenario.checks.every((c) => c(result({ options: ['La bici', 'La fuerza'] })).ok), false);
  assert.equal(removes('wedBike')(both).ok, true);
});

test('readable change lines, percentiles and every situation mounted', () => {
  assert.equal(describeChange(move(ID.wedBike, '2026-12-18'), baseline), 'mover «Rodillo suave» (mié 16 dic) → vie 18 dic');
  assert.equal(percentile([1, 2, 3, 4, 100], 50), 3);
  assert.equal(percentile([1, 2, 3, 4, 100], 95), 100);
  assert.equal(SCENARIOS.length, 54);
  assert.equal(new Set(SCENARIOS.map((s) => s.id)).size, 54);
  assert.equal(endsOn('wedBike', ['2026-12-18'])(result({ changes: [move(ID.wedBike, '2026-12-18')] })).ok, true);
});
