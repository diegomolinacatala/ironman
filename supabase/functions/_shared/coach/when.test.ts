import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveDates } from './when.ts';

// Tuesday 15 December 2026.
const TODAY = '2026-12-15';
const dates = (message: string): string[] => resolveDates(message, TODAY).map((d) => d.date);

test('hoy, mañana, pasado mañana, ayer and anteayer', () => {
  assert.deepEqual(dates('hoy no puedo'), ['2026-12-15']);
  assert.deepEqual(dates('quita el entreno de mañana'), ['2026-12-16']);
  assert.deepEqual(dates('pasado mañana tengo pádel'), ['2026-12-17']);
  assert.deepEqual(dates('ayer no pude entrenar'), ['2026-12-14']);
  assert.deepEqual(dates('anteayer fui a nadar'), ['2026-12-13']);
  assert.deepEqual(dates('dentro de 3 días'), ['2026-12-18']);
});

test('«mañana» as part of the day is not a date', () => {
  assert.deepEqual(dates('prefiero nadar por la mañana'), []);
  assert.deepEqual(dates('esta mañana he corrido'), []);
  assert.deepEqual(dates('mañana por la mañana nado'), ['2026-12-16']);
  assert.deepEqual(dates('a las siete de la mañana'), []);
});

test('weekdays: the next one, today, or the previous one with a past verb', () => {
  assert.deepEqual(dates('El jueves voy a entrenar con Nico'), ['2026-12-17']);
  assert.deepEqual(dates('el martes tengo cena'), ['2026-12-15']);
  assert.deepEqual(dates('el lunes pasado no entrené'), ['2026-12-14']);
  assert.deepEqual(dates('el domingo salí a correr'), ['2026-12-13']);
  assert.deepEqual(dates('el miércoles y el viernes'), ['2026-12-16', '2026-12-18']);
  assert.deepEqual(dates('el jueves de la semana que viene'), ['2026-12-24']);
});

test('ranges: este finde and la semana que viene', () => {
  assert.deepEqual(resolveDates('este finde', TODAY), [{ text: 'este finde', date: '2026-12-19', endDate: '2026-12-20' }]);
  assert.deepEqual(resolveDates('planifica la semana que viene', TODAY), [{ text: 'la semana que viene', date: '2026-12-21', endDate: '2026-12-27' }]);
  assert.equal(resolveDates('este finde', '2026-12-20')[0].date, '2026-12-20');
});

test('day of month, with and without month', () => {
  assert.deepEqual(dates('el 20 de diciembre'), ['2026-12-20']);
  assert.deepEqual(dates('el 20'), ['2026-12-20']);
  assert.deepEqual(dates('el 3 de enero'), ['2027-01-03']);
  assert.deepEqual(dates('el 10 no puedo'), ['2027-01-10']);
  assert.deepEqual(dates('quedamos el 20/12'), ['2026-12-20']);
  assert.deepEqual(dates('la prueba es 2026-12-30'), ['2026-12-30']);
});

test('numbers that are not dates', () => {
  assert.deepEqual(dates('el 20 % más, 20 minutos y zona 2-3'), []);
  assert.deepEqual(dates("series de 3-4 con el 20' de calentamiento"), []);
  assert.deepEqual(dates(''), []);
  assert.deepEqual(resolveDates(undefined, TODAY), []);
});

test('keeps the athlete words and the order of appearance', () => {
  const found = resolveDates('Pásame la bici de mañana al jueves', TODAY);
  assert.deepEqual(found.map((d) => [d.text, d.date]), [['mañana', '2026-12-16'], ['jueves', '2026-12-17']]);
});
