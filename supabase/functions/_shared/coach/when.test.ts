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

// Table: each phrase with the dates it must resolve to (Tuesday 2026-12-15).
const TABLE: [string, string[]][] = [
  // COACHSERVER-1: past or future is decided per clause, not per message.
  ['Ayer hice rodaje y el jueves tengo bici', ['2026-12-14', '2026-12-17']],
  ['hoy corrí 10 km, el sábado quiero largo', ['2026-12-15', '2026-12-19']],
  ['Ayer hice rodaje, pásame la bici del jueves al viernes', ['2026-12-14', '2026-12-17', '2026-12-18']],
  ['Ayer salí a correr; mueve las series del jueves al viernes', ['2026-12-14', '2026-12-17', '2026-12-18']],
  ['Hice 2 h de bici el domingo y quiero cambiar el rodaje del jueves', ['2026-12-13', '2026-12-17']],
  ['Ayer entrené fuerte y el jueves no puedo', ['2026-12-14', '2026-12-17']],
  ['el lunes y el martes salí a correr', ['2026-12-14', '2026-12-08']],
  ['el domingo salí a correr', ['2026-12-13']],
  // Two readings in one clause: left unresolved rather than a wrong date.
  ['el jueves quiero repetir lo que hice', []],
  // COACHSERVER-2 and -3.
  ['el lunes de esta semana', ['2026-12-14']],
  ['el jueves de esta semana', ['2026-12-17']],
  ['el pasado lunes', ['2026-12-14']],
  ['pasado lunes', ['2026-12-14']],
  // COACHSERVER-4.
  ['el finde que viene', ['2026-12-26']],
  ['el fin de semana que viene', ['2026-12-26']],
  ['el próximo finde', ['2026-12-26']],
  ['este finde', ['2026-12-19']],
  // COACHSERVER-5.
  ['el jueves 24', ['2026-12-24']],
  ['jueves 17', ['2026-12-17']],
  ['el jueves 3 series', ['2026-12-17']],
  // COACHSERVER-6.
  ['el 24 de dic', ['2026-12-24']],
  ['el 10 de mar', ['2027-03-10']],
  ['el 5 de enero de 2027', ['2027-01-05']],
  // COACHSERVER-7.
  ['20/12/2027', ['2027-12-20']],
  ['20/12/27', ['2027-12-20']],
  ['3/4 de la sesión', []],
  // COACHSERVER-8.
  ['de hoy en ocho', ['2026-12-22']],
  ['de hoy en quince', ['2026-12-29']],
  ['dentro de una semana', ['2026-12-22']],
  ['en dos semanas', ['2026-12-29']],
  ['dentro de 2 semanas', ['2026-12-29']],
  ['dentro de tres días', ['2026-12-18']],
  ['el día 5', ['2027-01-05']],
  ['dia 20', ['2026-12-20']],
  // COACHSERVER-9: «próximo» and «que viene» read the same before and after; two readings = unresolved.
  ['el próximo jueves', []],
  ['el jueves próximo', []],
  ['el jueves que viene', []],
  ['el próximo lunes', ['2026-12-21']],
  ['el lunes que viene', ['2026-12-21']],
  ['el martes que viene', ['2026-12-22']],
  ['el próximo martes', ['2026-12-22']],
];

for (const [phrase, expected] of TABLE) {
  test(`resolveDates: «${phrase}»`, () => {
    assert.deepEqual(dates(phrase), expected);
  });
}

test('«que viene» on a Monday: Thursday is later this week, so it stays unresolved', () => {
  assert.deepEqual(resolveDates('el jueves que viene', '2026-12-28').map((d) => d.date), []);
  assert.deepEqual(resolveDates('el lunes que viene', '2026-12-28').map((d) => d.date), ['2027-01-04']);
});
