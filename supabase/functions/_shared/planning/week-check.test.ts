import assert from 'node:assert/strict';
import test from 'node:test';
import type { PlanChange, Workout } from '../types.ts';
import { emptyState, fakeStore, FRIEND, profile, USER, workout } from '../testing/fakes.ts';
import type { LocalNow } from './agenda.ts';
import { buildPlanningContext } from './context.ts';
import type { PlanningContext } from './context.ts';
import { applyChangesTo, checkPlan } from './week-check.ts';
import type { PlanWarning, PlanWarningCode } from './week-check.ts';

const NOW_UTC = new Date('2026-12-15T15:01:00.000Z'); // Tuesday 15 Dec, 16:01 in Madrid
const NOW: LocalNow = { date: '2026-12-15', time: '16:01' };
const JOINT = '44444444-4444-4444-8444-444444444444';

/** A context for the week of Monday 14 Dec with the volume figures the tests need. */
async function contextOf(over: { target?: number | null; runCap?: number | null; maxDays?: number } = {}): Promise<PlanningContext> {
  const state = emptyState();
  state.profiles = [profile()];
  state.busy.push({ id: 'b1', userId: USER, start: '2026-12-16T08:00:00.000Z', end: '2026-12-16T09:30:00.000Z', title: 'Reunión secreta' }); // Wed 09:00-10:30
  state.joint.push({
    id: JOINT,
    organizerId: FRIEND,
    sport: 'run',
    date: '2026-12-17',
    startTime: '19:00',
    durationMin: 60,
    intensity: 'endurance',
    title: 'Rodaje con Álex',
    location: null,
    status: 'confirmed',
    participants: [
      { userId: FRIEND, displayName: 'Álex', status: 'accepted', workoutId: null },
      { userId: USER, displayName: 'Diego', status: 'accepted', workoutId: 'w-thu-joint' },
    ],
  });
  const ctx = await buildPlanningContext(fakeStore(state), { userId: USER, now: NOW_UTC, detail: 'concise', includeNextWeek: true });
  return {
    ...ctx,
    phase: {
      ...ctx.phase,
      targetMinutes: over.target === undefined ? 300 : over.target,
      runMaxMinutes: over.runCap === undefined ? null : over.runCap,
      maxDays: over.maxDays ?? null,
    },
  };
}

const w = (id: string, over: Partial<Workout> = {}): Workout => workout({ id, startTime: null, sport: 'bike', durationMin: 50, ...over });

/** The week the real case came from, as the athlete has it on Tuesday 15 Dec. */
function week(): Workout[] {
  return [
    w('w-mon', { date: '2026-12-14', sport: 'run', title: 'Rodaje lunes', status: 'completed', durationMin: 40, completed: { durationMin: 40, rpe: 4 } }),
    w('w-tue', { date: '2026-12-15', sport: 'swim', title: 'Técnica', startTime: '18:30', durationMin: 45 }),
    w('w-wed', { date: '2026-12-16', sport: 'bike', title: 'Rodillo suave', durationMin: 50 }),
    w('w-thu-own', { date: '2026-12-17', sport: 'run', title: 'Rodaje de vuelta', durationMin: 35 }),
    w('w-thu-joint', { date: '2026-12-17', sport: 'run', title: 'Rodaje con Álex', startTime: '19:00', durationMin: 60, jointSessionId: JOINT, source: 'joint' }),
  ];
}

const codes = (warnings: readonly PlanWarning[]): PlanWarningCode[] => warnings.map((x) => x.code);
const only = (warnings: readonly PlanWarning[], code: PlanWarningCode): PlanWarning => {
  const found = warnings.filter((x) => x.code === code);
  assert.equal(found.length, 1, `expected one ${code}, got ${JSON.stringify(codes(warnings))}`);
  return found[0];
};

const del = (workoutId: string): PlanChange => ({ op: 'delete', workoutId, reason: 'Pedido' });
const move = (workoutId: string, toDate: string, toStartTime?: string | null): PlanChange =>
  toStartTime === undefined ? { op: 'move', workoutId, toDate, reason: 'Pedido' } : { op: 'move', workoutId, toDate, toStartTime, reason: 'Pedido' };
const add = (date: string, over: Partial<Extract<PlanChange, { op: 'add' }>['workout']> = {}): PlanChange => ({
  op: 'add',
  workout: { date, sport: 'bike', title: 'Nuevo', durationMin: 50, intensity: 'endurance', ...over },
  reason: 'Pedido',
});

// ---------------------------------------------------------------------------
// applyChangesTo
// ---------------------------------------------------------------------------

test('applyChangesTo: delete, move, update and add, in order, without touching the input', () => {
  const before = Object.freeze(week().map((x) => Object.freeze(x)));
  const after = applyChangesTo(before, [
    del('w-thu-own'),
    move('w-wed', '2026-12-18', '07:00'),
    { op: 'update', workoutId: 'w-tue', patch: { title: 'Técnica larga', durationMin: 60 }, reason: 'Más' },
    add('2026-12-19', { title: 'Tirada', sport: 'run', durationMin: 90 }),
  ]);
  assert.equal(before.length, 5, 'the input is untouched');
  assert.equal(after.length, 5);
  assert.ok(!after.some((x) => x.id === 'w-thu-own'));
  const moved = after.find((x) => x.id === 'w-wed');
  assert.equal(moved?.date, '2026-12-18');
  assert.equal(moved?.startTime, '07:00');
  const updated = after.find((x) => x.id === 'w-tue');
  assert.equal(updated?.title, 'Técnica larga');
  assert.equal(updated?.durationMin, 60);
  const added = after.find((x) => x.title === 'Tirada');
  assert.equal(added?.status, 'planned');
  assert.equal(added?.sport, 'run');
  assert.equal(added?.jointSessionId, null);
});

test('applyChangesTo: a move without toStartTime keeps the time, with null it clears it', () => {
  const list = [w('a', { date: '2026-12-16', startTime: '07:00' })];
  assert.equal(applyChangesTo(list, [move('a', '2026-12-17')])[0].startTime, '07:00');
  assert.equal(applyChangesTo(list, [move('a', '2026-12-17', null)])[0].startTime, null);
});

test('applyChangesTo: completed and skipped sessions are never touched; unknown ids are ignored', () => {
  const list = [w('done', { status: 'completed', completed: { durationMin: 50 } }), w('skip', { status: 'skipped' })];
  const after = applyChangesTo(list, [del('done'), move('skip', '2026-12-20'), del('ghost')]);
  assert.deepEqual(
    after.map((x) => [x.id, x.date, x.status]),
    list.map((x) => [x.id, x.date, x.status]),
  );
});

test('applyChangesTo: a session deleted by an earlier change cannot be moved afterwards', () => {
  const after = applyChangesTo([w('a')], [del('a'), move('a', '2026-12-20')]);
  assert.deepEqual(after, []);
});

// ---------------------------------------------------------------------------
// checkPlan: only what the changes make worse
// ---------------------------------------------------------------------------

test('the real case: deleting the own run for the quedada leaves nothing to warn about', async () => {
  const check = checkPlan(week(), [del('w-thu-own')], await contextOf(), NOW);
  assert.deepEqual(check.warnings, []);
  assert.equal(check.after.length, 4);
});

test('a problem that was already there is not the proposal\'s fault', async () => {
  // The own run and the quedada run already share Thursday; a change on Wednesday does not add a warning.
  const check = checkPlan(week(), [move('w-wed', '2026-12-18')], await contextOf(), NOW);
  assert.deepEqual(check.warnings, []);
});

test('duplicate_session: the same sport the same day with a similar length (own run + quedada run)', async () => {
  const base = week().filter((x) => x.id !== 'w-thu-own');
  const check = checkPlan(base, [add('2026-12-17', { sport: 'run', title: 'Rodaje suave', durationMin: 35 })], await contextOf(), NOW);
  const warning = only(check.warnings, 'duplicate_session');
  assert.equal(warning.severity, 'fix');
  assert.equal(warning.date, '2026-12-17');
  assert.match(warning.text, /pasado mañana/i);
  assert.match(warning.text, /Rodaje con Álex/);
  assert.match(warning.text, /Rodaje suave/);
});

test('duplicate_session: an own session of the same sport next to a quedada is a duplicate whatever its length', async () => {
  const base = week().filter((x) => x.id !== 'w-thu-own');
  const check = checkPlan(base, [add('2026-12-17', { sport: 'run', title: 'Trote', durationMin: 15 })], await contextOf(), NOW);
  assert.deepEqual(codes(check.warnings), ['duplicate_session']);
});

test('same_sport_twice: the same sport twice with very different lengths is only a note', async () => {
  const check = checkPlan(week(), [add('2026-12-15', { sport: 'swim', title: 'Series cortas', durationMin: 20 })], await contextOf(), NOW);
  const warning = only(check.warnings, 'same_sport_twice');
  assert.equal(warning.severity, 'note');
  assert.match(warning.text, /Hoy/);
});

test('different sports on the same day raise nothing', async () => {
  const check = checkPlan(week(), [add('2026-12-16', { sport: 'swim', title: 'Natación', durationMin: 40 })], await contextOf(), NOW);
  assert.deepEqual(check.warnings, []);
});

test('rest does not count as a session', async () => {
  const base = [...week(), w('w-rest', { date: '2026-12-18', sport: 'rest', durationMin: 0, title: 'Descanso' })];
  const check = checkPlan(base, [add('2026-12-18', { sport: 'rest', title: 'Descanso 2', durationMin: 0 })], await contextOf(), NOW);
  assert.deepEqual(check.warnings, []);
});

test('session_overlap: two timed sessions of different sports at the same time', async () => {
  const check = checkPlan(week(), [add('2026-12-15', { sport: 'strength', title: 'Fuerza', startTime: '18:45', durationMin: 30 })], await contextOf(), NOW);
  const warning = only(check.warnings, 'session_overlap');
  assert.equal(warning.severity, 'fix');
  assert.match(warning.text, /Técnica/);
  assert.match(warning.text, /Fuerza/);
});

test('busy_clash: a timed session over a busy block of the calendar (hours only, no titles)', async () => {
  const check = checkPlan(week(), [move('w-wed', '2026-12-16', '09:30')], await contextOf(), NOW);
  const warning = only(check.warnings, 'busy_clash');
  assert.equal(warning.severity, 'fix');
  assert.equal(warning.date, '2026-12-16');
  assert.match(warning.text, /09:30/);
  assert.match(warning.text, /09:00/);
  assert.match(warning.text, /10:30/);
  assert.ok(!warning.text.includes('secreta'));
});

test('busy_clash: an untimed session, or one clear of the block, is fine', async () => {
  const ctx = await contextOf();
  assert.deepEqual(checkPlan(week(), [move('w-wed', '2026-12-16', '11:00')], ctx, NOW).warnings, []);
  assert.deepEqual(checkPlan(week(), [move('w-wed', '2026-12-16', null)], ctx, NOW).warnings, []);
});

test('busy_clash: a clash that was already there is not reported again', async () => {
  const base = week().map((x) => (x.id === 'w-wed' ? { ...x, startTime: '09:30' } : x));
  const check = checkPlan(base, [move('w-tue', '2026-12-18')], await contextOf(), NOW);
  assert.deepEqual(check.warnings, []);
});

// ---------------------------------------------------------------------------
// Hard days
// ---------------------------------------------------------------------------

const hard = (date: string, id: string, over: Partial<Workout> = {}): Workout =>
  w(id, { date, sport: 'bike', intensity: 'threshold', durationMin: 60, title: `Series ${id}`, ...over });

test('hard_days_in_a_row: a hard session next to another hard day', async () => {
  const base = [hard('2026-12-18', 'fri')];
  const check = checkPlan(base, [add('2026-12-17', { sport: 'run', intensity: 'threshold', title: 'Umbral' })], await contextOf(), NOW);
  const warning = only(check.warnings, 'hard_days_in_a_row');
  assert.equal(warning.severity, 'fix');
  assert.equal(warning.date, '2026-12-18');
  assert.match(warning.text, /pasado mañana/i);
  assert.match(warning.text, /viernes/);
});

test('hard_days_in_a_row: already consecutive before the change, nothing to report', async () => {
  const base = [hard('2026-12-17', 'thu'), hard('2026-12-18', 'fri')];
  assert.deepEqual(checkPlan(base, [add('2026-12-20', { title: 'Suave' })], await contextOf(), NOW).warnings, []);
});

test('hard_days_in_a_row: a hard Saturday and Sunday (the big weekend) is only a note', async () => {
  const base = [hard('2026-12-19', 'sat')];
  const check = checkPlan(base, [add('2026-12-20', { sport: 'run', intensity: 'threshold', title: 'Umbral' })], await contextOf(), NOW);
  assert.equal(only(check.warnings, 'hard_days_in_a_row').severity, 'note');
});

test('hard_days_in_a_row: yesterday counts, but days that are already past are not reported', async () => {
  const base = [hard('2026-12-14', 'mon', { status: 'completed', completed: { durationMin: 60, rpe: 8 } })];
  const tuesdayHard = checkPlan(base, [add('2026-12-15', { sport: 'run', intensity: 'vo2', title: 'Series' })], await contextOf(), NOW);
  assert.equal(only(tuesdayHard.warnings, 'hard_days_in_a_row').date, '2026-12-15');
});

test('two_hard_same_day', async () => {
  const base = [hard('2026-12-18', 'fri')];
  const check = checkPlan(base, [add('2026-12-18', { sport: 'run', intensity: 'vo2', title: 'Series de carrera' })], await contextOf(), NOW);
  const warning = only(check.warnings, 'two_hard_same_day');
  assert.equal(warning.severity, 'fix');
  assert.match(warning.text, /el viernes/i);
});

test('a skipped hard session does not make a hard day', async () => {
  const base = [hard('2026-12-17', 'thu', { status: 'skipped' })];
  const check = checkPlan(base, [add('2026-12-18', { sport: 'run', intensity: 'threshold', title: 'Umbral' })], await contextOf(), NOW);
  assert.deepEqual(check.warnings, []);
});

// ---------------------------------------------------------------------------
// Quedadas and key sessions
// ---------------------------------------------------------------------------

test('quedada_touched: moving, deleting or editing a session linked to a quedada', async () => {
  const ctx = await contextOf();
  for (const change of [
    move('w-thu-joint', '2026-12-18'),
    del('w-thu-joint'),
    { op: 'update', workoutId: 'w-thu-joint', patch: { durationMin: 45 }, reason: 'Corto' } as PlanChange,
  ]) {
    const warning = only(checkPlan(week(), [change], ctx, NOW).warnings, 'quedada_touched');
    assert.equal(warning.severity, 'note');
    assert.equal(warning.date, '2026-12-17');
    assert.match(warning.text, /Álex/);
    assert.match(warning.text, /Rodaje con Álex/);
  }
});

test('quedada_touched: reported even when it was the athlete who asked (it is about the other person)', async () => {
  const check = checkPlan(week(), [del('w-thu-joint')], await contextOf(), NOW);
  assert.ok(codes(check.warnings).includes('quedada_touched'));
});

test('key_session_removed: deleting a key session', async () => {
  const base = [...week(), w('w-key', { date: '2026-12-19', sport: 'bike', title: 'Fondo', durationMin: 120, isKey: true })];
  const warning = only(checkPlan(base, [del('w-key')], await contextOf(), NOW).warnings, 'key_session_removed');
  assert.equal(warning.severity, 'note');
  assert.match(warning.text, /Fondo/);
  assert.match(warning.text, /sábado/);
});

test('key_session_removed: moving a key session is not removing it', async () => {
  const base = [...week(), w('w-key', { date: '2026-12-19', title: 'Fondo', durationMin: 120, isKey: true })];
  assert.ok(!codes(checkPlan(base, [move('w-key', '2026-12-20')], await contextOf(), NOW).warnings).includes('key_session_removed'));
});

// ---------------------------------------------------------------------------
// Weekly volume
// ---------------------------------------------------------------------------

test('weeks: minutes before and after, with the target of the week', async () => {
  const check = checkPlan(week(), [del('w-thu-own'), add('2026-12-19', { durationMin: 100 })], await contextOf({ target: 400 }), NOW);
  const current = check.weeks.find((x) => x.weekStart === '2026-12-14');
  assert.deepEqual(current, { weekStart: '2026-12-14', beforeMin: 40 + 45 + 50 + 35 + 60, afterMin: 40 + 45 + 50 + 60 + 100, targetMin: 400 });
});

test('weeks: a move across the week boundary changes both weeks', async () => {
  const ctx = await contextOf();
  const check = checkPlan(week(), [move('w-wed', '2026-12-21')], ctx, NOW);
  const next = check.weeks.find((x) => x.weekStart === '2026-12-21');
  assert.equal(next?.beforeMin, 0);
  assert.equal(next?.afterMin, 50);
  assert.equal(typeof next?.targetMin, 'number', 'the target of next week comes from the season');
});

test('over_target: more than 10 % over the target of the week', async () => {
  const ctx = await contextOf({ target: 300 }); // before 230
  assert.deepEqual(codes(checkPlan(week(), [add('2026-12-19', { durationMin: 100 })], ctx, NOW).warnings), []); // 330 = 110 %
  const warning = only(checkPlan(week(), [add('2026-12-19', { durationMin: 101 })], ctx, NOW).warnings, 'over_target');
  assert.equal(warning.severity, 'fix');
  assert.equal(warning.date, null);
  assert.match(warning.text, /de 3 h 50 a 5 h 31/);
  assert.match(warning.text, /objetivo de 5 h\b/);
});

test('over_target: a week already over that the changes do not enlarge is not reported', async () => {
  const ctx = await contextOf({ target: 200 }); // before 230, already over
  assert.deepEqual(checkPlan(week(), [del('w-wed')], ctx, NOW).warnings, []);
});

test('under_target: under 70 % of the target and the changes remove more than 45 minutes', async () => {
  const ctx = await contextOf({ target: 300 }); // before 230
  const warning = only(checkPlan(week(), [del('w-wed'), del('w-tue')], ctx, NOW).warnings, 'under_target'); // 135 = 45 %
  assert.equal(warning.severity, 'note');
  assert.deepEqual(codes(checkPlan(week(), [del('w-thu-own')], ctx, NOW).warnings), [], '195 = 65 % but only 35 minutes are removed');
});

test('under_target: still under 70 % but removing 45 minutes or less says nothing', async () => {
  const ctx = await contextOf({ target: 400 }); // before 230 = 57 %
  assert.deepEqual(checkPlan(week(), [del('w-tue')], ctx, NOW).warnings, [], 'only 45 minutes are removed');
});

test('no target (null): no over/under warnings', async () => {
  const ctx = await contextOf({ target: null });
  const check = checkPlan(week(), [add('2026-12-19', { durationMin: 400 })], ctx, NOW);
  assert.ok(!codes(check.warnings).includes('over_target'));
  assert.equal(check.weeks.find((x) => x.weekStart === '2026-12-14')?.targetMin, null);
});

test('run_cap: the run minutes of the week go over the cap', async () => {
  const ctx = await contextOf({ runCap: 150, target: null }); // runs now: 40 + 35 + 60 = 135
  assert.deepEqual(checkPlan(week(), [add('2026-12-19', { sport: 'run', durationMin: 15 })], ctx, NOW).warnings.filter((x) => x.code === 'run_cap'), []);
  const warning = only(checkPlan(week(), [add('2026-12-19', { sport: 'run', durationMin: 40, title: 'Tirada' })], ctx, NOW).warnings, 'run_cap');
  assert.equal(warning.severity, 'fix');
  assert.match(warning.text, /de 2 h 15 a 2 h 55/);
  assert.match(warning.text, /tope de 2 h 30/);
  assert.match(warning.text, /sobran 25'/);
});

test('run_cap: the run leg of a brick counts; null cap means no check; shrinking an over-cap week is fine', async () => {
  const ctx = await contextOf({ runCap: 120, target: null }); // already over: 135
  assert.deepEqual(checkPlan(week(), [del('w-thu-own')], ctx, NOW).warnings, []);
  const brick = add('2026-12-19', { sport: 'brick', durationMin: 120, title: 'Brick' });
  assert.ok(codes(checkPlan(week(), [brick], ctx, NOW).warnings).includes('run_cap'));
  const noCap = await contextOf({ runCap: null, target: null });
  assert.deepEqual(checkPlan(week(), [add('2026-12-19', { sport: 'run', durationMin: 400 })], noCap, NOW).warnings, []);
});

test('no_easy_day: a full week with no day of rest or only easy work', async () => {
  const everyDay = Array.from({ length: 6 }, (_, i) => w(`d${i}`, { date: `2026-12-${14 + i}`, durationMin: 60, title: `Día ${i}` }));
  const check = checkPlan(everyDay, [add('2026-12-20', { sport: 'swim', durationMin: 60, title: 'Domingo' })], await contextOf({ target: null }), NOW);
  const warning = only(check.warnings, 'no_easy_day');
  assert.equal(warning.severity, 'note');
  assert.equal(warning.date, null);
});

test('no_easy_day: a short easy session still leaves an easy day', async () => {
  const everyDay = Array.from({ length: 6 }, (_, i) => w(`d${i}`, { date: `2026-12-${14 + i}`, durationMin: 60 }));
  const check = checkPlan(everyDay, [add('2026-12-20', { sport: 'mobility', intensity: 'recovery', durationMin: 20, title: 'Movilidad' })], await contextOf({ target: null }), NOW);
  assert.ok(!codes(check.warnings).includes('no_easy_day'));
});

// ---------------------------------------------------------------------------
// Shape
// ---------------------------------------------------------------------------

test('checkPlan: fix warnings come before notes, and the input is not mutated', async () => {
  const input = Object.freeze(week().map((x) => Object.freeze(x)));
  const changes = Object.freeze([
    move('w-thu-joint', '2026-12-18'),
    add('2026-12-15', { sport: 'swim', title: 'Natación corta', startTime: '18:45', durationMin: 40 }),
  ]);
  const check = checkPlan(input, changes, await contextOf(), NOW);
  const severities = check.warnings.map((x) => x.severity);
  assert.deepEqual(severities, [...severities].sort((a, b) => (a === b ? 0 : a === 'fix' ? -1 : 1)));
  assert.ok(severities.includes('fix') && severities.includes('note'));
});

test('checkPlan: no changes, no warnings, same week', async () => {
  const check = checkPlan(week(), [], await contextOf(), NOW);
  assert.deepEqual(check.warnings, []);
  assert.equal(check.after.length, 5);
});

test('run_cap (real case): turning a long ride into a run pushes the week over the cap and it is a fix with the minutes over', async () => {
  const base = [
    ...week(), // runs: 40 done + 35 + 60 = 135
    w('w-sat', { date: '2026-12-19', sport: 'bike', title: 'Bici larga', durationMin: 150 }),
  ];
  const ctx = await contextOf({ runCap: 181, target: null });
  const change: PlanChange = { op: 'update', workoutId: 'w-sat', patch: { sport: 'run', title: 'Tirada', durationMin: 90 }, reason: 'Cambio' };
  const warning = only(checkPlan(base, [change], ctx, NOW).warnings, 'run_cap');
  assert.equal(warning.severity, 'fix');
  assert.match(warning.text, /de 2 h 15 a 3 h 45/);
  assert.match(warning.text, /tope de 3 h 01/);
  assert.match(warning.text, /sobran 44'/);
});

test('run_cap: a week already over the cap that the changes make bigger is a fix; one they leave alone says nothing', async () => {
  const ctx = await contextOf({ runCap: 100, target: null }); // already 135
  const bigger = checkPlan(week(), [add('2026-12-19', { sport: 'run', durationMin: 20, title: 'Más' })], ctx, NOW);
  assert.equal(only(bigger.warnings, 'run_cap').severity, 'fix');
  assert.deepEqual(checkPlan(week(), [add('2026-12-19', { sport: 'bike', durationMin: 60 })], ctx, NOW).warnings, []);
});

test('every duration in the texts uses the same format («2 h 30», «45\'»)', async () => {
  const ctx = await contextOf({ target: 300 });
  const over = checkPlan(week(), [add('2026-12-19', { durationMin: 150 })], ctx, NOW).warnings.map((x) => x.text).join(' ');
  assert.ok(!/\dh |\dh\b/.test(over), over);
  const twice = checkPlan(week(), [add('2026-12-15', { sport: 'swim', title: 'Larga', durationMin: 100 })], ctx, NOW).warnings.map((x) => x.text).join(' ');
  assert.match(twice, /\(1 h 40\)/);
  assert.match(twice, /\(45'\)/);
});

// ---------------------------------------------------------------------------
// Days a week («Sobre ti»)
// ---------------------------------------------------------------------------

test('too_many_days: several changes that open more days than the athlete wants; one alone is what they asked for', async () => {
  const ctx = await contextOf({ maxDays: 4 }); // the week already trains Mon, Tue, Wed and Thu
  const fri = add('2026-12-18');
  const warning = only(checkPlan(week(), [fri, add('2026-12-19')], ctx, NOW).warnings, 'too_many_days');
  assert.equal(warning.severity, 'fix');
  assert.equal(warning.text, 'La semana del lunes 14 dic tendría 6 días de entreno, y quieres entrenar 4 como mucho.');
  assert.equal(only(checkPlan(week(), [fri], ctx, NOW).warnings, 'too_many_days').severity, 'note');
  // A second session on a day that already trains, or a move that empties its day, opens nothing.
  assert.deepEqual(checkPlan(week(), [add('2026-12-16', { sport: 'swim' }), move('w-tue', '2026-12-18')], ctx, NOW).warnings, []);
  assert.deepEqual(checkPlan(week(), [fri, add('2026-12-19')], await contextOf(), NOW).warnings, [], 'without a limit, nothing');
});

test('too_many_days: a week already over is not the proposal\'s fault, and a missed day does not count', async () => {
  const ctx = await contextOf({ maxDays: 3 });
  assert.deepEqual(checkPlan(week(), [move('w-wed', '2026-12-18')], ctx, NOW).warnings, []);
  // On Thursday, Tuesday and Wednesday were missed: Monday done and Thursday leave room for one more day.
  const thursday: LocalNow = { date: '2026-12-17', time: '08:00' };
  assert.deepEqual(checkPlan(week(), [add('2026-12-18')], ctx, thursday).warnings, []);
  assert.deepEqual(codes(checkPlan(week(), [add('2026-12-18'), add('2026-12-19')], ctx, thursday).warnings), ['too_many_days']);
});
