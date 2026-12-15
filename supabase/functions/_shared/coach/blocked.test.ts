import assert from 'node:assert/strict';
import { test } from 'node:test';

import { blockedDirective, blockedSlots, describeSlot } from './blocked.ts';
import { resolveDates } from './when.ts';

/** Tuesday. */
const TODAY = '2026-12-15';
const said = (message: string): string => blockedSlots(message, TODAY).map(describeSlot).join(' | ');

const CASES: readonly [string, string][] = [
  // The whole day.
  ['el domingo tengo una boda', 'domingo 20 dic'],
  ['El sábado, tengo un bautizo', 'sábado 19 dic'],
  ['hoy no puedo', 'martes 15 dic'],
  ['mañana no voy a poder entrenar', 'miércoles 16 dic'],
  ['no puedo ni el jueves ni el viernes', 'jueves 17 dic | viernes 18 dic'],
  // Dictated, without commas: the destination is not a blocked day.
  ['el jueves no puedo pasalo al viernes', 'jueves 17 dic'],
  ['el domingo tengo una boda que hago con la tirada del sabado', 'domingo 20 dic'],
  ['pasa la tirada del domingo al sabado que tengo una boda', 'domingo 20 dic'],
  // A past fact in the same message does not turn the blocked day into a past one.
  ['Ayer entrené fuerte y el jueves no puedo', 'jueves 17 dic'],
  // Only its hours.
  ['el jueves tengo una cena', 'jueves 17 dic de 20:00 a 24:00'],
  ['el sabado tengo comida familiar', 'sábado 19 dic de 13:30 a 17:00'],
  ['mañana tengo padel a las 7', 'miércoles 16 dic de 19:00 a 20:30'],
  ['tengo una cita el miercoles a las 5 de la tarde', 'miércoles 16 dic de 17:00 a 18:30'],
  ['el jueves no puedo por la mañana', 'jueves 17 dic de 00:00 a 14:00'],
  ['mañana reunion de 9 a 11', 'miércoles 16 dic de 09:00 a 11:00'],
  // Nothing: it is not about the day, or too little is known.
  ['este finde me voy a la sierra y no puedo llevar la bici, que hago con la salida del sabado', ''],
  ['no puedo ir a la piscina el martes que viene', ''],
  ['no puedo correr mañana, me duele el gemelo', ''],
  ['la semana que viene tengo un examen importante el jueves', ''],
  ['al final no puedo ir con Nico el jueves', ''],
  ['no puedo más, estoy reventado hoy', ''],
  ['el domingo hay partido', ''],
  ['ponme la bici del miercoles a las 5 de la tarde', ''],
  ['el lunes tuve una boda', ''],
];

for (const [message, expected] of CASES) {
  test(`blocked: ${message}`, () => assert.equal(said(message), expected));
}

test('the directive tells whole days from busy hours', () => {
  const text = blockedDirective(blockedSlots('el domingo tengo una boda. el jueves tengo una cena', TODAY));
  assert.match(text, /NO PUEDE entrenar: domingo 20 dic \(boda\)\./);
  assert.match(text, /HORAS OCUPADAS: jueves 17 dic de 20:00 a 24:00 \(cena\)\./);
});

test('a weekday said after «la semana que viene» is the one of that week', () => {
  const dates = (m: string): string[] => resolveDates(m, TODAY).map((d) => d.date);
  assert.deepEqual(dates('la semana que viene tengo un examen el jueves'), ['2026-12-21', '2026-12-24']);
  assert.deepEqual(dates('pásalo a la semana que viene y el jueves descanso'), ['2026-12-21', '2026-12-17']);
  assert.deepEqual(dates('la semana que viene viajo. El jueves entreno'), ['2026-12-21', '2026-12-17']);
});
