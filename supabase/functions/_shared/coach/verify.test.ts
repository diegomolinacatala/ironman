/** The reply must say what the changes say (docs/COACH.md §4.7). Scene: Tuesday 15-12-2026. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPlanningContext } from '../planning/context.ts';
import { emptyState, fakeStore, USER, workout } from '../testing/fakes.ts';
import type { PlanChange, UUID } from '../types.ts';
import { replyProblems } from './verify.ts';

const MON: UUID = 'a0000000-0000-4000-8000-000000000001';
const THU: UUID = 'a0000000-0000-4000-8000-000000000004';
const SUN: UUID = 'a0000000-0000-4000-8000-000000000007';
const TODAY = '2026-12-15';

async function agenda() {
  const state = emptyState();
  state.workouts.push(
    workout({ id: MON, date: '2026-12-14', title: 'Rodaje corto', durationMin: 35, status: 'completed', completed: { durationMin: 35, avgHr: 150, source: 'garmin' } }),
    workout({ id: THU, date: '2026-12-17', title: 'Rodaje de vuelta', durationMin: 35 }),
    workout({ id: SUN, date: '2026-12-20', title: 'Rodaje suave', durationMin: 50 }),
  );
  const context = await buildPlanningContext(fakeStore(state), { userId: USER, weekStart: '2026-12-14', now: new Date('2026-12-15T15:01:00.000Z'), detail: 'concise', includeNextWeek: true });
  return context.agenda;
}

const del: PlanChange = { op: 'delete', workoutId: THU, reason: 'Va con Nico' };

test('a clean reply passes', async () => {
  assert.deepEqual(replyProblems('Te propongo quitar tu rodaje del jueves porque vas con Nico.', [del], await agenda(), TODAY), []);
});

test('a past session shown as a change («tu rodaje de ayer») is caught', async () => {
  const problems = replyProblems('Te propongo quitar tu rodaje corto de ayer.', [del], await agenda(), TODAY);
  assert.ok(problems.some((p) => /ayer/.test(p)), problems.join(' | '));
});

test('a change verb with no change behind it is caught («paso el rodaje a mañana»)', async () => {
  const problems = replyProblems('Te propongo quitar el del jueves y pasar el rodaje suave a mañana.', [del], await agenda(), TODAY);
  assert.ok(problems.some((p) => /mover|pasar/i.test(p)), problems.join(' | '));
});

test('weekday and number must agree («jueves 18» when Thursday is the 17th)', async () => {
  const problems = replyProblems('Te propongo quitar el rodaje del jueves 18.', [del], await agenda(), TODAY);
  assert.ok(problems.some((p) => /jueves/.test(p) && /17/.test(p)), problems.join(' | '));
});

test('changes told as already done are caught; questions and negations are not', async () => {
  const a = await agenda();
  assert.ok(replyProblems('He quitado tu rodaje del jueves.', [del], a, TODAY).length > 0);
  assert.deepEqual(replyProblems('¿Quieres que mueva el rodaje del jueves?', [], a, TODAY), []);
  assert.deepEqual(replyProblems('No puedo quitar el rodaje suave del domingo.', [], a, TODAY), []);
});

test('a quoted title that does not exist is caught', async () => {
  const problems = replyProblems('Te propongo quitar «Fartlek épico» del jueves.', [del], await agenda(), TODAY);
  assert.ok(problems.some((p) => /Fartlek/.test(p)), problems.join(' | '));
});

test('good answers are not flagged: advice, nutrition, technique, conditionals and plain nouns', async () => {
  const a = await agenda();
  for (const reply of [
    'Puedes añadir una pizca de sal a la bebida y meter un gel cada 30 minutos.',
    'El primer paso es dormir más; mañana tienes «Rodaje suave».',
    'Si te encuentras cansado, reduzco la exigencia: avísame.',
    'Puedes alargar el calentamiento 10 minutos si hace frío.',
    'El 20 es tu próxima tirada larga y conviene quitar peso de la mochila.',
  ]) {
    assert.deepEqual(replyProblems(reply, [], a, TODAY), [], reply);
  }
});

test('a proposal that names a session still needs its change; first person counts too', async () => {
  const a = await agenda();
  assert.ok(replyProblems('Te propongo quitar el rodaje del jueves.', [], a, TODAY).length > 0);
  assert.ok(replyProblems('Quito el rodaje del jueves y listo.', [], a, TODAY).length > 0);
  // week_plans / quedada / life_event back a text that talks about the week
  assert.deepEqual(replyProblems('Te propongo pasar la semana del 28 a descarga y mover la tirada.', [], a, TODAY, [], true), []);
});
