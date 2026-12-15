import assert from 'node:assert/strict';
import test from 'node:test';
import { emptyState, fakeStore, FRIEND, profile, USER, workout } from '../testing/fakes.ts';
import type { FakeState } from '../testing/fakes.ts';
import { buildAgenda, dayLabel, relativeDay } from './agenda.ts';
import type { AgendaDay } from './agenda.ts';
import { buildPlanningContext } from './context.ts';

// ---------------------------------------------------------------------------
// relativeDay / dayLabel
// ---------------------------------------------------------------------------

test('dayLabel: weekday, day and short month, never the year', () => {
  assert.equal(dayLabel('2026-12-17'), 'jueves 17 dic');
  assert.equal(dayLabel('2027-01-01'), 'viernes 1 ene');
  assert.equal(dayLabel('2026-03-09'), 'lunes 9 mar');
});

test('relativeDay: yesterday, today, tomorrow and the day after (Tuesday 15 Dec)', () => {
  const today = '2026-12-15';
  assert.equal(relativeDay('2026-12-13', today), 'anteayer');
  assert.equal(relativeDay('2026-12-14', today), 'ayer');
  assert.equal(relativeDay('2026-12-15', today), 'hoy');
  assert.equal(relativeDay('2026-12-16', today), 'mañana');
  assert.equal(relativeDay('2026-12-17', today), 'pasado mañana');
});

test('relativeDay: the rest of this week and the next one', () => {
  const today = '2026-12-15'; // martes
  assert.equal(relativeDay('2026-12-18', today), 'el viernes');
  assert.equal(relativeDay('2026-12-20', today), 'el domingo');
  assert.equal(relativeDay('2026-12-21', today), 'el lunes de la semana que viene');
  assert.equal(relativeDay('2026-12-24', today), 'el jueves de la semana que viene');
  assert.equal(relativeDay('2026-12-27', today), 'el domingo de la semana que viene');
});

test('relativeDay: further away it names the date', () => {
  assert.equal(relativeDay('2026-12-28', '2026-12-15'), 'el lunes 28 dic');
  assert.equal(relativeDay('2027-01-14', '2026-12-15'), 'el jueves 14 ene');
});

test('relativeDay: the past this week, last week and before', () => {
  assert.equal(relativeDay('2026-12-14', '2026-12-17'), 'el lunes pasado'); // 3 days ago, same week
  assert.equal(relativeDay('2026-12-12', '2026-12-15'), 'el sábado pasado');
  assert.equal(relativeDay('2026-12-08', '2026-12-15'), 'el martes pasado'); // exactly 7 days
  assert.equal(relativeDay('2026-12-07', '2026-12-15'), 'el lunes de la semana pasada');
  assert.equal(relativeDay('2026-11-30', '2026-12-15'), 'el lunes 30 nov');
});

test('relativeDay: across the new year', () => {
  assert.equal(relativeDay('2027-01-01', '2026-12-31'), 'mañana');
  assert.equal(relativeDay('2027-01-02', '2026-12-31'), 'pasado mañana');
  assert.equal(relativeDay('2027-01-04', '2026-12-31'), 'el lunes de la semana que viene');
  assert.equal(relativeDay('2026-12-31', '2027-01-01'), 'ayer');
  assert.equal(relativeDay('2026-12-28', '2027-01-01'), 'el lunes pasado');
  assert.equal(relativeDay('2026-12-23', '2027-01-01'), 'el miércoles de la semana pasada');
});

test('relativeDay: Sunday and Monday, where the week turns', () => {
  const sunday = '2026-12-20';
  assert.equal(relativeDay('2026-12-19', sunday), 'ayer');
  assert.equal(relativeDay('2026-12-21', sunday), 'mañana');
  assert.equal(relativeDay('2026-12-22', sunday), 'pasado mañana');
  assert.equal(relativeDay('2026-12-23', sunday), 'el miércoles de la semana que viene');
  assert.equal(relativeDay('2026-12-17', sunday), 'el jueves pasado');
  const monday = '2026-12-21';
  assert.equal(relativeDay('2026-12-20', monday), 'ayer');
  assert.equal(relativeDay('2026-12-19', monday), 'anteayer');
  assert.equal(relativeDay('2026-12-18', monday), 'el viernes pasado');
  assert.equal(relativeDay('2026-12-27', monday), 'el domingo');
  assert.equal(relativeDay('2026-12-28', monday), 'el lunes de la semana que viene');
});

test('relativeDay: an invalid date is an explicit error', () => {
  assert.throws(() => relativeDay('jueves', '2026-12-15'), /Fecha inválida/);
});

// ---------------------------------------------------------------------------
// buildAgenda
// ---------------------------------------------------------------------------

const NOW_16_01 = new Date('2026-12-15T15:01:00.000Z'); // Tuesday 15 Dec, 16:01 in Madrid (CET)
const JOINT_NICO = '44444444-4444-4444-8444-444444444444';
const JOINT_OPEN = '55555555-5555-4555-8555-555555555555';
const JOINT_SAT = '66666666-6666-4666-8666-666666666666';

function seeded(): FakeState {
  const state = emptyState();
  state.workouts.push(
    workout({ id: 'w-mon', date: '2026-12-14', status: 'completed', sport: 'run', title: 'Rodaje del lunes', startTime: '07:00', durationMin: 40, completed: { durationMin: 42, rpe: 4 } }),
    workout({ id: 'w-tue', date: '2026-12-15', sport: 'swim', title: 'Técnica', startTime: '18:30', durationMin: 45 }),
    workout({ id: 'w-wed', date: '2026-12-16', sport: 'bike', title: 'Rodillo suave', startTime: null, durationMin: 50 }),
    workout({ id: 'w-thu-own', date: '2026-12-17', sport: 'run', title: 'Rodaje de vuelta', startTime: null, durationMin: 35 }),
    workout({ id: 'w-thu-joint', date: '2026-12-17', sport: 'run', title: 'Rodaje con Álex', startTime: '19:00', durationMin: 60, jointSessionId: JOINT_NICO, source: 'joint' }),
    workout({ id: 'w-fri', date: '2026-12-18', sport: 'run', title: 'Series', startTime: '07:00', durationMin: 60, intensity: 'threshold' }),
    workout({ id: 'w-fri-skipped', date: '2026-12-18', sport: 'swim', title: 'Natación saltada', startTime: '12:00', durationMin: 60, status: 'skipped' }),
  );
  state.joint.push(
    {
      id: JOINT_NICO,
      organizerId: FRIEND,
      sport: 'run',
      date: '2026-12-17',
      startTime: '19:00',
      durationMin: 60,
      intensity: 'endurance',
      title: 'Rodaje con Álex',
      location: null,
      status: 'confirmed',
      participants: [
        { userId: FRIEND, displayName: 'Álex', status: 'accepted', workoutId: null },
        { userId: USER, displayName: 'Diego', status: 'accepted', workoutId: 'w-thu-joint' },
      ],
    },
    {
      id: JOINT_OPEN,
      organizerId: FRIEND,
      sport: 'bike',
      date: '2026-12-18',
      startTime: '17:00',
      durationMin: 90,
      intensity: 'endurance',
      title: 'Bici de tarde',
      location: null,
      status: 'proposed',
      participants: [
        { userId: FRIEND, displayName: 'Álex', status: 'accepted', workoutId: null },
        { userId: USER, displayName: 'Diego', status: 'invited', workoutId: null },
      ],
    },
    {
      id: JOINT_SAT,
      organizerId: FRIEND,
      sport: 'run',
      date: '2026-12-19',
      startTime: '10:00',
      durationMin: 90,
      intensity: 'endurance',
      title: 'Tirada del sábado',
      location: null,
      status: 'confirmed',
      participants: [
        { userId: FRIEND, displayName: 'Álex', status: 'accepted', workoutId: null },
        { userId: USER, displayName: 'Diego', status: 'accepted', workoutId: null },
      ],
    },
  );
  // Wednesday 16 Dec 09:00-10:30 local (UTC+1).
  state.busy.push({ id: 'b1', userId: USER, start: '2026-12-16T08:00:00.000Z', end: '2026-12-16T09:30:00.000Z', title: 'Reunión secreta' });
  state.friends.set(USER, [{ friendId: FRIEND, username: 'alex', displayName: 'Álex' }]);
  return state;
}

async function agendaOf(state: FakeState, now: Date = NOW_16_01): Promise<AgendaDay[]> {
  const ctx = await buildPlanningContext(fakeStore(state), { userId: USER, now, detail: 'concise', includeNextWeek: true });
  return ctx.agenda;
}

const dayOf = (agenda: AgendaDay[], date: string): AgendaDay => {
  const day = agenda.find((d) => d.date === date);
  assert.ok(day, `no agenda day ${date}`);
  return day;
};

test('buildAgenda: the 14 days of the window with weekday, relative label and past flag', async () => {
  const agenda = await agendaOf(seeded());
  assert.equal(agenda.length, 14);
  assert.equal(agenda[0].date, '2026-12-14');
  assert.equal(agenda[13].date, '2026-12-27');
  assert.deepEqual(
    agenda.slice(0, 4).map((d) => [d.weekday, d.relative, d.past]),
    [
      ['lunes', 'ayer', true],
      ['martes', 'hoy', false],
      ['miércoles', 'mañana', false],
      ['jueves', 'pasado mañana', false],
    ],
  );
});

test('buildAgenda: the context carries the agenda and the athlete clock', async () => {
  const ctx = await buildPlanningContext(fakeStore(seeded()), { userId: USER, now: NOW_16_01, detail: 'concise', includeNextWeek: true });
  assert.deepEqual(ctx.now, { date: '2026-12-15', time: '16:01' });
  assert.equal(ctx.agenda.length, 14);
});

test('buildAgenda: sessions carry time, end, partners and the quedada link; untimed first', async () => {
  const thursday = dayOf(await agendaOf(seeded()), '2026-12-17');
  assert.deepEqual(
    thursday.sessions.map((s) => s.id),
    ['w-thu-own', 'w-thu-joint'],
  );
  const joint = thursday.sessions[1];
  assert.equal(joint.startTime, '19:00');
  assert.equal(joint.endTime, '20:00');
  assert.deepEqual(joint.partners, ['Álex']);
  assert.equal(joint.jointSessionId, JOINT_NICO);
  assert.equal(thursday.sessions[0].endTime, null);
  assert.equal(thursday.plannedMin, 95);
  assert.equal(thursday.hard, false);
});

test('buildAgenda: a quedada already linked to a workout of mine is not listed apart', async () => {
  const agenda = await agendaOf(seeded());
  assert.deepEqual(dayOf(agenda, '2026-12-17').quedadas, []);
});

test('buildAgenda: a quedada with no workout of mine is listed with my status and partners', async () => {
  const friday = dayOf(await agendaOf(seeded()), '2026-12-18');
  assert.deepEqual(friday.quedadas, [
    {
      id: JOINT_OPEN,
      title: 'Bici de tarde',
      sport: 'bike',
      startTime: '17:00',
      durationMin: 90,
      myStatus: 'invited',
      partners: [{ name: 'Álex', status: 'accepted' }],
    },
  ]);
});

test('buildAgenda: the intense day is hard and a skipped session counts for nothing', async () => {
  const friday = dayOf(await agendaOf(seeded()), '2026-12-18');
  assert.equal(friday.hard, true);
  assert.equal(friday.plannedMin, 60, 'the skipped swim adds no minutes');
  const series = friday.sessions.find((s) => s.id === 'w-fri');
  assert.equal(series?.hard, true);
  const skipped = friday.sessions.find((s) => s.id === 'w-fri-skipped');
  assert.equal(skipped?.status, 'skipped');
  assert.equal(skipped?.hard, false);
});

test('buildAgenda: busy intervals are listed as hours only, with no titles', async () => {
  const agenda = await agendaOf(seeded());
  assert.deepEqual(dayOf(agenda, '2026-12-16').busy, [{ start: '09:00', end: '10:30' }]);
  assert.ok(!JSON.stringify(agenda).includes('secreta'), 'the calendar title never leaves the account');
});

test('buildAgenda: today, free slots start now and skip timed sessions', async () => {
  const today = dayOf(await agendaOf(seeded()), '2026-12-15');
  assert.deepEqual(today.free, [
    { start: '16:01', end: '18:30', minutes: 149 },
    { start: '19:15', end: '22:00', minutes: 165 },
  ]);
});

test('buildAgenda: free slots subtract busy time; untimed sessions do not take any', async () => {
  const wednesday = dayOf(await agendaOf(seeded()), '2026-12-16');
  assert.deepEqual(wednesday.free, [
    { start: '06:00', end: '09:00', minutes: 180 },
    { start: '10:30', end: '22:00', minutes: 690 },
  ]);
});

test('buildAgenda: free slots subtract the timed sessions and the accepted quedadas, not the invited ones', async () => {
  const agenda = await agendaOf(seeded());
  assert.deepEqual(dayOf(agenda, '2026-12-17').free, [
    { start: '06:00', end: '19:00', minutes: 780 },
    { start: '20:00', end: '22:00', minutes: 120 },
  ]);
  // Friday: 07:00-08:00 series; the skipped 12:00 swim and the invited 17:00 ride take nothing.
  assert.deepEqual(dayOf(agenda, '2026-12-18').free, [
    { start: '06:00', end: '07:00', minutes: 60 },
    { start: '08:00', end: '22:00', minutes: 840 },
  ]);
  // Saturday: the accepted quedada without a workout of mine blocks 10:00-11:30.
  assert.deepEqual(dayOf(agenda, '2026-12-19').free, [
    { start: '06:00', end: '10:00', minutes: 240 },
    { start: '11:30', end: '22:00', minutes: 630 },
  ]);
});

test('buildAgenda: gaps shorter than 45 minutes are not slots', async () => {
  const state = seeded();
  state.workouts.push(workout({ id: 'w-a', date: '2026-12-20', startTime: '06:00', durationMin: 60 }), workout({ id: 'w-b', date: '2026-12-20', startTime: '07:30', durationMin: 60 }));
  const sunday = dayOf(await agendaOf(state), '2026-12-20');
  assert.deepEqual(sunday.free, [{ start: '08:30', end: '22:00', minutes: 810 }], 'the 30-minute gap at 07:00 is dropped');
});

test('buildAgenda: past days have no free slots; late today has none either', async () => {
  const agenda = await agendaOf(seeded());
  assert.deepEqual(dayOf(agenda, '2026-12-14').free, []);
  const late = await agendaOf(seeded(), new Date('2026-12-15T20:50:00.000Z')); // 21:50 local
  assert.deepEqual(dayOf(late, '2026-12-15').free, []);
});

test('buildAgenda: before 06:00 today starts at 06:00', async () => {
  const early = await agendaOf(seeded(), new Date('2026-12-15T03:30:00.000Z')); // 04:30 local
  assert.equal(dayOf(early, '2026-12-15').free[0].start, '06:00');
});

test('buildAgenda: the day is the athlete\'s local one, never UTC', async () => {
  // 23:30 UTC on the 15th is 00:30 on the 16th in Madrid.
  const agenda = await agendaOf(seeded(), new Date('2026-12-15T23:30:00.000Z'));
  assert.equal(dayOf(agenda, '2026-12-16').relative, 'hoy');
  assert.equal(dayOf(agenda, '2026-12-15').past, true);
  assert.equal(dayOf(agenda, '2026-12-16').free[0].start, '06:00');
});

test('buildAgenda: another timezone gives another today', async () => {
  const state = seeded();
  state.profiles = [profile({ timezone: 'America/Mexico_City' })];
  // 15:01 UTC is 09:01 in Mexico City (UTC-6, no DST in December).
  const ctx = await buildPlanningContext(fakeStore(state), { userId: USER, now: NOW_16_01, detail: 'concise', includeNextWeek: true });
  assert.deepEqual(ctx.now, { date: '2026-12-15', time: '09:01' });
});

test('buildAgenda: a busy block that runs past midnight ends at 23:59 and closes the evening', async () => {
  const state = seeded();
  // Sunday 20 Dec 21:00 local until Monday 02:00.
  state.busy.push({ id: 'b2', userId: USER, start: '2026-12-20T20:00:00.000Z', end: '2026-12-21T01:00:00.000Z', title: 'Viaje' });
  const sunday = dayOf(await agendaOf(state), '2026-12-20');
  assert.deepEqual(sunday.busy, [{ start: '21:00', end: '23:59' }]);
  assert.deepEqual(sunday.free, [{ start: '06:00', end: '21:00', minutes: 900 }]);
});

test('buildAgenda: only the week without includeNextWeek', async () => {
  const ctx = await buildPlanningContext(fakeStore(seeded()), { userId: USER, now: NOW_16_01, detail: 'concise' });
  assert.equal(ctx.agenda.length, 7);
  assert.equal(buildAgenda(ctx, ctx.now).length, 7);
});

test('buildAgenda: another athlete\'s sessions never appear', async () => {
  const state = seeded();
  state.workouts.push(workout({ id: 'w-other', userId: FRIEND, date: '2026-12-16', title: 'Ajeno' }));
  assert.ok(!JSON.stringify(await agendaOf(state)).includes('Ajeno'));
});

test('buildAgenda: a completed session says what was really done; a planned one has no summary', async () => {
  const state = seeded();
  state.workouts = state.workouts.map((x) => (x.id === 'w-mon' ? { ...x, completed: { durationMin: 70, distanceM: 12400, avgHr: 148 } } : x));
  const agenda = await agendaOf(state);
  assert.equal(dayOf(agenda, '2026-12-14').sessions[0].doneSummary, "70' · 12,4 km · 5:39 /km · FC media 148 ppm");
  assert.equal(dayOf(agenda, '2026-12-15').sessions[0].doneSummary, null);
});
