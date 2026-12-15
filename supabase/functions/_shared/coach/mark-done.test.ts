import assert from 'node:assert/strict';
import test from 'node:test';
import { answer, change, run, scene, sequence, shortIds, TUE_SWIM } from '../testing/coach-scene.ts';
import { workout } from '../testing/fakes.ts';
import type { PlanChange } from '../types.ts';
import { messageText } from './ports.ts';
import type { ClaudeRequest } from './ports.ts';
import { DONE_REPLY, isDoneUnsynced, markDoneReason } from './mark-done.ts';

const RUN = workout({ id: 'a0000000-0000-4000-8000-0000000000b1', date: '2026-12-15', startTime: '07:00', sport: 'run', title: 'Rodaje Z2', durationMin: 45 });
const update = (patch: Record<string, unknown>): PlanChange => ({ op: 'update', workoutId: RUN.id, patch, reason: null }) as unknown as PlanChange;

test('an update that only labels the session as done is refused', () => {
  for (const title of ['Rodaje Z2 (Hecha)', 'Rodaje Z2 - completado', 'Rodaje Z2 (realizada)']) {
    const refused = markDoneReason(update({ title, date: RUN.date, startTime: RUN.startTime }), RUN);
    assert.match(refused?.reason ?? '', /toca «Hecho»/, title);
  }
});

test('a real change, another title or another op is left alone', () => {
  assert.equal(markDoneReason(update({ title: 'Rodaje Z2 (Hecha)', durationMin: 30 }), RUN), null);
  assert.equal(markDoneReason(update({ title: 'Rodaje suave' }), RUN), null);
  assert.equal(markDoneReason(update({ durationMin: 30 }), RUN), null);
  assert.equal(markDoneReason({ op: 'delete', workoutId: RUN.id, reason: null } as unknown as PlanChange, RUN), null);
  assert.equal(markDoneReason(update({ title: 'Rodaje Z2 (Hecha)' }), undefined), null);
});

test('isDoneUnsynced: done and not in the app, both said', () => {
  for (const said of [
    'esta mañana ya hice el rodaje de 45 minutos pero no me sale en la app, no me lo pongas como pendiente',
    'ya he nadado y sigue pendiente',
    'ya la tengo hecha pero no aparece',
    'Ya corrí hoy y no se ha sincronizado',
  ]) assert.equal(isDoneUnsynced(said), true, said);
  for (const other of ['ya hice el rodaje, ¿qué tal fue?', '¿qué tengo pendiente esta semana?', 'no me sale el ritmo en las series', 'hoy no me sale correr, pásalo a mañana']) assert.equal(isDoneUnsynced(other), false, other);
});

test('«ya la hice, no me la pongas como pendiente»: nothing is proposed and the repair says what to answer', async () => {
  const state = scene();
  const w = await shortIds(state);
  const title = state.workouts.find((x) => x.id === TUE_SWIM)?.title ?? '';
  const renamed = answer('Te propongo actualizar el título para que conste como hecha.', [change({ op: 'update', workoutId: w(TUE_SWIM), title: `${title} (Hecha)` })]);
  const fixed = answer('Genial. Cuando sincronices el reloj aparecerá hecha sola.');
  const seen: ClaudeRequest[] = [];
  const { rec, job } = await run(state, sequence([renamed, fixed], seen), 'esta mañana ya hice la natación pero no me sale en la app, no me la pongas como pendiente');
  assert.equal(rec.proposals.length, 0);
  assert.match(job.reply ?? '', /aparecerá hecha/);
  assert.match(messageText(seen[0].messages[0]), /YA HECHA/);

  // The model insists after its one repair: still nothing stored, and the reply does not announce the rename.
  const stubborn = await run(scene(), sequence([renamed, renamed]), 'esta mañana ya hice la natación pero no me sale en la app, no me la pongas como pendiente');
  assert.equal(stubborn.rec.proposals.length, 0);
  assert.equal(stubborn.job.reply, DONE_REPLY);
});
