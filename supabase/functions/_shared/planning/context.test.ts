import assert from 'node:assert/strict';
import test from 'node:test';
import { emptyState, fakeStore, FRIEND, NOW, OTHER_USER, profile, USER, workout } from '../testing/fakes.ts';
import type { AthleteContext, Availability } from '../types.ts';
import { buildPlanningContext, NotFoundError } from './context.ts';
import type { PlanningContext } from './context.ts';
import { EMPTY_ATHLETE_CONTEXT } from './domain/athleteContext.ts';

function seeded() {
  const state = emptyState();
  const jointId = '44444444-4444-4444-8444-444444444444';
  state.workouts.push(
    workout({ id: 'w-mon', date: '2026-10-26', sport: 'swim', title: 'Técnica', startTime: '07:00', durationMin: 45 }),
    workout({ id: 'w-sat', date: '2026-10-31', sport: 'bike', title: 'Grupeta', durationMin: 150, jointSessionId: jointId, isKey: true }),
    workout({ id: 'w-past', date: '2026-10-20', status: 'completed', durationMin: 60, completed: { durationMin: 62, rpe: 6 } }),
    workout({ id: 'w-other', userId: OTHER_USER, date: '2026-10-27' }),
  );
  state.joint.push({
    id: jointId,
    organizerId: FRIEND,
    sport: 'bike',
    date: '2026-10-31',
    startTime: '09:00',
    durationMin: 150,
    intensity: 'endurance',
    title: 'Grupeta',
    location: 'Casa de Campo',
    status: 'confirmed',
    participants: [
      { userId: FRIEND, displayName: 'Álex', status: 'accepted', workoutId: null },
      { userId: USER, displayName: 'Diego', status: 'accepted', workoutId: 'w-sat' },
    ],
  });
  state.races.push({ id: 'r1', userId: USER, name: 'Media de Valencia', date: '2027-04-18', distance: 'half', priority: 'A', location: null, goal: 'sub 5h', notes: null });
  state.events.push({ id: 'e1', userId: USER, kind: 'padel', title: 'Pádel', startDate: '2026-10-28', endDate: '2026-10-28', startTime: '20:00', durationMin: 90, severity: 2, bodyArea: null, notes: null });
  state.busy.push({ id: 'b1', userId: USER, start: '2026-10-27T08:00:00.000Z', end: '2026-10-27T13:00:00.000Z', title: 'Clases' });
  state.friends.set(USER, [{ friendId: FRIEND, username: 'alex', displayName: 'Álex' }]);
  state.metrics.push({ userId: USER, date: '2026-10-23', source: 'garmin', hrvMs: 58, restingHr: 49, sleepHours: 7.1, sleepScore: 80, bodyBattery: 70, trainingReadiness: 66, vo2max: 52, steps: 9000, stressAvg: 30, trainingStatus: 'Productive' });
  return state;
}

test('builds a compact context for the requested week (normalized to Monday)', async () => {
  const ctx = await buildPlanningContext(fakeStore(seeded()), { userId: USER, weekStart: '2026-10-29', now: NOW, detail: 'concise' });
  assert.equal(ctx.weekStart, '2026-10-26');
  assert.equal(ctx.weekEnd, '2026-11-01');
  assert.equal(ctx.today, '2026-10-24');
  assert.equal(ctx.todayWeekday, 'sábado');
  assert.deepEqual(ctx.week.workouts.map((w) => w.id), ['w-mon', 'w-sat'], 'only this user and this week, sorted');
  const sat = ctx.week.workouts[1];
  assert.deepEqual(sat.partners, ['Álex']);
  assert.equal(sat.isKey, true);
  assert.equal(sat.description, undefined, 'concise omits descriptions');
  assert.deepEqual(ctx.busy, [{ date: '2026-10-27', start: '09:00', end: '14:00' }], 'busy titles never leave the account');
  assert.ok(!JSON.stringify(ctx).includes('Clases'));
  assert.equal(ctx.lifeEvents.length, 1);
  assert.equal(ctx.races[0].daysToRace, 176);
  assert.equal(ctx.phase.phase, 'base');
  assert.equal(ctx.friends[0].name, 'Álex');
  assert.equal(ctx.jointSessions.length, 1);
  assert.equal(ctx.loadHistory.length, 6);
  assert.equal(ctx.loadHistory[5].completedSessions, 1);
  assert.equal(ctx.wellness.metrics.length, 1);
  assert.equal(ctx.nextWeek, undefined);
  assert.deepEqual(ctx.recentSessions?.map((x) => x.id), ['w-past'], 'concise carries the last two weeks too (v6)');
  assert.deepEqual((ctx.athlete.availability as { restDay: string }).restDay, 'lunes');
});

test('automatic availability: the coach and Claude read the mode and the target of the week', async () => {
  const store = seeded();
  store.profiles = [{ ...profile(), availability: { mode: 'auto', weeklyHoursTarget: 9, restDay: null, longSessionDays: [5, 6], windows: [], poolDays: [] } }];
  const ctx = await buildPlanningContext(fakeStore(store), { userId: USER, weekStart: '2026-10-29', now: NOW, detail: 'concise' });
  const availability = ctx.athlete.availability as { mode: string; how: string; restDay: null; weekTargetMinutes: number; normalWeekHours: number };
  assert.equal(availability.mode, 'auto');
  assert.equal(availability.restDay, null);
  assert.match(availability.how, /tiempo libre/);
  assert.equal(availability.weekTargetMinutes, ctx.phase.targetMinutes);
  assert.ok(availability.normalWeekHours > 9, 'automatic hours for the level and race, not the stored 9 h');
  assert.ok(ctx.notes.some((n) => n.includes('mode=auto')));
});

test('days a week and aim («Sobre ti»): fewer hours, the same in the season, and the limit in words', async () => {
  const contextWith = (athleteContext: Partial<AthleteContext>, availability: Partial<Availability> = { mode: 'auto' }) => {
    const store = seeded();
    const base = profile();
    store.profiles = [{ ...base, availability: { ...base.availability, ...availability }, athleteContext: { ...EMPTY_ATHLETE_CONTEXT, ...athleteContext } }];
    return buildPlanningContext(fakeStore(store), { userId: USER, weekStart: '2026-10-29', now: NOW, detail: 'concise' });
  };
  const how = (ctx: PlanningContext): string => (ctx.athlete.availability as { how: string }).how;
  const free = await contextWith({});
  assert.equal(free.phase.maxDays, null);
  assert.match(how(free), /lo máximo posible con cabeza/);

  const three = await contextWith({ days: 3 });
  assert.equal(three.phase.maxDays, 3);
  assert.match(how(three), /3 días a la semana como mucho/);
  assert.doesNotMatch(how(three), /lo máximo posible/);
  assert.ok(three.notes.some((n) => n.includes('phase.maxDays')));
  const target = (ctx: PlanningContext): number => ctx.phase.targetMinutes ?? 0;
  assert.ok(target(three) < target(free), `${target(three)} < ${target(free)}`);
  assert.equal(three.season.weeks.find((w) => w.weekStart === three.weekStart)?.targetMinutes, target(three), 'the season says the same');
  assert.ok(target(await contextWith({ days: 3, aim: 'maintain' })) < target(three), 'only keeping the level asks for less');

  // Hours set by hand stay as they are: only the days are limited.
  const manual = await contextWith({ days: 3 }, {});
  assert.equal(target(manual), target(await contextWith({}, {})));
  assert.equal(manual.phase.maxDays, 3);
});

test('the week carries the app planner run cap: +15 % over the biggest run week of the last 3', async () => {
  const state = seeded();
  state.workouts.push(
    workout({ id: 'r-1', date: '2026-10-06', status: 'completed', durationMin: 40, completed: { durationMin: 40 } }),
    workout({ id: 'r-2', date: '2026-10-08', status: 'completed', durationMin: 60, completed: { durationMin: 60 } }),
    workout({ id: 'r-3', date: '2026-10-14', sport: 'bike', status: 'completed', durationMin: 120, completed: { durationMin: 120 } }),
  );
  // Week of 5 oct: 100' of running (the 20 oct run is 62'): 100 × 1.15 = 115.
  const ctx = await buildPlanningContext(fakeStore(state), { userId: USER, weekStart: '2026-10-26', now: NOW, detail: 'concise' });
  assert.equal(ctx.phase.runMaxMinutes, 115);
  assert.ok(ctx.notes.some((n) => n.includes('phase.runMaxMinutes')));

  const empty = emptyState();
  const none = await buildPlanningContext(fakeStore(empty), { userId: USER, weekStart: '2026-10-26', now: NOW, detail: 'concise' });
  assert.equal(none.phase.runMaxMinutes, null, 'no history, no cap');
});

test('a short-notice full distance shows build weeks when the recent volume covers the base (as in the app)', async () => {
  const state = emptyState();
  // Added the week of 19 Oct, race week of 1 Feb: 16 weeks, too short for a full plan.
  state.races.push({ id: 'full', userId: USER, name: 'Distancia completa', date: '2027-02-07', distance: 'full', priority: 'A', location: null, goal: null, notes: null, createdAt: '2026-10-19T10:00:00Z' });
  const withoutVolume = await buildPlanningContext(fakeStore(state), { userId: USER, weekStart: '2026-10-26', now: NOW, detail: 'concise' });
  assert.ok(!withoutVolume.season.weeks.some((w) => w.phaseLabel.startsWith('Construcción')), 'survival plan: base only');

  // ~11 h 30' a week in the 4 weeks before this one (the profile is intermediate).
  for (const date of ['2026-09-22', '2026-09-29', '2026-10-06', '2026-10-13']) {
    state.workouts.push(workout({ date, sport: 'bike', status: 'completed', durationMin: 690, completed: { durationMin: 690 } }));
  }
  const withVolume = await buildPlanningContext(fakeStore(state), { userId: USER, weekStart: '2026-10-26', now: NOW, detail: 'concise' });
  assert.ok(withVolume.season.weeks.some((w) => w.phaseLabel === 'Construcción 1'), 'short base, then build');
  assert.deepEqual(
    withVolume.season.weeks.map((w) => w.fixed ?? false),
    withoutVolume.season.weeks.map((w) => w.fixed ?? false),
    'the same weeks take a week plan',
  );
});

test('detailed mode adds descriptions, next week and recent sessions', async () => {
  const ctx = await buildPlanningContext(fakeStore(seeded()), { userId: USER, now: NOW, detail: 'detailed', includeNextWeek: true });
  assert.equal(ctx.weekStart, '2026-10-19');
  assert.ok(ctx.nextWeek);
  assert.equal(ctx.nextWeek?.weekStart, '2026-10-26');
  assert.equal(ctx.nextWeek?.workouts.length, 2);
  assert.ok(Array.isArray(ctx.recentSessions));
  assert.ok('description' in ctx.week.workouts[0]);
});

test('throws NotFoundError without a profile', async () => {
  const state = emptyState();
  state.profiles = [];
  await assert.rejects(buildPlanningContext(fakeStore(state), { userId: USER, now: NOW, detail: 'concise' }), NotFoundError);
});

test('recentSessions (concise): done or skipped sessions of the last 14 days, none already in the week, none planned', async () => {
  const state = emptyState();
  state.workouts.push(
    workout({ id: 'old', date: '2026-10-09', status: 'completed', completed: { durationMin: 40 } }), // 15 days before today: out
    workout({ id: 'edge', date: '2026-10-10', status: 'completed', completed: { durationMin: 40 } }),
    workout({ id: 'skipped', date: '2026-10-15', status: 'skipped' }),
    workout({ id: 'unplanned-past', date: '2026-10-16', status: 'planned' }), // a past session nobody resolved: not "recent activity"
    workout({ id: 'in-week', date: '2026-10-21', status: 'completed', completed: { durationMin: 40 } }), // Wed of the current week: it is in `week`
  );
  const ctx = await buildPlanningContext(fakeStore(state), { userId: USER, now: NOW, detail: 'concise' }); // Saturday 24 Oct
  assert.deepEqual(ctx.recentSessions?.map((x) => x.id), ['edge', 'skipped']);
  assert.ok(ctx.week.workouts.some((x) => x.id === 'in-week'));
  assert.ok(!ctx.recentSessions?.some((x) => x.id === 'in-week'));
});

test('recentSessions stays compact in concise: no description, no steps', async () => {
  const state = emptyState();
  state.workouts.push(workout({ id: 'edge', date: '2026-10-10', status: 'completed', completed: { durationMin: 40 }, description: 'Largo texto' }));
  const ctx = await buildPlanningContext(fakeStore(state), { userId: USER, now: NOW, detail: 'concise' });
  assert.equal(ctx.recentSessions?.[0].description, undefined);
  assert.equal(ctx.recentSessions?.[0].steps, undefined);
});

test('the context carries the athlete clock and an agenda for the window', async () => {
  const ctx = await buildPlanningContext(fakeStore(emptyState()), { userId: USER, now: NOW, detail: 'concise', includeNextWeek: true });
  assert.deepEqual(ctx.now, { date: '2026-10-24', time: '12:00' });
  assert.equal(ctx.agenda.length, 14);
  assert.deepEqual(ctx.proposals, []);
});

test('recentSessions carry what was really done, next to the plan comparison', async () => {
  const state = emptyState();
  state.workouts.push(workout({ id: 'sun', date: '2026-10-18', sport: 'run', status: 'completed', completed: { durationMin: 70, distanceM: 12400, avgHr: 148 } }));
  const ctx = await buildPlanningContext(fakeStore(state), { userId: USER, now: NOW, detail: 'concise' });
  assert.equal(ctx.recentSessions?.[0].doneSummary, "70' · 12,4 km · 5:39 /km · FC media 148 ppm");
  assert.ok(ctx.recentSessions?.[0].planVsDone, 'planVsDone is unchanged');
});

test('food: Claude gets the diet and the targets of the days it can see; without a profile there is none', async () => {
  const state = seeded();
  const options = { userId: USER, now: NOW, detail: 'concise' as const };
  assert.equal((await buildPlanningContext(fakeStore(state), options)).food, undefined);
  state.nutritionProfiles.set(USER, { weightKg: 70, diet: 'vegan', allergens: ['gluten'], dislikes: [] });
  const { food } = await buildPlanningContext(fakeStore(state), options);
  assert.equal(food?.diet, 'Vegana');
  assert.deepEqual(food?.allergies, ['Gluten']);
  assert.deepEqual(food?.targets.map((t) => t.date), ['2026-10-24', '2026-10-25'], 'today to the end of the week read');
  state.nutritionProfiles.set(USER, { weightKg: null, diet: 'vegan', allergens: [], dislikes: [] });
  assert.deepEqual((await buildPlanningContext(fakeStore(state), options)).food?.targets, []);
});
