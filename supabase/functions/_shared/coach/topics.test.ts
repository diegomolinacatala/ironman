import assert from 'node:assert/strict';
import test from 'node:test';
import { topicsOf } from './topics.ts';
import type { TopicContext } from './topics.ts';

const ctx: TopicContext = { friends: [{ name: 'Nico Pérez' }, { name: 'Darius' }] };
const topics = (message: string, context: TopicContext = ctx): string[] => [...topicsOf(message, context)].sort();

test('a change request with a friend is change + friends', () => {
  const found = topics('El jueves voy a entrenar con Nico al final, quítame la que tenía yo y reajústame la semana');
  assert.ok(found.includes('change') && found.includes('friends'));
});

test('health words bring the health rules (pain, illness, exams, pádel, trips)', () => {
  for (const m of ['Me duele la rodilla', 'Estoy resfriado', 'Tengo un examen el viernes', 'El jueves tengo pádel', 'Estoy muy cansado', 'Duermo fatal']) {
    assert.ok(topicsOf(m, ctx).has('health'), m);
  }
});

test('weather, season, nutrition and status are detected', () => {
  assert.ok(topicsOf('¿Cuándo salgo a correr esta semana?', ctx).has('weather'));
  assert.ok(topicsOf('Planifica las próximas semanas hasta la carrera', ctx).has('season'));
  assert.ok(topicsOf('¿Cuánto bebo en la tirada larga?', ctx).has('nutrition'));
  assert.ok(topicsOf('¿Cómo voy esta semana?', ctx).has('status'));
});

test('a vague message is treated as a status question, never as no topic', () => {
  assert.deepEqual(topics('Hola coach'), ['status']);
  assert.deepEqual(topics(''), []);
  assert.deepEqual(topicsOf(undefined, ctx).size, 0);
});

test('a health signal in the data brings the health rules even when the message does not', () => {
  assert.ok(!topicsOf('Hola coach', ctx).has('health'));
  assert.ok(topicsOf('Hola coach', { ...ctx, lifeEvents: [{ kind: 'injury' }] }).has('health'));
  assert.ok(topicsOf('Hola coach', { ...ctx, wellness: { illness: { outcome: 'possible_illness' } } }).has('health'));
  assert.ok(topicsOf('Hola coach', { ...ctx, relief: [{ decision: null, reasons: [{ reason: 'exams' }] }] }).has('health'));
  assert.ok(!topicsOf('Hola coach', { ...ctx, relief: [{ decision: 'keep', reasons: [] }] }).has('health'));
});
