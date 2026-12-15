/**
 * Independent review of the coach brain: a text must never claim a change that is not in the
 * proposal, and a rule for one situation must not fire in another.
 * Scene of testing/coach-scene.ts: Tuesday 15-12-2026 16:01.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { answer, change, run, scene, sequence, shortIds, THU_NICO } from '../testing/coach-scene.ts';
import { busyView } from '../planning/context.ts';
import { blockedSlots } from './blocked.ts';
import { painReport } from './pain.ts';
import { sportsOff } from './sport-off.ts';

const TUESDAY = '2026-12-15';

test('an empty week plan or an invalid imprevisto never backs «Hecho, te propongo quitar…»', async () => {
  const state = scene();
  const w = await shortIds(state);
  for (const extra of [{ week_plans: [] }, { life_event: { kind: 'nope' } }]) {
    const reply = answer('Hecho, te propongo quitar el rodaje con Nico del jueves.', [change({ op: 'delete', workoutId: w(THU_NICO) })], extra);
    const { rec, job } = await run(state, sequence([reply, reply]), 'Quítame el rodaje con Nico del jueves');
    assert.equal(rec.proposals.length, 0);
    assert.match(job.reply ?? '', /No he podido/);
    assert.doesNotMatch(job.reply ?? '', /Hecho/);
  }
});

test('a change that fell is told even when the imprevisto was saved', async () => {
  const state = scene();
  const w = await shortIds(state);
  const event = { kind: 'stress', title: 'Semana de estrés', start_date: TUESDAY, end_date: TUESDAY, start_time: null, duration_min: null, severity: 2, body_area: null, notes: null };
  const reply = answer('Hecho, quito lo de Nico y apunto el estrés.', [change({ op: 'delete', workoutId: w(THU_NICO) })], { life_event: event });
  const { job } = await run(state, sequence([reply, reply]), 'Tengo mucho estrés, quítame el rodaje con Nico del jueves');
  assert.match(job.reply ?? '', /No he podido/);
});

for (const text of ['Hecho.', 'Perfecto, la tirada larga queda el domingo.', 'Vale, sin problema.', 'ok', 'Listo. ¿Algo más?', 'No te preocupes, la tienes el domingo.']) {
  test(`a change without changes is never a «done»: ${text}`, async () => {
    const { rec, job } = await run(scene(), sequence([answer(text), answer(text)]), 'Mueve la tirada larga al domingo');
    assert.equal(rec.proposals.length, 0);
    assert.match(job.reply ?? '', /No he podido preparar ese cambio/);
  });
}

for (const text of ['No te recomiendo mover la tirada larga: el domingo ya tienes rodaje.', 'La dejaría el sábado: mejor no juntar dos días largos.', '¿Cuál de las dos quieres mover, la tirada o el rodaje?']) {
  test(`a reason or a real question stays: ${text}`, async () => {
    const { job } = await run(scene(), sequence([answer(text), answer(text)]), 'Mueve la tirada larga al domingo');
    assert.equal(job.reply, text);
  });
}

const PAIN: readonly [string, number | null][] = [
  ['me molesta un poco el gemelo al correr, un 3 de 10', 3],
  ['dolor 5/10 en la rodilla', 5],
  ['he hecho 5 km y me duele el tobillo un 4 de 10', 4],
  ['hice 8 de 10 series y me duele un poco el gemelo', null],
  ['RPE 7 de 10, me molesta la rodilla', null],
  ['me duele el gemelo desde el 3/10', null],
  ['hice 8 de 10 series y me molesta el gemelo, un 2 de 10', 2],
];
for (const [message, score] of PAIN) test(`pain score: ${message}`, () => assert.equal(painReport(message)?.score ?? null, score));

const OFF: readonly [string, string, string][] = [
  [TUESDAY, 'se me ha roto la bici, la recojo del taller el jueves', 'bike 2026-12-15 2026-12-17'],
  [TUESDAY, 'tengo la bici en el taller y el jueves me la dan', 'bike 2026-12-15 2026-12-17'],
  [TUESDAY, 'la piscina esta cerrada, abre el domingo', 'swim 2026-12-15 2026-12-20'],
  [TUESDAY, 'la piscina no abre mañana', 'swim 2026-12-16 2026-12-17'],
  ['2026-12-21', 'no tengo la bici hasta el lunes', 'bike 2026-12-21 2026-12-28'],
  [TUESDAY, 'hoy no puedo llevar la bici al trabajo, cambia el rodaje del jueves', ''],
];
for (const [today, message, expected] of OFF) {
  test(`sport off: ${message}`, () => assert.equal(sportsOff(message, today).map((o) => `${o.sport} ${o.from} ${o.to}`).join(), expected));
}

const BLOCKED: readonly [string, string][] = [
  ['el sabado salgo de excursion en bici', ''],
  ['el sabado tengo una excursion con el cole', '2026-12-19 null'],
  ['despues de la comida del jueves hago rodillo', ''],
  ['el sabado tengo una boda', '2026-12-19 null'],
];
for (const [message, expected] of BLOCKED) {
  test(`blocked: ${message}`, () => assert.equal(blockedSlots(message, TUESDAY).map((s) => `${s.date} ${s.from}`).join(), expected));
}

test('a night shift takes the evening and the early hours of the next day; a whole day stays one day', () => {
  const block = (start: string, end: string) => [{ id: 'b', start, end, title: null }] as unknown as Parameters<typeof busyView>[0];
  assert.deepEqual(busyView(block('2026-12-16T21:00:00Z', '2026-12-17T05:00:00Z'), 'Europe/Madrid', TUESDAY, '2026-12-28'), [
    { date: '2026-12-16', start: '22:00', end: '23:59' },
    { date: '2026-12-17', start: '00:00', end: '06:00' },
  ]);
  assert.deepEqual(busyView(block('2026-12-15T23:00:00Z', '2026-12-16T23:00:00Z'), 'Europe/Madrid', TUESDAY, '2026-12-28'), [{ date: '2026-12-16', start: '00:00', end: '23:59' }]);
});
