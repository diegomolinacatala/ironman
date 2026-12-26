/**
 * Fourth round of the coach brain (logic errors seen in approved answers of the real model): one
 * test per point, each with the sentences that must trigger the rule and two that must not.
 * Scene of testing/coach-scene.ts: Tuesday 15-12-2026 16:01, bike on Wed 16 and Sat 19.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { answer, change, NOW, run, scene, sequence, shortIds, THU_NICO, THU_OWN, TUE_SWIM, WED_BIKE, SAT_LONG, SUN_EASY } from '../testing/coach-scene.ts';
import { workout } from '../testing/fakes.ts';
import type { FakeState } from '../testing/fakes.ts';
import { buildPlanningContext } from '../planning/context.ts';
import { EMPTY_ATHLETE_CONTEXT } from '../planning/domain/athleteContext.ts';
import { fakeStore, USER } from '../testing/fakes.ts';
import { shortIdsFor } from './short-ids.ts';
import type { PlanChange, UUID, Workout, WorkoutDraft } from '../types.ts';
import { messageText } from './ports.ts';
import type { ClaudeRequest } from './ports.ts';
import { jointDirective, jointHowTo } from './quedada-guard.ts';
import { painReport } from './pain.ts';
import { sportsOff } from './sport-off.ts';
import { saidInMessage, toLifeEventInsert } from './life-event.ts';
import { fitSport, sportFromTitle } from './sport-fit.ts';

const TODAY = '2026-12-15';
const first = (seen: ClaudeRequest[]): string => messageText(seen[0].messages[0]);
const NEXT_BIKE: UUID = 'a0000000-0000-4000-8000-0000000000a1';

/** The scene plus a bike session of the following week (Tue 22). */
function withNextWeekBike(): FakeState {
  const state = scene();
  state.workouts.push(workout({ id: NEXT_BIKE, date: '2026-12-22', startTime: null, sport: 'bike', title: 'Rodillo semana 2', durationMin: 60 }));
  return state;
}

// 1 ───────────────────────────────────────────────────────────────────────────────────────────
test('1. sportsOff: window by sport, «hasta el X» leaves X free, no date or rain does nothing', () => {
  assert.deepEqual(sportsOff('Se me ha roto la bici y no la tengo hasta el lunes', TODAY), [{ sport: 'bike', from: TODAY, to: '2026-12-21', until: true }]);
  assert.deepEqual(sportsOff('La piscina está cerrada hasta el domingo', TODAY), [{ sport: 'swim', from: TODAY, to: '2026-12-20', until: true }]);
  assert.deepEqual(sportsOff('Mi bici está en el taller este finde', TODAY), [{ sport: 'bike', from: '2026-12-19', to: '2026-12-21', until: false }]);
  assert.deepEqual(sportsOff('No tengo piscina mañana', TODAY), [{ sport: 'swim', from: '2026-12-16', to: '2026-12-17', until: false }]);
  assert.deepEqual(sportsOff('Me han robado la bici esta semana', TODAY), [{ sport: 'bike', from: TODAY, to: '2026-12-21', until: false }]);
  // Not a loss of the sport, or without a date: nothing.
  assert.deepEqual(sportsOff('No puedo salir con la bici, llueve mucho', TODAY), []);
  assert.deepEqual(sportsOff('Se me ha roto la bici', TODAY), []);
  assert.deepEqual(sportsOff('La piscina está genial, ¿qué tengo hasta el lunes?', TODAY), []);
});

test('1. the directive names the sport, the day it is back and the sessions it takes, with ids', async () => {
  const state = withNextWeekBike();
  const w = await shortIds(state);
  const seen: ClaudeRequest[] = [];
  await run(state, sequence([answer('Vale.')], seen), 'Se me ha roto la bici y no la tengo hasta el lunes');
  const text = first(seen);
  assert.match(text, /SIN BICI hasta el lunes 21 dic \(ese día ya la tiene\)\. Sesiones afectadas: /);
  assert.match(text, new RegExp(`${w(WED_BIKE)} «Rodillo suave»`));
  assert.match(text, new RegExp(`${w(SAT_LONG)} «Tirada larga»`));
  assert.doesNotMatch(text, new RegExp(`${w(NEXT_BIKE)} «Rodillo semana 2»\\s*\\(`), 'the bike of the week after is not affected');
  assert.match(text, /Cámbialas por otro deporte, muévelas a partir de ese día o quítalas\. Las demás sesiones de bici no se tocan por esto/);
});

test('1. a change that leaves the bike inside the window falls; deleting the bike of the week after falls too', async () => {
  const state = withNextWeekBike();
  const w = await shortIds(state);
  const keep = change({ op: 'update', workoutId: w(WED_BIKE), sport: 'run', title: 'Rodaje suave', reason: 'Sin bici' });
  const moveInside = change({ op: 'move', workoutId: w(SAT_LONG), date: '2026-12-18' });
  const deleteOutside = change({ op: 'delete', workoutId: w(NEXT_BIKE) });
  const { rec } = await run(state, sequence([answer('Te cambio el rodillo por carrera.', [keep, moveInside, deleteOutside])]), 'Se me ha roto la bici y no la tengo hasta el lunes');
  const ops = rec.proposals[0].changes;
  assert.equal(ops.length, 1);
  assert.equal(ops[0].op === 'update' && ops[0].patch.sport, 'run');
  assert.ok(!ops.some((c) => c.op === 'delete'), 'the bike of the week after stays');
});

test('1. the closed pool: the swim does not move to tomorrow, but it may go to the day it opens', async () => {
  const state = scene();
  const w = await shortIds(state);
  const tomorrow = change({ op: 'move', workoutId: w(TUE_SWIM), date: '2026-12-16' });
  const seen: ClaudeRequest[] = [];
  const bad = await run(state, sequence([answer('Te la paso a mañana.', [tomorrow])], seen), 'La piscina está cerrada hasta el domingo');
  assert.match(first(seen), /SIN PISCINA hasta el domingo 20 dic \(ese día ya está abierta\)\. Sesiones afectadas: .*«Técnica»/);
  assert.equal(bad.rec.proposals.length, 0);
  assert.match(bad.job.reply ?? '', /no tienes la piscina/);
  const sunday = change({ op: 'move', workoutId: w(TUE_SWIM), date: '2026-12-20' });
  const good = await run(state, sequence([answer('Te la paso al domingo.', [sunday])]), 'La piscina está cerrada hasta el domingo');
  assert.equal(good.rec.proposals[0].changes.length, 1);
});

// 2 ───────────────────────────────────────────────────────────────────────────────────────────
test('2. painReport: number + sport (or zone) → report; no number, no pain or no sport → null', () => {
  assert.deepEqual(painReport('Me molesta un poco el gemelo al correr, un 3 de 10'), { score: 3, sport: 'run', where: 'gemelo' });
  assert.deepEqual(painReport('Me duele la rodilla, un 5/10'), { score: 5, sport: 'run', where: 'rodilla' });
  assert.deepEqual(painReport('Siento una molestia en la bici, un 8 de 10'), { score: 8, sport: 'bike', where: null });
  assert.equal(painReport('Me duele la rodilla'), null);
  assert.equal(painReport('La peli me ha parecido un 3 de 10 al correr de la tarde'), null);
  assert.equal(painReport('Me duele la espalda, un 4 de 10'), null, 'a back with no sport to blame');
});

test('2. a 3/10 gives the tier of the health rule with the new minutes; the quedada and later weeks are not touched', async () => {
  const state = scene();
  state.workouts.push(workout({ id: 'a0000000-0000-4000-8000-0000000000a2', date: '2026-12-23', startTime: null, title: 'Rodaje semana 2', durationMin: 40 }));
  const w = await shortIds(state);
  const seen: ClaudeRequest[] = [];
  await run(state, sequence([answer('Vale.')], seen), 'Me molesta un poco el gemelo al correr, un 3 de 10');
  const text = first(seen);
  assert.match(text, /DOLOR 3\/10 en carrera \(gemelo\)/);
  assert.match(text, /-30 % de volumen de carrera y sin calidad una semana/);
  assert.match(text, new RegExp(`${w(THU_OWN)} «Rodaje de vuelta» 35' → 25'`));
  assert.match(text, new RegExp(`${w(SUN_EASY)} «Rodaje suave» 50' → 35'`));
  assert.doesNotMatch(text, new RegExp(`${w(THU_NICO)} «Rodaje con Nico» 60' →`), 'the quedada is not cut from the plan');
  assert.doesNotMatch(text.split('Ficha del atleta')[0], /Rodaje semana 2/);
  assert.match(text, /vuelva a decirte cómo va/);
  assert.match(text, /médico o fisioterapeuta/);
});

test('2. 5/10 stops the sport three days and 8/10 rests it; always with the advice to see a professional', async () => {
  const seen: ClaudeRequest[] = [];
  await run(scene(), sequence([answer('Vale.')], seen), 'Me duele la rodilla corriendo, un 5 de 10');
  assert.match(first(seen), /Dolor medio: carrera parada al menos 3 días.*«Rodaje de vuelta» 35' → bici 46'/);
  assert.match(first(seen), /médico o fisioterapeuta/);
  const high: ClaudeRequest[] = [];
  await run(scene(), sequence([answer('Vale.')], high), 'Tengo un dolor en la bici, un 8 de 10');
  assert.match(first(high), /Dolor fuerte: descanso de bici.*Quita \(delete\) todas/);
  assert.match(first(high), /médico o fisioterapeuta/);
});

// 3 ───────────────────────────────────────────────────────────────────────────────────────────
const target = (o: Partial<Workout> = {}): Workout => workout({ id: 'a0000000-0000-4000-8000-0000000000b1', title: 'Rodaje', ...o });
const bikeDraft = (o: Partial<WorkoutDraft> = {}): WorkoutDraft => ({ date: '2026-12-18', sport: 'bike', title: 'Rodillo', durationMin: 60, intensity: 'endurance', ...o });
const ZONES = { bike: { Z2: '140–185 W · 134–147 ppm · RPE 3–4' }, run: { Z2: '145–151 ppm · 5:08–5:48 /km · RPE 3–4' } };

test('3. sport change: the model\'s prescription is replaced by the new sport\'s default with its zones', () => {
  const run = target();
  const update: PlanChange = {
    op: 'update',
    workoutId: run.id,
    reason: 'Bici',
    patch: { sport: 'bike', coaching: { objective: 'Rodar a 5:08-5:48 /km', keys: ['Z2: 145–151 ppm · 5:08–5:48 /km'], success: 'Mantienes 5:30 /km', planB: null }, steps: [{ kind: 'work', durationMin: 50, cue: 'a 5:30 /km' }] },
  };
  const [fitted] = fitSport([update], [run], ZONES);
  assert.ok(fitted.op === 'update');
  assert.equal(fitted.patch.coaching?.keys.join(' '), 'Z2: 140–185 W · 134–147 ppm · RPE 3–4');
  assert.doesNotMatch(JSON.stringify(fitted.patch), /\/km/);
  assert.deepEqual(fitted.patch.steps?.some((s) => s.cue), false);
});

test('3. any add or update loses keys and cues with units of another sport; the other keys stay', () => {
  const add: PlanChange = {
    op: 'add',
    reason: 'x',
    workout: bikeDraft({ coaching: { objective: 'Rodar suave', keys: ['Z2: 140–185 W', 'Ritmo 5:30 /km', 'RPE 3'], success: 'Sin fatiga', planB: null }, steps: [{ kind: 'work', durationMin: 60, cue: 'cómodo a 2:00 /100 m' }] }),
  };
  const [fitted] = fitSport([add], [], ZONES);
  assert.ok(fitted.op === 'add');
  assert.deepEqual(fitted.workout.coaching?.keys, ['Z2: 140–185 W', 'RPE 3']);
  assert.equal(fitted.workout.steps?.[0].cue, undefined);
  const swim: PlanChange = { op: 'add', reason: 'x', workout: bikeDraft({ sport: 'swim', coaching: { objective: 'o', keys: ['180 W', '1:55 /100 m'], success: 's', planB: null } }) };
  const [swimFitted] = fitSport([swim], [], ZONES);
  assert.ok(swimFitted.op === 'add');
  assert.deepEqual(swimFitted.workout.coaching?.keys, ['1:55 /100 m']);
  const runAdd: PlanChange = { op: 'add', reason: 'x', workout: bikeDraft({ sport: 'run', coaching: { objective: 'o', keys: ['5:30 /km', '200 W'], success: 's', planB: null } }) };
  const [runFitted] = fitSport([runAdd], [], ZONES);
  assert.ok(runFitted.op === 'add');
  assert.deepEqual(runFitted.workout.coaching?.keys, ['5:30 /km']);
});

test('3. sport=other with a title that clearly says the sport gets that sport; ambiguous or plain titles stay', () => {
  assert.equal(sportFromTitle('Bici suave'), 'bike');
  assert.equal(sportFromTitle('Rodaje Z2'), 'run');
  assert.equal(sportFromTitle('Natación técnica'), 'swim');
  assert.equal(sportFromTitle('Fuerza de piernas'), 'strength');
  assert.equal(sportFromTitle('Bici y carrera'), null);
  assert.equal(sportFromTitle('Paseo con el perro'), null);
  const [fitted] = fitSport([{ op: 'add', reason: 'x', workout: bikeDraft({ sport: 'other', title: 'Bici suave' }) }], [], ZONES);
  assert.ok(fitted.op === 'add');
  assert.equal(fitted.workout.sport, 'bike');
  const [stays] = fitSport([{ op: 'add', reason: 'x', workout: bikeDraft({ sport: 'other', title: 'Paseo' }) }], [], ZONES);
  assert.ok(stays.op === 'add');
  assert.equal(stays.workout.sport, 'other');
});

test('3. end to end: the run of Thursday turned into a bike comes out with the bike\'s prescription', async () => {
  const state = scene();
  const w = await shortIds(state);
  const toBike = change({
    op: 'update',
    workoutId: w(THU_OWN),
    sport: 'bike',
    title: 'Rodillo suave',
    prescription: { steps: null, objective: 'Rodar a 5:08-5:48 /km', keys: ['Z2: 145–151 ppm · 5:08–5:48 /km'], success: 'Ritmo 5:30 /km', planB: null },
  });
  const { rec } = await run(state, sequence([answer('Te lo cambio por bici.', [toBike])]), 'Cambia el rodaje del jueves por bici');
  const [applied] = rec.proposals[0].changes;
  assert.ok(applied.op === 'update');
  assert.equal(applied.patch.sport, 'bike');
  assert.doesNotMatch(JSON.stringify(applied.patch.coaching), /\/km/);
});

// 4 ───────────────────────────────────────────────────────────────────────────────────────────
const stress = { kind: 'stress', title: 'Mala noche', start_date: TODAY, end_date: null, severity: 1, body_area: null, notes: null };

test('4. a bad night is not an imprevisto: stress and overload need the athlete to say so', () => {
  assert.equal(toLifeEventInsert(stress, TODAY, 'He dormido 4 horas hoy').ok, false);
  assert.equal(toLifeEventInsert({ ...stress, kind: 'overload' }, TODAY, 'He dormido mal, estoy cansado').ok, false);
  assert.equal(toLifeEventInsert(stress, TODAY, 'Estoy muy agobiado con el trabajo esta semana').ok, true);
  assert.equal(toLifeEventInsert({ ...stress, kind: 'overload' }, TODAY, 'Voy reventado, me he pasado esta semana').ok, true);
  // Other kinds do not depend on those words, and without a message nothing changes.
  assert.equal(toLifeEventInsert({ ...stress, kind: 'travel', title: 'Viaje' }, TODAY, 'El viernes viajo a Bilbao').ok, true);
  assert.equal(saidInMessage('stress', undefined), true);
});

test('4. end to end: «he dormido 4 horas hoy» stores no imprevisto, «estoy muy estresado» does', async () => {
  const quiet = await run(scene(), sequence([answer('Descansa.', [], { life_event: stress })]), 'He dormido 4 horas hoy');
  assert.equal(quiet.job.extras?.lifeEventId ?? null, null);
  const said = await run(scene(), sequence([answer('Entendido.', [], { life_event: stress })]), 'Estoy muy estresado esta semana por el trabajo');
  assert.notEqual(said.job.extras?.lifeEventId ?? null, null);
});

// 5 ───────────────────────────────────────────────────────────────────────────────────────────
test('5. changing is not leaving: the one who created it changes it, and the athlete is told by name', async () => {
  const state = scene();
  const ctx = await buildPlanningContext(fakeStore(state), { userId: USER, weekStart: '2026-12-14', now: NOW(), detail: 'concise', includeNextWeek: true });
  const mine = ctx.jointSessions[0];
  assert.equal(mine.iOrganize, false);
  assert.equal(mine.organizerName, 'Nico');
  assert.match(jointHowTo(mine, 'change'), /pídele a Nico que la cambie: Juntos › la quedada › «···» › «Cambiar»/);
  assert.match(jointHowTo(mine, 'leave'), /«Ya no puedo ir»/);
  assert.match(jointHowTo({ ...mine, iOrganize: true }, 'change'), /«···», elige «Cambiar»/);
  const plain = jointDirective('Nico me dice de salir el jueves a las 6 en vez de a las 7, cámbialo', ctx);
  assert.match(plain ?? '', /pídele a Nico que la cambie/);
  assert.doesNotMatch(plain ?? '', /Ya no puedo ir/);
  assert.match(jointDirective('Al final no puedo ir con Nico el jueves', ctx) ?? '', /«Ya no puedo ir»/);
  // Not about the quedada: no partner named, or nothing about changing or leaving.
  assert.equal(jointDirective('Cambia la tirada larga al domingo', ctx), null);
  assert.equal(jointDirective('¿Cómo ha ido el rodaje con Nico?', ctx), null);
});

test('5. a move or an update of a quedada session falls with «cambiar»; a delete falls with «no ir»', async () => {
  const state = scene();
  const w = await shortIds(state);
  const move = change({ op: 'move', workoutId: w(THU_NICO), date: '2026-12-17', startTime: '18:00' });
  const seen: ClaudeRequest[] = [];
  const moved = await run(state, sequence([answer('Te la adelanto a las 18:00.', [move])], seen), 'Nico me dice de salir el jueves a las 6 en vez de a las 7, cámbialo');
  assert.match(first(seen), /QUEDADA: «Rodaje con Nico» con Nico pasado mañana \(jueves 17 dic\): la hora o el día los cambia quien la creó, no tú; pídele a Nico/);
  assert.equal(moved.rec.proposals.length, 0);
  assert.match(moved.job.reply ?? '', /pídele a Nico que la cambie/);
  assert.doesNotMatch(moved.job.reply ?? '', /Ya no puedo ir/);
  const del = change({ op: 'delete', workoutId: w(THU_NICO) });
  const deleted = await run(state, sequence([answer('Te la quito.', [del])]), 'Quita el rodaje con Nico del jueves');
  assert.match(deleted.job.reply ?? '', /«Ya no puedo ir»/);
});

// Days a week («Sobre ti») ─────────────────────────────────────────────────────────────────────
/** An empty week of someone who wants to train 3 days, and a model that insists on four. */
function threeDays(): { state: FakeState; four: string } {
  const state = scene();
  state.workouts = [];
  state.joint = [];
  state.profiles = state.profiles.map((p) => ({ ...p, athleteContext: { ...EMPTY_ATHLETE_CONTEXT, days: 3 } }));
  const session = (date: string, title: string, sport: string, durationMin = 45) => change({ op: 'add', date, title, sport, durationMin, intensity: 'endurance' });
  const race = change({ op: 'add', date: '2026-12-20', title: 'Carrera popular', sport: 'run', durationMin: 50, intensity: 'race' });
  return { state, four: answer('Te propongo esta semana.', [session('2026-12-16', 'Rodillo', 'bike'), session('2026-12-17', 'Técnica', 'swim'), session('2026-12-18', 'Rodaje', 'run', 30), race]) };
}
const datesOf = (changes: PlanChange[]): string[] => changes.map((c) => (c.op === 'add' ? c.workout.date : c.op));

test('a planned week never opens more days than the athlete wants: repaired once, then code takes one out, never the race', async () => {
  const { state, four } = threeDays();
  const seen: ClaudeRequest[] = [];
  const { rec, job } = await run(state, sequence([four], seen), '', { mode: 'plan_week' });
  assert.equal(seen.length, 2);
  assert.match(messageText(seen[1].messages[seen[1].messages.length - 1]), /tendría 4 días de entreno, y quieres entrenar 3 como mucho\. Pon esas sesiones en un día que ya entrena/);
  assert.deepEqual(datesOf(rec.proposals[0].changes), ['2026-12-16', '2026-12-17', '2026-12-20']);
  assert.deepEqual(job.extras?.check?.notes.filter((n) => n.includes('días de entreno')), []);
});

test('in the chat the extra days stay (the athlete may have asked for them), and the note says so', async () => {
  const { state, four } = threeDays();
  const { rec, job } = await run(state, sequence([four]), 'Ponme algo miércoles, jueves, viernes y la carrera del domingo');
  assert.equal(rec.proposals[0].changes.length, 4);
  assert.ok(job.extras?.check?.notes.some((n) => n.includes('tendría 4 días de entreno')));
});
