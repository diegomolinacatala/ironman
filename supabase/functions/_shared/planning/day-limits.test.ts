/** «Sitios y tiempo» and «Máximo por día» on the server: per-day limits, the week check and the forecast of each day's city. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { mapProfile } from '../db/rows.ts';
import type { PlanChange, Workout } from '../types.ts';
import { forecastForPlace } from '../weather/service.ts';
import { dayLimitsOf } from './context.ts';
import type { PlanningContext } from './context.ts';
import { cityOn } from './domain/whereabouts.ts';
import { checkPlan } from './week-check.ts';

const MON = '2026-11-30';
const SAT = '2026-12-05';
const SUN = '2026-12-06';
const gear = { roadBike: true, trainer: true, pool: true, gym: true };
const profile = mapProfile({
  id: 'u1',
  availability: { mode: 'auto', dayMaxMin: [60, null, null, null, null, null, null] },
  places: { home: { name: 'Valencia', gear, lat: 39.47, lon: -0.38 }, away: { name: 'Castellón', gear: { ...gear, roadBike: false, trainer: false }, lat: 39.99, lon: -0.04 } },
  week_questions: { enabled: false, weekend: true, weeks: [{ weekStart: MON, awayWeekend: true }] },
});
const dayLimits = dayLimitsOf(profile, MON, SUN);
const context = { weekStart: MON, busy: [], jointSessions: [], dayLimits, phase: { targetMinutes: null, runMaxMinutes: null, maxDays: null } } as unknown as PlanningContext;
const session = (id: string, date: string, sport: Workout['sport'], durationMin: number) =>
  ({ id, userId: 'u1', date, sport, durationMin, startTime: null, title: id, description: null, distanceM: null, intensity: 'endurance', tss: null, steps: [], status: 'planned', completed: null, source: 'manual', isKey: false, jointSessionId: null }) as unknown as Workout;
const codes = (workouts: Workout[], changes: PlanChange[]) => checkPlan(workouts, changes, context, { date: MON, time: '08:00' }).warnings.filter((w) => w.severity === 'fix').map((w) => `${w.code} ${w.date}`);

test('the limits of each day come from the profile', () => {
  assert.deepEqual(dayLimits, [
    { date: MON, maxMinutes: 60 },
    { date: SAT, city: 'Castellón', noSports: ['bike', 'brick'] },
    { date: SUN, city: 'Castellón', noSports: ['bike', 'brick'] },
  ]);
  assert.deepEqual(dayLimitsOf(mapProfile({ id: 'u2' }), MON, SUN), []);
});

test('a ride moved to a day without a bike, or a day over its maximum, has to be fixed; what was already so is not the change’s fault', () => {
  const ride = session('Tirada', '2026-12-02', 'bike', 120);
  assert.deepEqual(codes([ride], [{ op: 'move', workoutId: 'Tirada', toDate: SAT, reason: '' }]), [`sport_unavailable ${SAT}`]);
  assert.deepEqual(codes([ride], [{ op: 'move', workoutId: 'Tirada', toDate: MON, reason: '' }]), [`day_too_long ${MON}`]);
  assert.deepEqual(codes([ride], [{ op: 'move', workoutId: 'Tirada', toDate: '2026-12-03', reason: '' }]), []);
  const already = session('Ya estaba', SAT, 'bike', 60);
  assert.deepEqual(codes([already, ride], [{ op: 'move', workoutId: 'Tirada', toDate: '2026-12-03', reason: '' }]), []);
});

test('making a day that was already too long shorter is not a problem; a race lasts what it lasts; the manual hours are a maximum', () => {
  const long = session('Larga', MON, 'bike', 120);
  assert.deepEqual(codes([long], [{ op: 'update', workoutId: 'Larga', patch: { durationMin: 90 }, reason: '' }]), []);
  const race = { ...session('Carrera', '2026-12-02', 'run', 100), intensity: 'race' as const };
  assert.deepEqual(codes([race], [{ op: 'move', workoutId: 'Carrera', toDate: MON, reason: '' }]), []);
  const manual = { ...context, dayLimits: [], phase: { ...context.phase, targetMinutes: 400, maxMinutes: 480 } } as unknown as PlanningContext;
  const over = checkPlan([session('a', '2026-12-02', 'bike', 300)], [{ op: 'add', workout: { ...session('b', '2026-12-03', 'swim', 200) }, reason: '' } as never], manual, { date: MON, time: '08:00' }).warnings;
  assert.deepEqual(over.filter((w) => w.severity === 'fix').map((w) => [w.code, w.excess]), [['week_over_max', 20]]);
});

test('each day brings the forecast of its city; a city that fails leaves its days empty, never with the other one’s weather', async () => {
  const now = new Date('2026-12-04T09:00:00Z');
  const row = (lat: number, temp: number) => ({
    lat, lon: 0, issuedAt: null, fetchedAt: now.toISOString(), expiresAt: '2027-01-01T00:00:00Z', lastModified: null,
    points: Array.from({ length: 72 }, (_, i) => ({ t: new Date(now.getTime() + i * 3600_000).toISOString(), temp, wind: 5, mm: 0, prob: null, sym: null, h: 1 as const })),
  });
  const place = { name: 'Valencia', lat: 39.47, lon: -0.38, timezone: 'Europe/Madrid', cityOn: (d: string) => cityOn(profile, d) };
  const deps = (broken: boolean) => ({
    cache: { get: async (lat: number) => (lat > 39.9 ? (broken ? null : row(lat, 5)) : row(lat, 20)), put: async () => undefined },
    fetch: async () => { throw new Error('offline'); },
    now: () => now,
    logger: { info() {}, warn() {}, error() {} } as never,
  });
  const ok = await forecastForPlace(deps(false), place);
  assert.deepEqual([...new Set(ok.hours.map((h) => `${h.date} ${h.tempC}`))], ['2026-12-04 20', `${SAT} 5`, `${SUN} 5`, '2026-12-07 20']);
  assert.equal(ok.place, `Valencia; Castellón (${SAT}, ${SUN})`);
  const broken = await forecastForPlace(deps(true), place);
  assert.deepEqual([...new Set(broken.hours.map((h) => h.date))], ['2026-12-04', '2026-12-07']);
});
