/** The reply written by code (docs/COACH.md §4.7). */
import assert from 'node:assert/strict';
import test from 'node:test';
import { workout } from '../testing/fakes.ts';
import type { PlanChange, UUID } from '../types.ts';
import { aDay, deDay, narrateChanges, narrateDropped, weekLine } from './narrate.ts';

const THU: UUID = 'a0000000-0000-4000-8000-000000000004';
const SUN: UUID = 'a0000000-0000-4000-8000-000000000007';
const TODAY = '2026-12-15';
const workouts = [
  workout({ id: THU, date: '2026-12-17', title: 'Rodaje de vuelta', durationMin: 35 }),
  workout({ id: SUN, date: '2026-12-20', title: 'Rodaje suave', durationMin: 50 }),
];

test('days read naturally in Spanish', () => {
  assert.equal(deDay('el jueves'), 'del jueves');
  assert.equal(deDay('mañana'), 'de mañana');
  assert.equal(aDay('el jueves'), 'al jueves');
  assert.equal(aDay('hoy'), 'para hoy');
});

test('changes are narrated as a proposal, never as done', () => {
  const changes: PlanChange[] = [
    { op: 'delete', workoutId: THU, reason: 'x' },
    { op: 'move', workoutId: SUN, toDate: '2026-12-18', reason: 'x' },
  ];
  const text = narrateChanges(changes, workouts, TODAY);
  assert.match(text, /^Te propongo quitar «Rodaje de vuelta» de pasado mañana y pasar «Rodaje suave» del domingo al viernes\.$/);
  assert.equal(narrateChanges([], workouts, TODAY), '');
});

test('what could not be done is named with its reason', () => {
  assert.equal(narrateDropped([{ text: 'pasar «Rodaje suave» a mañana', reason: 'esa fecha no existe' }]), 'No he podido pasar «Rodaje suave» a mañana: esa fecha no existe.');
});

test('the week line gives the figure and says when nothing else is needed', () => {
  const week = { weekStart: '2026-12-14', beforeMin: 335, afterMin: 360, targetMin: 365 };
  assert.match(weekLine([week], '2026-12-14'), /^La semana queda en 6 h de 6 h 05, así que no hace falta tocar nada más\.$/);
  assert.equal(weekLine([{ ...week, afterMin: 200 }], '2026-12-14'), 'La semana queda en 3 h 20 de 6 h 05.');
  assert.equal(weekLine([{ ...week, targetMin: null }], '2026-12-14'), '');
});
