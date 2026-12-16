/** «¿Cuánto llevo entrenado esta semana?»: the sums are code's, whatever the model writes. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { answer, run, scene, sequence } from '../testing/coach-scene.ts';
import { messageText } from './ports.ts';
import type { ClaudeRequest } from './ports.ts';
import { asksWeekFigures, saysFigures, weekFigures, weekFiguresText } from './week-figures.ts';

const ASKED = ['cuanto llevo entrenado esta semana y cuanto me queda?', '¿Cuántas horas llevo esta semana?', 'cuánto he corrido esta semana', '¿cuánto me queda de entrenar esta semana?'];
const NOT_ASKED = ['¿cuánto queda para la carrera?', '¿cuánto tengo que correr el jueves?', '¿cuánto entrené la semana pasada?', '¿cuántos km llevo esta semana?', '¿cuánto he dormido esta semana?', '¿cuánto llevo este mes?', 'quita el rodaje de mañana'];
for (const m of ASKED) test(`asks for the sums: ${m}`, () => assert.equal(asksWeekFigures(m), true));
for (const m of NOT_ASKED) test(`does not: ${m}`, () => assert.equal(asksWeekFigures(m), false));

const CONTEXT = { today: '2026-12-15', weekStart: '2026-12-14' };

test('done counts what was done, left only what is still ahead, and a sport can be named', () => {
  const workouts = scene().workouts;
  const done = workouts.filter((w) => w.status === 'completed' && w.date >= '2026-12-14' && w.date <= '2026-12-20');
  const all = weekFigures(ASKED[0], CONTEXT, workouts);
  assert.equal(all?.doneSessions, done.length);
  assert.equal(all?.doneMin, done.reduce((sum, w) => sum + (w.completed?.durationMin ?? w.durationMin), 0));
  const run = weekFigures(ASKED[2], CONTEXT, workouts);
  assert.equal(run?.sport, 'run');
  assert.ok((run?.leftMin ?? 0) < (all?.leftMin ?? 0));
  assert.equal(weekFigures(ASKED[0], { today: '2026-12-15', weekStart: '2026-12-21' }, workouts), null, 'another week: no sums');
});

test('both sums must be in the text, in any of the usual ways of writing them', () => {
  const f = { sport: null, doneMin: 40, doneSessions: 1, leftMin: 405, leftSessions: 6 };
  for (const ok of ["Llevas 40' y te quedan 6 h 45.", 'Llevas 40 minutos y te quedan 6 horas y 45 minutos.', weekFiguresText(f)]) assert.equal(saysFigures(ok, f), true, ok);
  for (const bad of ['Llevas 2 horas y 30 minutos; te quedan 5 horas y 20 minutos.', 'Llevas 40 minutos.', 'Vas muy bien.']) assert.equal(saysFigures(bad, f), false, bad);
  const none = { sport: null, doneMin: 0, doneSessions: 0, leftMin: 60, leftSessions: 1 };
  assert.equal(saysFigures('Todavía no llevas nada; te queda 1 h.', none), true);
  assert.equal(saysFigures(weekFiguresText(none), none), true);
});

test('the wrong sum never reaches the athlete: code writes the answer', async () => {
  const state = scene();
  const f = weekFigures(ASKED[0], CONTEXT, state.workouts);
  assert.ok(f);
  const seen: ClaudeRequest[] = [];
  const wrong = answer('Llevas 2 horas y 30 minutos entrenados esta semana.');
  const { job, rec } = await run(state, sequence([wrong, wrong], seen), ASKED[0]);
  assert.match(messageText(seen[0].messages[0]), /CUENTAS DE LA SEMANA, ya sumadas/);
  assert.equal(job.reply, weekFiguresText(f));
  assert.equal(rec.proposals.length, 0);
  const right = `${weekFiguresText(f)} Vas bien.`;
  assert.equal((await run(scene(), sequence([answer(right)]), ASKED[0])).job.reply, right, 'a right answer keeps the words of the model');
});
