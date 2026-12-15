/**
 * Regression of 15-12-2026 (docs/COACH.md §2): the athlete asks to drop his own
 * session for a quedada and to readjust the week; the model answered with a
 * change that did not exist («He pasado el rodaje suave a mañana»), a day that
 * is not a day («de ayer») and one change dropped without a word. The result may
 * never contain those lies, a change that is not in the proposal, or touch the
 * quedada. Plus the cases around it: half the changes drop, the repair fails,
 * the repair fixes, an ambiguous request, a plain question and a busy hour.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { claudeReturning } from '../testing/coach-fakes.ts';
import { answer, change, JOINT, run, scene, sequence, shortIds, SUN_EASY, THU_NICO, THU_OWN, WEEK } from '../testing/coach-scene.ts';
import { emptyState, USER } from '../testing/fakes.ts';
import { messageText } from './ports.ts';
import type { ClaudeRequest } from './ports.ts';

const ASK =
  'El jueves voy a entrenar con Nico al final que me ha invitado y ha aceptado la actividad, quítame la que tenía yo y reajústame la semana en base a esa actividad';
const CAPTURE_REPLY =
  'Vale, te propongo quitar tu rodaje corto de ayer para dejar paso a la sesión con Nico el jueves. He pasado el rodaje suave a mañana para que no pierdas el volumen de la semana de recuperación.';

test('regression 15-12: no «ayer», no change outside the proposal, the quedada untouched', async () => {
  const state = scene();
  const w = await shortIds(state);
  const wrong = answer(CAPTURE_REPLY, [change({ op: 'delete', workoutId: w(THU_OWN), reason: 'Entrenas con Nico' }), change({ workoutId: w(SUN_EASY), date: '2026-12-32' })]);
  const seen: ClaudeRequest[] = [];
  const { rec, job } = await run(state, sequence([wrong], seen), ASK);

  assert.equal(job.status, 'done');
  assert.equal(seen.length, 2, 'one repair, with the concrete failures');
  assert.match(messageText(seen[1].messages[seen[1].messages.length - 1]), /ayer/);
  assert.equal(rec.proposals.length, 1);
  assert.deepEqual(rec.proposals[0].changes.map((c) => ('workoutId' in c ? [c.op, c.workoutId] : [c.op])), [['delete', THU_OWN]]);
  const reply = job.reply ?? '';
  assert.ok(!/ayer/i.test(reply), reply);
  assert.ok(!/he\s+(?:pasado|movido|quitado)/i.test(reply), reply);
  assert.ok(!/a mañana/i.test(reply), reply);
  assert.match(reply, /quitar «Rodaje de vuelta»/);
  assert.match(reply, /No he podido pasar «Rodaje suave»/, 'what could not be done, and why');
  assert.ok(!/descartado/i.test(reply), 'no generic «He descartado N cambios»');
  assert.ok(!rec.proposals[0].changes.some((c) => 'workoutId' in c && c.workoutId === THU_NICO), 'the quedada is not touched');
  assert.ok(job.extras?.check, 'the week check travels with the proposal');
});

test('one change of two drops and the repair fails: the first answer is kept and the reply says what is missing', async () => {
  const state = scene();
  const w = await shortIds(state);
  const first = answer('Te propongo quitar tu rodaje del jueves y pasar el rodaje suave al viernes.', [
    change({ op: 'delete', workoutId: w(THU_OWN) }),
    change({ workoutId: w(SUN_EASY), date: '2026-12-32' }),
  ]);
  const seen: ClaudeRequest[] = [];
  const { rec, job } = await run(state, sequence([first, new Error('boom')], seen), ASK);
  assert.equal(seen.length, 2);
  assert.equal(job.status, 'done');
  assert.equal(rec.proposals[0].changes.length, 1, 'the usable part of the first answer survives');
  assert.match(job.reply ?? '', /quitar «Rodaje de vuelta»/);
  assert.match(job.reply ?? '', /No he podido pasar «Rodaje suave»[^:]*: esa fecha no existe/);
});

test('one change of two drops and the repair fixes it: both changes, the repaired reply', async () => {
  const state = scene();
  const w = await shortIds(state);
  const broken = answer('Te propongo quitar tu rodaje del jueves y pasar el rodaje suave al viernes.', [
    change({ op: 'delete', workoutId: w(THU_OWN) }),
    change({ workoutId: w(SUN_EASY), date: '2026-12-32' }),
  ]);
  const fixedReply = 'Te propongo quitar tu rodaje del jueves, que ya entrenas con Nico, y pasar el rodaje suave al viernes para mantener el volumen.';
  const fixed = answer(fixedReply, [change({ op: 'delete', workoutId: w(THU_OWN) }), change({ workoutId: w(SUN_EASY), date: '2026-12-18' })]);
  const seen: ClaudeRequest[] = [];
  const { rec, job } = await run(state, sequence([broken, fixed], seen), ASK);
  assert.equal(seen.length, 2);
  assert.equal(rec.proposals[0].changes.length, 2);
  assert.ok(job.reply?.startsWith(fixedReply), 'the repaired reply stands; the week figure of a compound request follows it');
  assert.match(job.reply ?? '', /La semana queda en/);
});

test('an ambiguous request returns options and no changes, without a repair', async () => {
  const state = scene();
  const reply = '¿Cuál de las dos sesiones del jueves quieres suavizar?';
  const seen: ClaudeRequest[] = [];
  const { rec, job } = await run(state, sequence([answer(reply, [], { options: ['Rodaje de vuelta', 'Rodaje con Nico', 'Rodaje de vuelta '] })], seen), 'Cambia la sesión del jueves por algo más suave');
  assert.equal(seen.length, 1, 'asking is a valid answer: no repair');
  assert.equal(rec.proposals.length, 0);
  assert.equal(job.reply, reply);
  assert.deepEqual(job.extras?.options, ['Rodaje de vuelta', 'Rodaje con Nico']);
});

test('a plain question finishes with one low-effort call, no proposal and no check', async () => {
  const seen: ClaudeRequest[] = [];
  const { rec, job } = await run(scene(), sequence([answer('Vas bien: llevas 35 minutos hechos y el jueves te espera el rodaje con Nico.')], seen), '¿Cómo voy esta semana?');
  assert.equal(seen.length, 1);
  assert.equal(seen[0].effort, 'low');
  assert.equal(rec.proposals.length, 0);
  assert.equal(job.extras?.check, undefined);
  assert.match(job.reply ?? '', /^Vas bien/);
});

test('a busy hour is never proposed: the change drops and the reply says why', async () => {
  const state = scene();
  // 17:00–18:00 UTC = 18:00–19:00 in Madrid on Wednesday 16.
  state.busy.push({ id: 'busy-1', userId: USER, start: '2026-12-16T17:00:00.000Z', end: '2026-12-16T18:00:00.000Z', title: 'Dentista' });
  const add = change({ op: 'add', date: '2026-12-16', startTime: '18:30', sport: 'run', title: 'Rodaje', durationMin: 45, intensity: 'endurance' });
  const seen: ClaudeRequest[] = [];
  const { rec, job } = await run(state, sequence([answer('Te propongo añadir un rodaje el miércoles a las 18:30.', [add])], seen), 'Añádeme un rodaje el miércoles a las 18:30');
  assert.equal(rec.proposals.length, 0);
  // Code writes it, with the hours that really fit (round 3, point 4).
  assert.equal(job.reply, 'Mañana a las 18:30 tienes algo en el calendario. Te cabe a las 17:00 o a las 19:00.');
  assert.deepEqual(job.extras?.options, ['A las 17:00', 'A las 19:00']);
  assert.ok(!/Dentista/.test(seen.map((r) => r.messages.map(messageText).join('\n')).join('\n')), 'calendar titles never reach the model');
});
