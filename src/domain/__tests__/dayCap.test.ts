import { describe, expect, test } from '@jest/globals';

import { addDays } from '../dates';
import { dayCapOn, parseDayMax, suggestDayMax } from '../dayCap';
import { planWeek } from '../planner';
import { replanForPlaces } from '../placesReplan';
import { weekMinutesFor } from '../season';
import { planForWeather } from '../weatherPlan';
import { makeProfile, makeRace, makeWorkout } from './fixtures';

const MON = '2026-11-30';
const classes = (date: string, from: string, to: string) => ({ start: new Date(`${date}T${from}:00`).toISOString(), end: new Date(`${date}T${to}:00`).toISOString() }) as never;

describe('máximo por día', () => {
  test('stored values are checked; the cap is the weekday’s', () => {
    expect(parseDayMax([60, null, null, null, null, 240, 9999])).toEqual([60, null, null, null, null, 240, 360]);
    expect(parseDayMax([null, null, null, null, null, null, null])).toBeUndefined();
    expect(parseDayMax([60])).toBeUndefined();
    expect(dayCapOn({ dayMaxMin: [60, null, null, null, null, 240, null] }, MON)).toBe(60);
    expect(dayCapOn({ dayMaxMin: [60, null, null, null, null, 240, null] }, addDays(MON, 1))).toBeNull();
    expect(dayCapOn({}, MON)).toBeNull();
  });

  test('suggested from the calendar: less on a day full of classes, and a holiday week does not hide them', () => {
    // Mondays with 8 h of classes, two of the four weeks off.
    const busy = [0, 7].map((d) => classes(addDays(MON, d), '08:00', '16:00'));
    const days = suggestDayMax(busy, MON);
    expect(days?.[0]).toBe(105);
    expect(days?.[1]).toBe(225);
    expect(suggestDayMax([], MON)).toBeNull();
  });
});

describe('manual hours are a maximum', () => {
  const info = { phase: 'build' as const, isRecoveryWeek: false, volumeFactor: 1.1 };
  test('a big week stops at them, a lighter one stays lighter; only minutes set for that week go over', () => {
    expect(weekMinutesFor({ weeklyHours: 8, info, auto: false })).toBe(480);
    expect(weekMinutesFor({ weeklyHours: 8, info: { ...info, volumeFactor: 0.6 }, auto: false })).toBe(288);
    expect(weekMinutesFor({ weeklyHours: 8, info: { ...info, volumeFactor: 1.25 }, auto: false, plan: { kind: 'push', targetMinutes: 600 } })).toBe(600);
  });
});

describe('the plan respects the maximum of each day', () => {
  const totals = (drafts: { date: string; durationMin: number; sport: string }[]) => {
    const out: Record<string, number> = {};
    for (const d of drafts) if (d.sport !== 'rest') out[d.date] = (out[d.date] ?? 0) + d.durationMin;
    return out;
  };

  test('no day goes over it, in automatic and manual, and the free day keeps the long session', () => {
    for (const mode of ['auto', 'manual'] as const) {
      const base = makeProfile();
      const dayMaxMin = [60, 60, 60, 60, 60, 240, 75];
      const profile = { ...base, availability: { ...base.availability, mode, weeklyHoursTarget: 9, windows: [], restDay: null, dayMaxMin } };
      const plan = totals(planWeek({ weekStart: MON, races: [], profile, existing: [], busyBlocks: [], lifeEvents: [], jointSessions: [], recentWeeklyMinutes: [500, 520, 540] } as never).changes.flatMap((c) => (c.op === 'add' ? [c.workout] : [])));
      const week = Object.entries(plan).sort();
      expect(week.length).toBeGreaterThan(3);
      for (const [date, minutes] of week) expect({ date, ok: minutes <= (dayMaxMin[(new Date(`${date}T12:00:00`).getDay() + 6) % 7] ?? 0) }).toEqual({ date, ok: true });
      expect(Math.max(...week.map(([, m]) => m))).toBeGreaterThan(75);
    }
  });

  test('a session moved to another day does not go over it either', () => {
    const base = makeProfile();
    const gear = { roadBike: true, trainer: true, pool: true, gym: true, run: true };
    const places = { home: { name: 'Valencia', gear }, away: { name: 'Castellón', gear: { ...gear, roadBike: false, trainer: false } }, here: { key: 'away' as const, since: MON } };
    const weekQuestions = { enabled: false, weekend: true, weeks: [] };
    // Away from Monday to Friday; the ride can only go to the weekend, and Saturday takes 60'.
    const ride = makeWorkout({ id: 'ride', date: '2026-12-04', sport: 'bike', durationMin: 90, title: 'Bici' });
    const run = (dayMaxMin?: (number | null)[]) =>
      replanForPlaces({ today: MON, weekWorkouts: [ride], profile: { ...base, places, weekQuestions, availability: { ...base.availability, restDay: null, windows: [], ...(dayMaxMin ? { dayMaxMin } : {}) } }, busyBlocks: [], lifeEvents: [], jointSessions: [], races: [] } as never).changes[0];
    expect(run()).toMatchObject({ op: 'move', toDate: '2026-12-05' });
    expect(run([null, null, null, null, null, 60, null])).toMatchObject({ op: 'move', toDate: '2026-12-06' });
  });

  test('the race is never left out by the maximum of its day', () => {
    const base = makeProfile();
    const race = makeRace({ date: '2026-12-06', distance: 'half' });
    const profile = { ...base, availability: { ...base.availability, dayMaxMin: [60, 60, 60, 60, 60, 60, 120] } };
    const plan = planWeek({ weekStart: MON, races: [race], profile, existing: [], busyBlocks: [], lifeEvents: [], jointSessions: [] } as never);
    expect(plan.changes.some((c) => c.op === 'add' && c.workout.date === '2026-12-06' && c.workout.intensity === 'race')).toBe(true);
  });

  test('manual hours count what is already done that week', () => {
    const base = makeProfile();
    const profile = { ...base, availability: { ...base.availability, mode: 'manual' as const, weeklyHoursTarget: 8, windows: [], restDay: null } };
    const done = [0, 1, 2, 3].map((i) => makeWorkout({ id: `d${i}`, date: addDays(MON, i), sport: 'bike', durationMin: 120, status: 'completed' }));
    const plan = planWeek({ weekStart: MON, today: '2026-12-04', races: [], profile, existing: done, busyBlocks: [], lifeEvents: [], jointSessions: [] } as never);
    expect(plan.changes.filter((c) => c.op === 'add' && c.workout.sport !== 'rest')).toEqual([]);
  });

  test('a rainy session does not move to a day where it does not fit, nor grow indoors past the maximum', () => {
    const base = makeProfile({ sports: ['run', 'bike'] });
    const run = makeWorkout({ id: 'run', date: MON, sport: 'run', durationMin: 60, startTime: '10:00', title: 'Rodaje' });
    const hours = Array.from({ length: 48 }, (_, i) => ({ date: addDays(MON, Math.floor(i / 24)), hour: i % 24, tempC: 12, windKmh: 5, precipMm: i < 24 ? 3 : 0, precipProb: null, symbol: i < 24 ? 'rain' : 'clearsky_day', coarse: false }));
    const plan = (dayMaxMin?: (number | null)[]) =>
      planForWeather({ today: MON, until: addDays(MON, 1), weekWorkouts: [run], profile: { ...base, availability: { ...base.availability, restDay: null, windows: [], ...(dayMaxMin ? { dayMaxMin } : {}) } }, busyBlocks: [], lifeEvents: [], jointSessions: [], races: [], forecast: { place: 'Valencia', source: 'demo', updatedAt: '', hours }, scope: 'week' } as never).changes[0];
    expect(plan()).toMatchObject({ op: 'move', toDate: '2026-12-01' });
    const capped = plan([60, 30, null, null, null, null, null]);
    expect(capped).toMatchObject({ op: 'update' });
    expect(capped?.op === 'update' && (capped.patch.durationMin ?? 60)).toBeLessThanOrEqual(60);
  });
});
