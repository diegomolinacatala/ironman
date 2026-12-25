/**
 * Third round of the coach brain (after the second test with the real small model): guarantees
 * by code, one test per point. Scene of testing/coach-scene.ts: Tuesday 15-12-2026 16:01.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { chatBody } from '../platform/workers-ai.ts';
import { answer, change, JOINT, NOW, run, SAT_LONG, scene, sequence, shortIds, SUN_EASY, THU_NICO, TUE_SWIM, WED_BIKE, WEEK } from '../testing/coach-scene.ts';
import { FRIEND, USER, workout } from '../testing/fakes.ts';
import type { FakeState } from '../testing/fakes.ts';
import type { PlanChange, UUID, WorkoutStep } from '../types.ts';
import { blockedDirective, blockedSlots, hitsBlocked } from './blocked.ts';
import { freeStarts } from './busy-slots.ts';
import { describeChange } from './narrate.ts';
import { messageText } from './ports.ts';
import type { ClaudeRequest } from './ports.ts';
import { jointHowTo } from './quedada-guard.ts';
import { fixRelativeDays } from './scrub.ts';
import { tidyChanges } from './tidy.ts';
import { appliedNote } from './undo.ts';
import { replyProblems } from './verify.ts';
import type { FlatChange } from './output.ts';
import { buildPlanningContext } from '../planning/context.ts';
import { fakeStore } from '../testing/fakes.ts';

const first = (seen: ClaudeRequest[]): string => messageText(seen[0].messages[0]);
const SUN_DONE: UUID = 'a0000000-0000-4000-8000-000000000009';

/** The scene plus the Sunday 13 run the athlete did (70', 12,4 km). */
function withSundayDone(): FakeState {
  const state = scene();
  state.workouts.push(workout({ id: SUN_DONE, date: '2026-12-13', startTime: '08:00', title: 'Rodaje largo', durationMin: 75, status: 'completed', completed: { durationMin: 70, distanceM: 12400, avgHr: 148, source: 'garmin' } }));
  return state;
}

/** A flat change as the model writes it (every field present). */
const flat = (o: Partial<FlatChange>): FlatChange =>
  ({ op: 'update', workoutId: null, reason: 'x', date: null, startTime: null, sport: null, title: null, description: null, durationMin: null, distanceM: null, intensity: null, isKey: null, steps: null, objective: null, keys: null, success: null, planB: null, ...o }) as FlatChange;
const step = (kind: WorkoutStep['kind'], durationMin: number, repeat: number | null = null) => ({ kind, durationMin, distanceM: null, repeat, intensity: null, cue: null, leg: null });

// 1 ───────────────────────────────────────────────────────────────────────────────────────────
test('1. a mentioned past day shows what was really done that day, never the next Sunday', async () => {
  const seen: ClaudeRequest[] = [];
  await run(withSundayDone(), sequence([answer('Hiciste 70 minutos.')], seen), '¿Cuánto hice el domingo?');
  const text = first(seen);
  assert.match(text, /«el domingo» = domingo 13 dic[^\n]*\n\s+hecha: carrera «Rodaje largo» 70' · 12,4 km · 5:39 \/km · FC media 148 ppm/);
});

test('1. a day to come lists its sessions with id, hour and minutes, its quedadas and its busy hours', async () => {
  const state = scene();
  state.busy.push({ id: 'b1', userId: USER, start: '2026-12-17T11:00:00.000Z', end: '2026-12-17T12:00:00.000Z', title: 'Dentista' });
  const seen: ClaudeRequest[] = [];
  await run(state, sequence([answer('Tienes dos.')], seen), '¿Qué tengo el jueves?');
  const text = first(seen);
  assert.match(text, /«el jueves» = jueves 17 dic[^\n]*\n\s+por venir: w\d+ sin hora carrera «Rodaje de vuelta» 35'/);
  assert.match(text, /por venir: w\d+ 19:00 carrera «Rodaje con Nico» 60'/);
  assert.match(text, /ocupado: 12:00-13:00/);
});

// 2 ───────────────────────────────────────────────────────────────────────────────────────────
/** History of run weeks that gives a cap of 3 h 04 (the peak was 2 h 40) and 3 h of run already planned. */
function withRunCap(): FakeState {
  const state = scene();
  state.workouts.push(
    workout({ date: '2026-12-02', title: 'Carrera', durationMin: 100, status: 'completed', completed: { durationMin: 100, source: 'garmin' } }),
    workout({ date: '2026-12-09', title: 'Carrera', durationMin: 160, status: 'completed', completed: { durationMin: 160, source: 'garmin' } }),
  );
  return state;
}

test('2. SEMANA says how much run still fits, already subtracted', async () => {
  const seen: ClaudeRequest[] = [];
  await run(withRunCap(), sequence([answer('Vale.')], seen), 'Pasa la tirada larga al viernes');
  assert.match(first(seen), /tope de carrera a pie 3 h 04 \(3 h entre lo hecho y lo planificado → como mucho 4' más\)/);
});

test('2. the repair of a broken run cap names the most that run can have', async () => {
  const add = change({ op: 'add', date: '2026-12-18', startTime: '07:00', sport: 'run', title: 'Rodaje', durationMin: 60, intensity: 'endurance' });
  const seen: ClaudeRequest[] = [];
  await run(withRunCap(), sequence([answer('Te propongo añadir un rodaje el viernes.', [add])], seen), 'Añádeme un rodaje el viernes');
  assert.equal(seen.length, 2);
  const repair = messageText(seen[1].messages[seen[1].messages.length - 1]);
  assert.match(repair, /«Rodaje» \(60' de carrera\): baja esa carrera a 4' como máximo o usa otro deporte/);
});

// 3 ───────────────────────────────────────────────────────────────────────────────────────────
test('3. a change that still breaks the run cap after the repair is removed by code and narrated', async () => {
  const add = change({ op: 'add', date: '2026-12-18', startTime: '07:00', sport: 'run', title: 'Rodaje', durationMin: 60, intensity: 'endurance' });
  const { rec, job } = await run(withRunCap(), sequence([answer('Te propongo añadir un rodaje el viernes.', [add])]), 'Añádeme un rodaje el viernes');
  assert.equal(rec.proposals.length, 0);
  assert.match(job.reply ?? '', /No he podido añadir «Rodaje»[^.]*: con él te pasabas del tope de carrera a pie de la semana\./);
});

test('3. a change that steps on another session is removed; the good one stays', async () => {
  const w = await shortIds(scene());
  const overlap = change({ op: 'add', date: '2026-12-17', startTime: '19:15', sport: 'bike', title: 'Rodillo', durationMin: 30, intensity: 'endurance' });
  const fine = change({ op: 'move', workoutId: w(SUN_EASY), date: '2026-12-21' });
  const { rec, job } = await run(scene(), sequence([answer('Te propongo dos cambios.', [overlap, fine])]), 'Añade un rodillo el jueves por la tarde y pasa el rodaje del domingo al lunes');
  assert.deepEqual(rec.proposals[0].changes.map((c) => c.op), ['move']);
  assert.match(job.reply ?? '', /No he podido añadir «Rodillo»[^.]*: se solapaba con otra sesión tuya/);
});

// 4 ───────────────────────────────────────────────────────────────────────────────────────────
test('4. a busy hour that the model does not solve: code says it and offers the hours that fit', async () => {
  const state = scene();
  // 16:00–17:00 UTC = 17:00–18:00 in Madrid on Wednesday 16.
  state.busy.push({ id: 'b1', userId: USER, start: '2026-12-16T16:00:00.000Z', end: '2026-12-16T17:00:00.000Z', title: 'Dentista' });
  const w = await shortIds(state);
  const toFive = answer('Te propongo la bici a las 17:00.', [change({ op: 'move', workoutId: w(WED_BIKE), date: '2026-12-16', startTime: '17:00' })]);
  const nothing = answer('Te propongo la bici a las 17:00.', [change({ op: 'update', workoutId: w(WED_BIKE), date: '2026-12-16', startTime: null, title: 'Rodillo suave', durationMin: 50, intensity: 'endurance' })]);
  const { rec, job } = await run(state, sequence([toFive, nothing]), 'Ponme la bici del miércoles a las 5 de la tarde');
  assert.equal(rec.proposals.length, 0);
  assert.equal(job.reply, 'Mañana a las 17:00 tienes algo en el calendario. Te cabe a las 16:00 o a las 18:00.');
  assert.deepEqual(job.extras?.options, ['A las 16:00', 'A las 18:00']);
});

test('4. the free hours are the closest ones where the session fits, and the athlete\'s other sessions count', async () => {
  const state = scene();
  state.busy.push({ id: 'b1', userId: USER, start: '2026-12-17T16:00:00.000Z', end: '2026-12-17T17:00:00.000Z', title: 'x' });
  const context = await buildPlanningContext(fakeStore(state), { userId: USER, weekStart: WEEK, now: NOW(), detail: 'concise', includeNextWeek: true });
  // Thursday: busy 17:00-18:00 and the quedada 19:00-20:00.
  const others = state.workouts;
  assert.deepEqual(freeStarts('2026-12-17', 50, '17:00', context, others), ['16:00', '18:00']);
  assert.deepEqual(freeStarts('2026-12-17', 90, '17:00', context, others), ['15:30', '20:00']);
});

test('4. a dropped update is named without the list of fields', async () => {
  const state = scene();
  const w = await shortIds(state);
  const context = await buildPlanningContext(fakeStore(state), { userId: USER, weekStart: WEEK, now: NOW(), detail: 'concise', includeNextWeek: true });
  const update = { op: 'update' as const, workoutId: WED_BIKE, reason: 'x', patch: { startTime: '17:00', durationMin: 50, intensity: 'endurance' as const, title: 'Rodillo suave' } };
  assert.match(describeChange(update, state.workouts, context.today), /\(.+\)$/);
  assert.equal(describeChange(update, state.workouts, context.today, true), 'cambiar «Rodillo suave» de mañana');
  assert.ok(w(WED_BIKE));
});

// 5 ───────────────────────────────────────────────────────────────────────────────────────────
const longRide = (): ReturnType<typeof workout> => workout({ id: SAT_LONG, date: '2026-12-19', startTime: null, sport: 'bike', title: 'Tirada larga', durationMin: 120, intensity: 'endurance', steps: [{ kind: 'warmup', durationMin: 20 }, { kind: 'work', durationMin: 80 }, { kind: 'cooldown', durationMin: 20 }] });

test('5. «ponlas a las 13:30»: an update with every field and invented series is just a move', () => {
  const full = flat({ workoutId: SAT_LONG, date: '2026-12-19', startTime: '13:30', sport: 'bike', title: 'Tirada larga', durationMin: 120, intensity: 'endurance', steps: [step('work', 30, 5)], objective: 'x', keys: ['y'], success: 'z', planB: 'w' });
  const [tidy] = tidyChanges([full], [longRide()]);
  assert.equal(tidy.op, 'move');
  assert.equal(tidy.startTime, '13:30');
  assert.equal(tidy.steps, null);
  assert.equal(tidy.objective, null);
});

test('5. only the length changes: the original structure is kept, rescaled', () => {
  const shorter = flat({ workoutId: SAT_LONG, durationMin: 90, steps: [step('work', 30, 5)], objective: 'inventado' });
  const [short] = tidyChanges([shorter], [longRide()]);
  assert.equal(short.op, 'update');
  const sum = (short.steps ?? []).reduce((t, s) => t + (s.durationMin ?? 0) * (s.repeat ?? 1), 0);
  assert.ok(Math.abs(sum - 90) <= 1, `shorter ${sum}`);
  assert.equal(short.objective, null);
  const [long] = tidyChanges([flat({ workoutId: SAT_LONG, durationMin: 140 })], [longRide()]);
  assert.equal((long.steps ?? []).reduce((t, s) => t + (s.durationMin ?? 0) * (s.repeat ?? 1), 0), 140);
});

test('5. a new structure that does not add up to the length is dropped: no steps beat false steps', () => {
  const invented = flat({ op: 'add', date: '2026-12-18', sport: 'run', title: 'Series', durationMin: 50, steps: [step('warmup', 10), step('work', 30, 5)] });
  assert.equal(tidyChanges([invented], [])[0].steps, null);
  const honest = flat({ op: 'add', date: '2026-12-18', sport: 'run', title: 'Series', durationMin: 50, steps: [step('warmup', 10), step('work', 5, 6), step('cooldown', 10)] });
  assert.equal(tidyChanges([honest], [])[0].steps?.length, 3);
});

test('5. job level: the proposal carries a plain move', async () => {
  const state = scene();
  const w = await shortIds(state);
  const full = change({ op: 'update', workoutId: w(SAT_LONG), date: '2026-12-19', startTime: '13:30', sport: 'bike', title: 'Tirada larga', durationMin: 120, intensity: 'endurance' });
  const { rec } = await run(state, sequence([answer('Te propongo pasar «Tirada larga» a las 13:30.', [full])]), 'Ponla a las 13:30');
  assert.equal(rec.proposals[0].changes[0].op, 'move');
});

// 6 ───────────────────────────────────────────────────────────────────────────────────────────
test('6. a day with a commitment is blocked: directive, repair, and the change that puts something there is removed', async () => {
  const state = scene();
  const w = await shortIds(state);
  const toSunday = answer('Te propongo pasar «Tirada larga» al domingo.', [change({ op: 'move', workoutId: w(SAT_LONG), date: '2026-12-20' })]);
  const seen: ClaudeRequest[] = [];
  const { rec, job } = await run(state, sequence([toSunday], seen), 'El domingo tengo una boda, ¿qué hago con la tirada larga del sábado?');
  assert.match(first(seen), /NO PUEDE entrenar: domingo 20 dic \(boda\)\. No pongas ninguna sesión ese día/);
  assert.equal(seen.length, 2, 'one repair');
  assert.match(messageText(seen[1].messages[seen[1].messages.length - 1]), /NO puede entrenar ese día \(boda\)/);
  assert.equal(rec.proposals.length, 0);
  assert.match(job.reply ?? '', /No he podido pasar «Tirada larga» del sábado[^.]*: has dicho que ese día no puedes entrenar \(boda\)\./);
});

test('6. moving something inside the blocked day without an hour counts too; with an hour only that stretch is blocked', async () => {
  const state = scene();
  const w = await shortIds(state);
  const inside = answer('Te propongo mover el rodaje.', [change({ op: 'move', workoutId: w(SUN_EASY), date: '2026-12-20', startTime: '09:00' })]);
  const { rec } = await run(state, sequence([inside]), 'El domingo tengo una boda, no sé qué hacer con el rodaje');
  assert.equal(rec.proposals.length, 0);
  const [slot] = blockedSlots('El sábado juego al pádel a las 19:00', '2026-12-15');
  assert.deepEqual([slot.date, slot.from, slot.to, slot.why], ['2026-12-19', 19 * 60, 20 * 60 + 30, 'padel']);
  assert.match(blockedDirective([slot]), /sábado 19 dic de 19:00 a 20:30 \(padel\)\. No pongas ninguna sesión en esa franja/);
  assert.equal(hitsBlocked(slot, '2026-12-19', '17:00', 45), false);
  assert.equal(hitsBlocked(slot, '2026-12-19', '19:30', 45), true);
  assert.equal(hitsBlocked(slot, '2026-12-19', null, 45), false);
  assert.deepEqual(blockedSlots('Mañana puedo entrenar todo el día', '2026-12-15'), []);
  assert.deepEqual(blockedSlots('Al final no puedo ir con Nico el jueves', '2026-12-15'), []);
});

// 7 ───────────────────────────────────────────────────────────────────────────────────────────
test('7. the destination can be said before the session', () => {
  const workouts = [{ id: 'a', date: '2026-12-19', title: 'Fondo', sport: 'bike' }, { id: 'b', date: '2026-12-20', title: 'Rodaje largo', sport: 'run' }];
  const changes: PlanChange[] = [
    { op: 'move', workoutId: 'a', toDate: '2026-12-20', reason: 'x' },
    { op: 'move', workoutId: 'b', toDate: '2026-12-19', reason: 'x' },
  ];
  assert.deepEqual(replyProblems('Te propongo pasar al domingo el fondo y al sábado el rodaje largo.', changes, [], '2026-12-15', workouts), []);
  assert.equal(replyProblems('Te propongo pasar al sábado el fondo y al domingo el rodaje largo.', changes, [], '2026-12-15', workouts).length, 2);
});

test('7. the day the text says must be the day of the change', async () => {
  const state = scene();
  const w = await shortIds(state);
  const toSunday = [change({ op: 'move', workoutId: w(SAT_LONG), date: '2026-12-20' })];
  const bad = answer('Te propongo pasar el fondo de bici al sábado.', toSunday);
  const seen: ClaudeRequest[] = [];
  await run(state, sequence([bad], seen), 'Pasa el fondo de bici a otro día');
  assert.equal(seen.length, 2);
  assert.match(messageText(seen[1].messages[seen[1].messages.length - 1]), /Dices que «Tirada larga» va al sábado y el cambio la lleva a domingo 20 dic/);
  const fine = answer('Te propongo pasar «Tirada larga» al domingo.', toSunday);
  const calm: ClaudeRequest[] = [];
  await run(state, sequence([fine], calm), 'Pasa el fondo de bici a otro día');
  assert.equal(calm.length, 1);
});

test('7. verify unit: titles and a plain sport word, and nothing flagged when they agree', () => {
  const known = [{ id: SAT_LONG, date: '2026-12-19', title: 'Tirada larga', sport: 'bike' }];
  const move = [{ op: 'move' as const, workoutId: SAT_LONG, toDate: '2026-12-20', reason: 'x' }];
  assert.equal(replyProblems('Te propongo pasar «Tirada larga» al sábado.', move, [], '2026-12-15', known).filter((p) => /va al sábado/.test(p)).length, 1);
  assert.equal(replyProblems('Te propongo pasar «Tirada larga» al domingo.', move, [], '2026-12-15', known).filter((p) => /Dices que/.test(p)).length, 0);
  assert.equal(replyProblems('Te propongo pasar «Tirada larga» del sábado al domingo.', move, [], '2026-12-15', known).filter((p) => /Dices que/.test(p)).length, 0);
});

// 8 ───────────────────────────────────────────────────────────────────────────────────────────
test('8. «mañana sábado» when tomorrow is Wednesday keeps the day, with or without changes', async () => {
  assert.equal(fixRelativeDays('el fondo de mañana sábado', '2026-12-15'), 'el fondo del sábado');
  assert.equal(fixRelativeDays('Mañana sábado toca fondo', '2026-12-15'), 'El sábado toca fondo');
  assert.equal(fixRelativeDays('mañana miércoles toca rodillo', '2026-12-15'), 'mañana miércoles toca rodillo');
  const { job } = await run(scene(), sequence([answer('El fondo de mañana sábado dura 2 h.')]), '¿Cuánto dura el fondo?');
  assert.equal(job.reply, 'El fondo del sábado dura 2 h.');
});

// 9 ───────────────────────────────────────────────────────────────────────────────────────────
test('9. a quedada is never deleted from the plan: directive, and the change falls with the way to do it in the app', async () => {
  const w = await shortIds(scene());
  const del = answer('Te propongo quitar «Rodaje con Nico» del jueves.', [change({ op: 'delete', workoutId: w(THU_NICO) })]);
  const seen: ClaudeRequest[] = [];
  const { rec, job } = await run(scene(), sequence([del], seen), 'Al final no puedo ir con Nico el jueves');
  assert.match(first(seen), /QUEDADA: «Rodaje con Nico» con Nico pasado mañana \(jueves 17 dic\)/);
  assert.match(first(seen), /No la quites ni la muevas desde el plan/);
  assert.equal(rec.proposals.length, 0);
  assert.match(job.reply ?? '', /es una quedada con Nico/);
  assert.match(job.reply ?? '', /elige «Ya no puedo ir»/);
});

test('9. the way to leave it depends on the role: organizer, invited or accepted', () => {
  const base = { id: JOINT, date: '2026-12-17', startTime: '19:00', sport: 'run' as const, title: 'x', durationMin: 60, status: 'confirmed' as const, location: null, myWorkoutId: null, partners: [{ name: 'Nico', status: 'accepted' }], organizerName: 'Nico' };
  assert.match(jointHowTo({ ...base, myStatus: 'accepted', iOrganize: true }), /«···», elige «Cambiar».*«Cancelar quedada»/);
  assert.match(jointHowTo({ ...base, myStatus: 'invited', iOrganize: false }), /pulsa «No»/);
  assert.match(jointHowTo({ ...base, myStatus: 'accepted', iOrganize: false }), /elige «Ya no puedo ir»/);
});

test('9. a really ill athlete rests, but the quedada of tomorrow is not deleted from the plan', async () => {
  const state = scene();
  state.workouts = state.workouts.map((x) => (x.id === THU_NICO ? { ...x, date: '2026-12-16' } : x));
  state.joint[0] = { ...state.joint[0], date: '2026-12-16' };
  const w = await shortIds(state);
  const all = answer('Descansa: te propongo quitar la natación, el rodillo y la quedada.', [change({ op: 'delete', workoutId: w(TUE_SWIM) }), change({ op: 'delete', workoutId: w(WED_BIKE) }), change({ op: 'delete', workoutId: w(THU_NICO) })]);
  const seen: ClaudeRequest[] = [];
  const { rec } = await run(state, sequence([all], seen), 'Me encuentro fatal, tengo fiebre');
  const text = first(seen);
  assert.ok(!new RegExp(`${w(THU_NICO)} «Rodaje con Nico»`).test(text.split('ENFERMEDAD')[1]?.split('\n')[0] ?? ''), 'the quedada is not in the list to delete');
  assert.match(text, /Las quedadas \(«Rodaje con Nico» mañana\) NO las quites desde el plan/);
  assert.deepEqual(rec.proposals[0].changes.map((c) => c.op), ['delete', 'delete']);
});

// 11 ──────────────────────────────────────────────────────────────────────────────────────────
test('11. undo without a stored proposal but with an applied one in the conversation: the directive uses what it says', async () => {
  const note = '[Propuesta aplicada: 1) mover «Tirada larga» al vie 18 dic (2026-12-18) — «descanso»]';
  const history = [
    { role: 'user' as const, content: 'Pasa la tirada larga al viernes' },
    { role: 'assistant' as const, content: `Vale, te la dejo el viernes.\n\n${note}` },
  ];
  assert.equal(appliedNote(history), note);
  assert.equal(appliedNote([{ role: 'assistant', content: 'Hola [Propuesta pendiente: 1) quitar x]' }]), null);
  const seen: ClaudeRequest[] = [];
  await run(scene(), sequence([answer('Vale.')], seen), 'Deshaz lo último', { history });
  const text = first(seen);
  assert.match(text, /PARA DESHACER \(la base de datos no guarda cómo estaba, pero la conversación dice que se aplicó esto\)/);
  assert.ok(text.includes(note));
  assert.ok(!/No hay ninguna propuesta reciente/.test(text));
  assert.match(text, /Si no se lee el día de origen, pregúntale el día/);
});

// 12 ──────────────────────────────────────────────────────────────────────────────────────────
test('12. the coach asks for a low temperature and the Workers AI port sends it', async () => {
  const seen: ClaudeRequest[] = [];
  await run(scene(), sequence([answer('Vale.')], seen), 'Hola');
  assert.equal(seen[0].temperature, 0.2);
  const req = { ...seen[0], temperature: 0.2 };
  assert.equal(chatBody(req, 'm').temperature, 0.2);
  assert.ok(!('temperature' in chatBody({ ...seen[0], temperature: undefined }, 'm')));
  void FRIEND;
});
