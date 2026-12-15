/**
 * Second round of the coach brain (after trying 27 situations with the real small model): one
 * test per point. Scene of testing/coach-scene.ts: Tuesday 15-12-2026 16:01.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPlanningContext } from '../planning/context.ts';
import { answer, change, MON_DONE, NOW, run, scene, SAT_LONG, sequence, shortIds, SUN_EASY, THU_OWN, TUE_SWIM, WED_BIKE, WEEK } from '../testing/coach-scene.ts';
import { emptyState, fakeStore, USER, workout } from '../testing/fakes.ts';
import type { FakeState } from '../testing/fakes.ts';
import type { UUID } from '../types.ts';
import { wantsPlanChange } from './intent.ts';
import { dropHint, friendlyReason } from './validate.ts';
import { buildCoachMessages } from './messages.ts';
import { messageText } from './ports.ts';
import type { ClaudeRequest } from './ports.ts';
import { buildSystemPrompt, promptBlocks } from './prompt.ts';
import { shortIdsFor } from './short-ids.ts';
import { topicsOf } from './topics.ts';
import { beforeOf, undoSection } from './undo.ts';

const first = (seen: ClaudeRequest[]): string => messageText(seen[0].messages[0]);
const WED_STRENGTH: UUID = 'a0000000-0000-4000-8000-000000000008';

/** The scene plus a second planned session on Wednesday (strength at 18:00). */
function twoOnWednesday(): FakeState {
  const state = scene();
  state.workouts.push(workout({ id: WED_STRENGTH, date: '2026-12-16', startTime: '18:00', sport: 'strength', title: 'Fuerza', durationMin: 40 }));
  return state;
}

// 2 ───────────────────────────────────────────────────────────────────────────────────────────
test('2. week_plans back the text: «No he podido preparar ese cambio» never replaces a good answer', async () => {
  const weekPlans = [{ week_start: '2026-12-28', kind: 'recovery', target_minutes: null, note: 'Descarga antes de Reyes' }];
  const reply = 'Te propongo pasar la semana del 28 a descarga para llegar fresco a enero.';
  const { job } = await run(scene(), sequence([answer(reply, [], { week_plans: weekPlans })]), 'Planifica la semana del 28 en descarga');
  assert.equal(job.reply, reply);
  assert.equal(job.extras?.weekPlans?.length, 1);
});

test('2. a question without changes keeps the model text, even if it talks like a proposal', async () => {
  const reply = 'Vas bien: llevas 35 minutos y la semana es de descarga.';
  const { job } = await run(scene(), sequence([answer(reply)]), '¿Cómo voy esta semana?');
  assert.equal(job.reply, reply);
});

// 3 ───────────────────────────────────────────────────────────────────────────────────────────
test('3. ids and apologies never reach the athlete: one repair that says he has not seen the answer, then code cleans', async () => {
  const state = scene();
  const w = await shortIds(state);
  const bad = answer(`Tienes razón, me he liado con los IDs. Te propongo mover la sesión ${w(SAT_LONG)} al viernes.`, [change({ workoutId: w(SAT_LONG), date: '2026-12-18', reason: `Mover ${w(SAT_LONG)} para descansar` })], {
    summary: `Mover ${w(SAT_LONG)}`,
    options: [w(SAT_LONG), 'Baja la carga'],
  });
  const seen: ClaudeRequest[] = [];
  const { rec, job } = await run(state, sequence([bad], seen), 'Pasa la tirada larga al viernes');
  assert.equal(seen.length, 2);
  assert.match(messageText(seen[1].messages[seen[1].messages.length - 1]), /NO ha visto tu respuesta anterior/);
  const everything = [job.reply ?? '', ...(job.extras?.options ?? []), rec.proposals[0].summary, ...rec.proposals[0].changes.map((c) => c.reason)].join('\n');
  assert.ok(!/\bw\d{1,2}\b/i.test(everything), everything);
  assert.ok(!/tienes raz[oó]n|me he liado/i.test(everything), everything);
  assert.match(job.reply ?? '', /«Tirada larga» del sábado/);
});

// 4 ───────────────────────────────────────────────────────────────────────────────────────────
test('4. options are answers of the athlete: the ones with ¿ or ? are dropped', async () => {
  const out = answer('¿Quieres que baje la carga esta semana?', [], { options: ['¿Bajo la carga de la semana?', 'Baja la carga', 'Prefieres otra hora?', 'Mantén el plan'] });
  const { job } = await run(scene(), sequence([out]), 'Estoy cansado');
  assert.deepEqual(job.extras?.options, ['Baja la carga', 'Mantén el plan']);
  assert.match(buildSystemPrompt({ mode: 'chat', topics: new Set(['status']) }), /DEL ATLETA[\s\S]*Solo opciones que valgan para ESTA pregunta/);
});

// 5 ───────────────────────────────────────────────────────────────────────────────────────────
test('5. «quita la de mañana» with two sessions: the directive lists them, and the code asks when the model still touches both', async () => {
  const state = twoOnWednesday();
  const w = await shortIds(state);
  const both = answer('Te propongo quitar el rodillo y la fuerza de mañana.', [change({ op: 'delete', workoutId: w(WED_BIKE) }), change({ op: 'delete', workoutId: w(WED_STRENGTH) })]);
  const seen: ClaudeRequest[] = [];
  const { rec, job } = await run(state, sequence([both], seen), 'Quita la de mañana');
  assert.match(first(seen), /AMBIGUO: mañana hay dos sesiones: (?=.*«Rodillo suave»)(?=.*«Fuerza»)/);
  assert.equal(seen.length, 2, 'one repair');
  assert.equal(rec.proposals.length, 0);
  assert.match(job.reply ?? '', /Mañana tienes dos sesiones: «Rodillo suave» y «Fuerza»\. ¿A cuál te refieres\?/);
  assert.deepEqual(job.extras?.options, ['Rodillo suave', 'Fuerza']);
});

test('5. a model that asks is accepted without repair; a named or timed session is not ambiguous', async () => {
  const asks = answer('Mañana tienes el rodillo y la fuerza. ¿Cuál quito?', [], { options: ['Rodillo suave', 'Fuerza'] });
  const seen: ClaudeRequest[] = [];
  const { job } = await run(twoOnWednesday(), sequence([asks], seen), 'Quita la sesión de mañana');
  assert.equal(seen.length, 1);
  assert.deepEqual(job.extras?.options, ['Rodillo suave', 'Fuerza']);
  for (const message of ['Quita la de fuerza de mañana', 'Quita la de mañana de las 18:00', 'Quita la de mañana por la tarde', 'Quita las de mañana']) {
    const s: ClaudeRequest[] = [];
    await run(twoOnWednesday(), sequence([answer('Vale.')], s), message);
    assert.ok(!/AMBIGUO/.test(first(s)), message);
  }
});

test('5. «la mía» leaves a quedada out of the candidates', async () => {
  const seen: ClaudeRequest[] = [];
  await run(scene(), sequence([answer('Vale.')], seen), 'Quita la mía del jueves');
  assert.ok(!/AMBIGUO/.test(first(seen)), 'own session + quedada: one candidate');
});

// 6 ───────────────────────────────────────────────────────────────────────────────────────────
test('6. move + delete + add of the same session becomes one move, with no repair and no narration', async () => {
  const state = scene();
  const w = await shortIds(state);
  const messy = answer('Te propongo pasar el rodillo suave al viernes.', [
    change({ op: 'move', workoutId: w(WED_BIKE), date: '2026-12-18' }),
    change({ op: 'delete', workoutId: w(WED_BIKE) }),
    change({ op: 'add', date: '2026-12-18', sport: 'bike', title: 'Rodillo suave', durationMin: 50, intensity: 'endurance' }),
  ]);
  const seen: ClaudeRequest[] = [];
  const { rec, job } = await run(state, sequence([messy], seen), 'Pasa el rodillo al viernes');
  assert.equal(seen.length, 1);
  assert.deepEqual(rec.proposals[0].changes.map((c) => c.op), ['move']);
  assert.ok(!/No he podido/.test(job.reply ?? ''));
});

// 7 ───────────────────────────────────────────────────────────────────────────────────────────
test('7. a change that changes nothing is a useful drop: the reason is plain and the hint says how to do it', () => {
  const error = 'changes[0]: no cambia nada (misma fecha y hora)';
  assert.equal(friendlyReason(error), 'ese cambio dejaba la sesión como estaba');
  assert.match(dropHint(error) ?? '', /pasarla a otro tipo de sesión \(por ejemplo a rodillo\) usa update con title\/description/);
  assert.equal(dropHint('otra cosa'), undefined);
});

// 8 ───────────────────────────────────────────────────────────────────────────────────────────
test('8. undo: it counts as a change request, the proposal keeps the previous state and the dossier writes the inverse', async () => {
  for (const m of ['Deshaz lo último', 'déjalo como estaba', 'Vuelve a ponerlo donde estaba', 'ponlo como estaba']) assert.equal(wantsPlanChange(m), true, m);
  assert.ok(topicsOf('Deshaz lo último', { friends: [] }).has('undo'));

  const state = scene();
  const w = await shortIds(state);
  const seen: ClaudeRequest[] = [];
  const { job } = await run(state, sequence([answer('Te propongo pasar el rodillo al viernes.', [change({ workoutId: w(WED_BIKE), date: '2026-12-18' })])], seen), 'Pasa el rodillo al viernes');
  assert.deepEqual(job.extras?.before, [{ workoutId: WED_BIKE, date: '2026-12-16', startTime: null, sport: 'bike', title: 'Rodillo suave', durationMin: 50, intensity: 'endurance' }]);

  // Accepted proposal that moved the rodillo to Friday; the athlete asks to undo.
  const moved = scene();
  moved.workouts = moved.workouts.map((x) => (x.id === WED_BIKE ? { ...x, date: '2026-12-18' } : x));
  moved.proposals.push({ id: 'p1' as UUID, userId: USER, kind: 'chat', source: 'ai_coach', weekStart: WEEK, summary: 'Rodillo al viernes', changes: [{ op: 'move', workoutId: WED_BIKE, toDate: '2026-12-18', reason: 'x' }], model: 'm', status: 'applied', createdAt: '2026-12-15T10:00:00.000Z' });
  moved.coachJobs.push({ id: 'j1' as UUID, userId: USER, message: 'Pasa el rodillo al viernes', reply: 'ok', status: 'done', proposalId: 'p1' as UUID, extras: { before: job.extras?.before }, createdAt: '2026-12-15T10:00:00.000Z' });
  const s2: ClaudeRequest[] = [];
  await run(moved, sequence([answer('Vale.')], s2), 'Deshaz lo último');
  const text = first(s2);
  assert.match(text, /PARA DESHACER la última propuesta aceptada/);
  assert.match(text, /w\d+ estaba en «Rodillo suave» miércoles 16 dic.*move w\d+ a 2026-12-16/);
  assert.match(text, /El atleta pide DESHACER/);
});

test('8. undo with a pending proposal or none says there is nothing to undo; a missing «before» asks the day', async () => {
  const context = await buildPlanningContext(fakeStore(scene()), { userId: USER, weekStart: WEEK, now: NOW(), detail: 'concise', includeNextWeek: true });
  const ids = shortIdsFor(context);
  const view = (status: 'pending' | 'applied', before?: never[]) => [{ id: 'p' as UUID, source: 'ai_coach' as const, kind: 'chat' as const, summary: 'x', status, weekStart: WEEK, changes: [{ op: 'move' as const, workoutId: WED_BIKE, date: '2026-12-18', title: null }], ...(before ? { before } : {}), createdAt: '', ago: 'hace 1 h' }];
  assert.match(undoSection([], context.agenda, ids), /No hay ninguna propuesta reciente/);
  assert.match(undoSection(view('pending'), context.agenda, ids), /sigue pendiente[\s\S]*descarte/);
  assert.match(undoSection(view('applied'), context.agenda, ids), /NO consta cómo estaba[\s\S]*pregúntale el día/);
  assert.deepEqual(beforeOf([{ op: 'add', workout: { date: '2026-12-18', sport: 'run', title: 'X', durationMin: 30, intensity: 'endurance' }, reason: 'x' }], []), []);
});

test('9b. a past fact next to a future day does not make the future day «past»', async () => {
  for (const message of ['Ayer salí a correr; mueve las series del jueves al viernes', 'Hice 2 h de bici el domingo y quiero cambiar el rodaje del jueves']) {
    const s: ClaudeRequest[] = [];
    await run(scene(), sequence([answer('Vale.')], s), message);
    assert.ok(!/FECHA PASADA/.test(first(s)), message);
  }
});

// 9 ───────────────────────────────────────────────────────────────────────────────────────────
test('9. a session of the past cannot be planned: the directive names the real route of the app', async () => {
  const seen: ClaudeRequest[] = [];
  await run(scene(), sequence([answer('Vale.')], seen), 'Mete una natación el lunes pasado que se me olvidó apuntarla');
  const text = first(seen);
  assert.match(text, /FECHA PASADA/);
  assert.match(text, /«Añadir» › «Entreno»[\s\S]*«Hecho»/);
  for (const message of ['Mete una natación el jueves', 'Ayer no pude, pasa la de hoy a mañana', 'Ayer me lesioné la rodilla y no puedo entrenar']) {
    const s: ClaudeRequest[] = [];
    await run(scene(), sequence([answer('Vale.')], s), message);
    assert.ok(!/FECHA PASADA/.test(first(s)), message);
  }
});

// 10 ──────────────────────────────────────────────────────────────────────────────────────────
test('10. really ill: rest today and tomorrow (delete), not «suavizar»; mild symptoms keep the usual rule', async () => {
  const state = scene();
  const w = await shortIds(state);
  const seen: ClaudeRequest[] = [];
  const out = answer('Descansa hoy y mañana: te propongo quitar la natación y el rodillo. Esto no es un diagnóstico; consulta a un profesional si sigues mal.', [change({ op: 'delete', workoutId: w(TUE_SWIM) }), change({ op: 'delete', workoutId: w(WED_BIKE) })]);
  const { rec } = await run(state, sequence([out], seen), 'Me encuentro fatal, creo que me estoy poniendo malo');
  const text = first(seen);
  assert.match(text, /ENFERMEDAD: .*Hoy y mañana descanso total.*«Técnica» \(hoy\).*«Rodillo suave» \(mañana\)/);
  assert.equal(seen[0].effort, 'medium', 'it must produce changes');
  assert.deepEqual(rec.proposals[0].changes.map((c) => c.op), ['delete', 'delete']);
  assert.match(buildSystemPrompt({ mode: 'chat', topics: new Set(['health']) }), /hoy y mañana DESCANSO TOTAL/);
  const mild: ClaudeRequest[] = [];
  await run(scene(), sequence([answer('Algo suave.')], mild), 'Tengo mocos');
  assert.ok(!/ENFERMEDAD:/.test(first(mild)));
});

// 11 ──────────────────────────────────────────────────────────────────────────────────────────
test('11. status questions: days to the race and the real figures of what was done, never the plan as done', async () => {
  const state = scene();
  state.races.push({ id: 'r1' as UUID, userId: USER, name: 'Media de Valencia', date: '2027-02-14', distance: 'half', priority: 'A', goal: null } as never);
  state.workouts = state.workouts.map((x) => (x.id === MON_DONE ? { ...x, sport: 'run', completed: { durationMin: 70, distanceM: 12400, avgHr: 148, source: 'garmin' } } : x));
  const seen: ClaudeRequest[] = [];
  await run(state, sequence([answer('Vas bien.')], seen), '¿Voy bien para la media?');
  assert.match(seen[0].system, /cuánto falta para la carrera|faltan N días/);
  assert.match(seen[0].system, /REALES[\s\S]*nunca el objetivo ni el plan/);
  assert.match(first(seen), /faltan \d+ días/);
  assert.match(first(seen), /hecha: 70' · 12,4 km · 5:39 \/km · FC media 148 ppm/);
});

// 12 + 13 ─────────────────────────────────────────────────────────────────────────────────────
function withBody(): FakeState {
  const state = scene();
  state.checkins.push({ userId: USER, date: '2026-12-15', sleepQuality: 3, sleepHours: 6, fatigue: 4, soreness: 2, stress: 3, motivation: 4, habits: {}, notes: null });
  for (const [date, hrv, sleep] of [['2026-12-13', 60, 7.5], ['2026-12-14', 58, 6], ['2026-12-15', 55, 6]] as const) {
    state.metrics.push({ userId: USER, date, source: 'garmin', hrvMs: hrv, restingHr: 50, sleepHours: sleep, sleepScore: 70, bodyBattery: 40, trainingReadiness: 55, vo2max: 51, steps: 8000, stressAvg: 30, trainingStatus: 'productive' });
  }
  return state;
}

test('12. the dossier never shows a UUID or a camelCase field name, in any case', async () => {
  // Names the prompt itself explains: the keys of `changes` and the few data fields its rules refer to.
  const allowed = new Set(['workoutId', 'startTime', 'durationMin', 'distanceM', 'isKey', 'planB', 'runMaxMinutes', 'stressSleep', 'easeDays', 'suggestedBedtime', 'dryGaps', 'strongWindHours', 'windMaxKmh', 'gustMaxKmh', 'lastSync', 'refreshedNow', 'lastAttemptFailed', 'keyExpired']);
  const messages = ['¿Qué toca hoy?', 'Quita la de mañana', 'Deshaz lo último', 'Me encuentro fatal', 'Planifica las próximas semanas', '¿Cuánto bebo en la tirada larga?', 'Quedo con Nico el jueves'];
  for (const message of messages) {
    const seen: ClaudeRequest[] = [];
    await run(withBody(), sequence([answer('Vale.')], seen), message);
    const everything = [seen[0].system, ...seen[0].messages.map(messageText)].join('\n');
    assert.ok(!/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i.test(everything), `UUID in «${message}»`);
    const camel = [...new Set(everything.match(/\b[a-z]+(?:[A-Z][a-z0-9]+)+\b/g) ?? [])].filter((n) => !allowed.has(n));
    assert.deepEqual(camel, [], `camelCase in «${message}»`);
  }
});

test('12. thresholds, check-in and watch metrics read in Spanish with units', async () => {
  const seen: ClaudeRequest[] = [];
  await run(withBody(), sequence([answer('Vale.')], seen), '¿Cómo voy?');
  const text = first(seen);
  assert.match(text, /Umbrales: FTP 250 W, umbral de carrera 4:30 \/km, CSS de natación 1:40 \/100 m, FC de umbral 170 ppm/);
  assert.match(text, /Último check-in \(martes 15 dic\): calidad de sueño 3\/5, sueño 6 h, fatiga 4\/5/);
  assert.match(text, /Métricas del reloj \(últimas noches\): .*VFC 5\d ms.*FC en reposo 50 ppm/);
});

test('13. trends use the week and 7-day averages when ficha provides them', async () => {
  const seen: ClaudeRequest[] = [];
  await run(withBody(), sequence([answer('Vale.')], seen), '¿Cómo voy?');
  assert.match(first(seen), /Sueño: anoche 6 h · esta semana 6 h de media \(2 noches\)/);
});

// 14 ──────────────────────────────────────────────────────────────────────────────────────────
test('14. a plain move or remove carries neither prescription nor season; adding or planning does', () => {
  const blocks = (message: string, mode: 'chat' | 'plan_week' = 'chat') => promptBlocks({ mode, topics: topicsOf(message, { friends: [] }) });
  for (const m of ['Quita la de mañana', 'Pasa el rodillo al viernes', 'Cambia la hora de la natación a las 19:00']) {
    const b = blocks(m);
    assert.ok(b.includes('plan'), m);
    assert.ok(!b.includes('prescription') && !b.includes('season'), m);
  }
  for (const m of ['Añádeme un rodaje el jueves', 'Cambia la fuerza por una carrera suave', 'Me duele la rodilla']) assert.ok(blocks(m).includes('prescription'), m);
  assert.ok(blocks('Planifica las próximas semanas').includes('season'));
  assert.ok(blocks('Hola', 'plan_week').includes('prescription') && blocks('Hola', 'plan_week').includes('season'));
});

test('14. the system prompt of a plain move is much shorter than the full one', () => {
  const small = buildSystemPrompt({ mode: 'chat', topics: topicsOf('Quita la de mañana', { friends: [] }) });
  const full = buildSystemPrompt({ mode: 'plan_week', topics: new Set() });
  assert.ok(small.length < full.length * 0.5, `${small.length} vs ${full.length}`);
});

// The scene helpers must stay importable by other suites.
test('scene helpers are consistent', async () => {
  const w = await shortIds(scene());
  assert.ok([THU_OWN, SUN_EASY].every((id) => /^w\d+$/.test(w(id))));
  assert.ok(buildCoachMessages({ mode: 'chat', weekStart: WEEK, message: 'hola' }, await buildPlanningContext(fakeStore(emptyState()), { userId: USER, weekStart: WEEK, now: NOW(), detail: 'concise' }), {}).length > 0);
});
